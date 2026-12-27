import { Router } from 'express'
import { encrypt, decrypt } from '../crypto'
import { db } from '../db'
import { columns } from '../master-password'
import { requireUnlock } from '../middleware'

const retention = 30 * 86400000
export function purgeExpired() {
  db.prepare('DELETE FROM trash WHERE deleted_at<=?').run(Date.now() - retention)
}
purgeExpired()
setInterval(() => {
  try {
    if (db.open) purgeExpired()
  } catch {
    /* Retry on next access if the database was busy. */
  }
}, 3600000).unref()

type Row = Record<string, string | number | null>
type Table = 'accounts' | 'platforms' | 'projects'
type Edge = { account_id: number; project_id: number }
type Item = {
  kind: 'account' | 'project' | 'platform' | 'service'
  name: string
  info: string
  owner?: number
  row?: Row
  accounts?: Row[]
  edges?: Edge[]
  service?: unknown
  position?: number
}
type RecordRow = { id: number; deleted_at: number; payload: string }
class Conflict extends Error {}

// Strip the inner vault encryption before wrapping the entire snapshot.
// Password rotation and restore from a different vault then only rekey one blob.
function plain(table: Table, row: Row, key: Buffer) {
  for (const f of columns[table]) if (row[f]) row[f] = decrypt(String(row[f]), key)
  return row
}
function insert(table: Table, row: Row, key: Buffer) {
  const fields = (db.pragma('table_info(' + table + ')') as { name: string }[]).map((c) => c.name)
  const secret: readonly string[] = columns[table]
  const statement = db.prepare(
    'INSERT INTO ' + table + ' (' + fields.join(',') + ') VALUES (' + fields.map(() => '?').join(',') + ')',
  )
  statement.run(
    ...fields.map((f) => {
      const value = row[f]
      return secret.includes(f) && value ? encrypt(String(value), key) : value
    }),
  )
}
function store(item: Item, key: Buffer) {
  const payload = encrypt(JSON.stringify(item), key)
  return Number(
    db.prepare('INSERT INTO trash(deleted_at,payload) VALUES(?,?)').run(Date.now(), payload)
      .lastInsertRowid,
  )
}
function read(row: RecordRow, key: Buffer): Item {
  return JSON.parse(decrypt(row.payload, key))
}

export const recycleAccounts = db.transaction((ids: number[], key: Buffer) => {
  const removed: number[] = []
  const get = db.prepare('SELECT * FROM accounts WHERE id=?')
  const edges = db.prepare('SELECT * FROM account_projects WHERE account_id=?')
  const del = db.prepare('DELETE FROM accounts WHERE id=?')
  const name = db.prepare('SELECT name FROM platforms WHERE id=?').pluck()
  for (const id of ids) {
    const found = get.get(id) as Row | undefined
    if (!found) continue
    const row = plain('accounts', found, key)
    removed.push(
      store(
        {
          kind: 'account',
          name: String(row.account || '未命名账号'),
          info: String(name.get(row.platform_id)),
          owner: Number(row.platform_id),
          row,
          edges: edges.all(id) as Edge[],
        },
        key,
      ),
    )
    del.run(id)
  }
  return removed
})

export const recyclePlatform = db.transaction((id: number, key: Buffer, migrated = 0) => {
  const row = plain('platforms', db.prepare('SELECT * FROM platforms WHERE id=?').get(id) as Row, key)
  const accounts = (db.prepare('SELECT * FROM accounts WHERE platform_id=?').all(id) as Row[]).map((a) =>
    plain('accounts', a, key),
  )
  const edges = db
    .prepare(
      'SELECT account_id,project_id FROM account_projects WHERE account_id IN (SELECT id FROM accounts WHERE platform_id=?)',
    )
    .all(id) as Edge[]
  const entry = store(
    {
      kind: 'platform',
      name: String(row.name),
      info: migrated ? migrated + ' 个账号已迁移，恢复时仅还原平台' : '含 ' + accounts.length + ' 个账号',
      row,
      accounts,
      edges,
    },
    key,
  )
  db.prepare('DELETE FROM platforms WHERE id=?').run(id)
  return [entry]
})

export const recycleProject = db.transaction((id: number, key: Buffer) => {
  const row = plain('projects', db.prepare('SELECT * FROM projects WHERE id=?').get(id) as Row, key)
  const edges = db.prepare('SELECT * FROM account_projects WHERE project_id=?').all(id) as Edge[]
  const count = JSON.parse(String(row.links || '[]')).length
  const entry = store(
    {
      kind: 'project',
      name: String(row.name),
      info: count + ' 个服务 · ' + edges.length + ' 个关联账号',
      row,
      edges,
    },
    key,
  )
  db.prepare('DELETE FROM projects WHERE id=?').run(id)
  return [entry]
})

export function recycleService(
  project: { id: number; name: string },
  service: { label: string },
  position: number,
  key: Buffer,
) {
  return store(
    { kind: 'service', name: service.label, owner: project.id, info: project.name, service, position },
    key,
  )
}

function restoreAccount(row: Row, key: Buffer) {
  // The legacy one-to-one column is no longer used.
  const rank = row.sort_order ?? null
  if (rank !== null && db.prepare('SELECT 1 FROM accounts WHERE sort_order=?').get(rank)) {
    db.prepare('UPDATE accounts SET sort_order=sort_order+1 WHERE sort_order>=?').run(rank)
  }
  insert('accounts', { ...row, project_id: null, sort_order: rank }, key)
}
function restore(item: Item, key: Buffer, target?: number) {
  if (item.kind === 'account') {
    const platform_id = target ?? item.owner
    if (!platform_id || !db.prepare('SELECT 1 FROM platforms WHERE id=?').get(platform_id))
      throw new Conflict('原平台不存在，请先恢复平台或指定其他平台')
    restoreAccount({ ...item.row, platform_id }, key)
  } else if (item.kind === 'service') {
    const id = target ?? item.owner
    const project = db.prepare('SELECT links FROM projects WHERE id=?').get(id) as
      | { links: string | null }
      | undefined
    if (!project) throw new Conflict('原项目不存在，请先恢复项目或指定其他项目')
    const list = project.links ? JSON.parse(decrypt(project.links, key)) : []
    if (list.length >= 100) throw new Conflict('项目服务已达上限，请先腾出位置')
    list.splice(item.position ?? list.length, 0, item.service)
    db.prepare('UPDATE projects SET links=? WHERE id=?').run(encrypt(JSON.stringify(list), key), id)
  } else {
    const table = item.kind === 'project' ? 'projects' : 'platforms'
    const row = item.row!
    const groupTable = table === 'projects' ? 'project_groups' : 'platform_groups'
    if (!row.group_id || !db.prepare('SELECT 1 FROM ' + groupTable + ' WHERE id=?').get(row.group_id))
      row.group_id = null
    const taken = db.prepare('SELECT 1 FROM ' + table + ' WHERE name=?')
    let n = 1
    while (taken.get(row.name)) {
      const suffix = '（恢复 ' + n++ + '）'
      row.name = item.name.slice(0, 80 - suffix.length) + suffix
    }
    db.prepare('UPDATE ' + table + ' SET sort_order=sort_order+1 WHERE sort_order>=?').run(row.sort_order)
    insert(table, row, key)
    for (const account of item.accounts ?? []) restoreAccount(account, key)
  }
}

// When both ends were deleted separately, the earlier snapshot holds the
// relationship. Pass it to the remaining snapshot if only one end is back.
function reconnect(edges: Edge[], key: Buffer) {
  if (!edges.length) return
  const account = db.prepare('SELECT 1 FROM accounts WHERE id=?')
  const project = db.prepare('SELECT 1 FROM projects WHERE id=?')
  const link = db.prepare('INSERT OR IGNORE INTO account_projects(account_id,project_id) VALUES (?,?)')
  const missing = edges.filter((e) => {
    if (!account.get(e.account_id) || !project.get(e.project_id)) return true
    link.run(e.account_id, e.project_id)
    return false
  })
  if (!missing.length) return
  for (const row of db.prepare('SELECT * FROM trash').all() as RecordRow[]) {
    const other = read(row, key)
    const extra = missing.filter((e) =>
      other.kind === 'project'
        ? other.row?.id === e.project_id
        : other.kind === 'account'
          ? other.row?.id === e.account_id
          : other.accounts?.some((a) => a.id === e.account_id),
    )
    if (!extra.length) continue
    other.edges = [...(other.edges || []), ...extra]
    db.prepare('UPDATE trash SET payload=? WHERE id=?').run(encrypt(JSON.stringify(other), key), row.id)
  }
}

export const trashRouter = Router()
trashRouter.use(requireUnlock, (_req, _res, next) => {
  purgeExpired()
  next()
})
trashRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM trash ORDER BY deleted_at DESC,id DESC').all() as RecordRow[]
  res.json({
    items: rows.map((r) => {
      const { kind, name, info, owner } = read(r, req.key!)
      return { id: r.id, kind, name, info, owner, deleted: r.deleted_at, expires: r.deleted_at + retention }
    }),
  })
})
trashRouter.post('/:action', (req, res) => {
  const { ids, target } = req.body ?? {}
  const action = req.params.action
  if (
    !['restore', 'purge'].includes(action) ||
    !Array.isArray(ids) ||
    !ids.length ||
    new Set(ids).size !== ids.length ||
    !ids.every(Number.isSafeInteger) ||
    (target !== undefined && (!Number.isSafeInteger(target) || ids.length !== 1))
  ) {
    res.status(400).json({ error: '请选择要操作的记录' })
    return
  }
  try {
    db.transaction(() => {
      const list = ids.map((id) => {
        const row = db.prepare('SELECT * FROM trash WHERE id=?').get(id) as RecordRow | undefined
        if (!row) throw new Conflict('记录已过期或发生变化，请刷新回收站')
        return row
      })
      if (action === 'restore') {
        const key = req.key!
        const items = list.map((row) => read(row, key))
        const priority = { project: 0, platform: 1, account: 2, service: 3 }
        items.sort((a, b) => priority[a.kind] - priority[b.kind] || (a.position ?? 0) - (b.position ?? 0))
        for (const item of items) restore(item, key, target)
        for (const row of list) db.prepare('DELETE FROM trash WHERE id=?').run(row.id)
        reconnect(
          items.flatMap((i) => i.edges ?? []),
          key,
        )
      } else {
        for (const row of list) db.prepare('DELETE FROM trash WHERE id=?').run(row.id)
      }
    }).immediate()
    res.json({ ok: true })
  } catch (e) {
    res.status(409).json({ error: e instanceof Conflict ? e.message : '操作未完成，回收站记录已保留' })
  }
})
