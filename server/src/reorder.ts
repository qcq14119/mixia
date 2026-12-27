import type { RequestHandler } from 'express'
import { db } from './db'

// Before the first manual sort, preserve the vault's existing recent-first view.
// New accounts have no rank and follow explicitly ordered accounts.
export const accountOrder = 'sort_order IS NULL, sort_order, updated_at DESC, id DESC'

export function reorder(table: 'platforms' | 'projects' | 'accounts' | 'project_groups' | 'platform_groups'): RequestHandler {
  const by = table === 'accounts' ? accountOrder : 'sort_order,id'
  return (req, res) => {
    const { order, previous } = req.body ?? {}
    if (
      !Array.isArray(order) ||
      (table === 'accounts' && !Array.isArray(previous)) ||
      !order.every(Number.isSafeInteger) ||
      new Set(order).size !== order.length
    ) {
      res.status(400).json({ error: '顺序无效' })
      return
    }
    const saved = db
      .transaction(() => {
        const current = db
          .prepare('SELECT id FROM ' + table + ' ORDER BY ' + by)
          .pluck()
          .all()
        const ids = new Set(current)
        if (
          order.length !== ids.size ||
          order.some((id) => !ids.has(id)) ||
          (previous !== undefined && JSON.stringify(previous) !== JSON.stringify(current))
        )
          return false
        const update = db.prepare('UPDATE ' + table + ' SET sort_order=? WHERE id=?')
        order.forEach((id, i) => update.run(i + 1, id))
        return true
      })
      .immediate()
    if (!saved) res.status(409).json({ error: '列表已变化，请重新调整顺序' })
    else res.json({ ok: true })
  }
}
