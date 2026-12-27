import { Router } from 'express'
import { db } from '../db'
import { encrypt, decrypt } from '../crypto'
import { reorder } from '../reorder'

// Both routers are mounted after requireUnlock. SQL identifiers are fixed here.
function groupRoutes(table: 'projects' | 'platforms') {
  const router = Router()
  const groupTable = table === 'projects' ? 'project_groups' : 'platform_groups'
  const noun = table === 'projects' ? '项目' : '平台'
  const icons = ['folder', 'code', 'server', 'cloud', 'database', 'globe', 'box', 'rocket']
  function listGroups(key: Buffer) {
    const rows = db.prepare(`SELECT id,name,icon FROM ${groupTable} ORDER BY sort_order,id`).all() as {
      id: number
      name: string
      icon: string
    }[]
    return rows.map((r) => ({ ...r, name: decrypt(r.name, key) }))
  }
  function validGroup(id: unknown) {
    return (
      id === null ||
      (typeof id === 'number' &&
        Number.isSafeInteger(id) &&
        !!db.prepare(`SELECT 1 FROM ${groupTable} WHERE id=?`).get(id))
    )
  }
  router.post('/groups/reorder', reorder(groupTable))
  router.post('/groups', write)
  router.put('/groups/:id', write)
  function write(req: import('express').Request, res: import('express').Response) {
    const id = req.method === 'PUT' ? Number(req.params.id) : null
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    const icon = req.body?.icon ?? 'folder'
    if (!name || name.length > 40 || ['所有' + noun, '未分组'].includes(name) || !icons.includes(icon)) {
      res
        .status(400)
        .json({ error: `请使用 1 至 40 个字符的分组名称，避开「所有${noun}」和「未分组」，并选择有效图标` })
      return
    }
    if (!validGroup(id)) return void res.status(404).json({ error: '分组已不存在' })
    if (listGroups(req.key!).some((g) => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: '已存在同名分组' })
      return
    }
    const stored = encrypt(name, req.key!)
    if (id !== null) {
      db.prepare(`UPDATE ${groupTable} SET name=?,icon=? WHERE id=?`).run(stored, icon, id)
      res.json({ id })
    } else {
      const row = db
        .prepare(
          `INSERT INTO ${groupTable}(name,icon,sort_order) SELECT ?,?,COALESCE(MAX(sort_order),0)+1 FROM ${groupTable}`,
        )
        .run(stored, icon)
      res.json({ id: Number(row.lastInsertRowid) })
    }
  }
  router.delete('/groups/:id', (req, res) => {
    // ON DELETE SET NULL leaves the entries and their credentials intact.
    const row = db.prepare(`DELETE FROM ${groupTable} WHERE id=?`).run(Number(req.params.id))
    if (!row.changes) return void res.status(404).json({ error: '分组已不存在' })
    res.json({ ok: true })
  })

  type Position = { id: number; group_id: number | null }
  router.put('/:id/group', (req, res) => {
    const id = Number(req.params.id)
    const { group_id, previous, anchor, after } = req.body ?? {}
    if (
      !Number.isSafeInteger(id) ||
      !validGroup(group_id) ||
      (anchor !== undefined && (!Number.isSafeInteger(anchor) || anchor === id || typeof after !== 'boolean'))
    ) {
      res.status(400).json({ error: '请选择有效的目标分组和位置' })
      return
    }
    const moved = db
      .transaction(() => {
        const rows = db.prepare(`SELECT id,group_id FROM ${table} ORDER BY sort_order,id`).all() as Position[]
        const current = rows.find((p) => p.id === id)
        if (!current || current.group_id !== previous) return false
        const rest = rows.filter((p) => p !== current)
        let at = rest.length
        if (anchor !== undefined) {
          at = rest.findIndex((r) => r.id === anchor && r.group_id === group_id)
          if (at < 0) return false
          if (after) at++
        } else if (previous === group_id) return true
        // Other groups retain their relative order.
        rest.splice(at, 0, current)
        db.prepare(`UPDATE ${table} SET group_id=? WHERE id=?`).run(group_id, id)
        const rank = db.prepare(`UPDATE ${table} SET sort_order=? WHERE id=?`)
        rest.forEach((p, i) => rank.run(i + 1, p.id))
        return true
      })
      .immediate()
    if (!moved) return void res.status(409).json({ error: `${noun}分组已变化，请刷新后重试` })
    res.json({ ok: true })
  })
  return { router, listGroups, validGroup }
}

export const { router: projectGroups, listGroups, validGroup } = groupRoutes('projects')
export const platformGroups = groupRoutes('platforms')
