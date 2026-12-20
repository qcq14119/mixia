import { db } from './db'

const link = db.prepare('INSERT OR IGNORE INTO account_projects(account_id, project_id) VALUES (?, ?)')
const unlink = db.prepare('DELETE FROM account_projects WHERE account_id = ? AND project_id = ?')
const clear = db.prepare('DELETE FROM account_projects WHERE account_id = ?')
const read = db.prepare(
  'SELECT project_id FROM account_projects WHERE account_id = ? ORDER BY project_id',
)

export function projectIds(account: number) {
  return read.pluck().all(account) as number[]
}

// 供账号写入和导入事务使用。未传项目字段时不触碰已有关系。
export function replaceProjects(account: number, ids?: number[]) {
  if (!ids) return
  clear.run(account)
  for (const id of ids) link.run(account, id)
}

export const changeProjects = db.transaction(
  (ids: number[], project: number | null, action: 'add' | 'remove' | 'replace') => {
    const touch = db.prepare('UPDATE accounts SET updated_at=? WHERE id=?')
    const now = Date.now()
    for (const account of new Set(ids)) {
      if (!touch.run(now, account).changes) throw new Error('missing account')
      if (action === 'replace') replaceProjects(account, project === null ? [] : [project])
      else if (action === 'remove') unlink.run(account, project)
      else link.run(account, project)
    }
  },
)
