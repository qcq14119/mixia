import { platformGroups } from './project-groups'
import { recyclePlatform } from './trash'
import { reorder } from '../reorder'
import { validAvatar } from '../avatar'
import { validDescription } from '../description'
import { website } from './projects'
import { encryptNullable, decryptNullable } from '../crypto'
import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'

export const platformsRouter = Router()

// 所有平台接口都需解锁（与账号接口一致，避免未解锁时窥探结构）
platformsRouter.use(requireUnlock)
platformsRouter.use(platformGroups.router)

interface PlatformRow {
  group_id: number | null
  id: number
  name: string
  url: string | null
  color: string | null
  avatar: string | null
  description: string | null
  sort_order: number
  created_at: number
  account_count: number
}

/** 列表：含每个平台的账号数，按 sort_order、id 排序 */
platformsRouter.get('/', (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.group_id, p.name,p.url, p.color, p.avatar, p.description, p.sort_order, p.created_at,
              (SELECT COUNT(*) FROM accounts a WHERE a.platform_id = p.id) AS account_count
       FROM platforms p
       ORDER BY p.sort_order ASC, p.id ASC`,
    )
    .all() as PlatformRow[]
  res.json({
    groups: platformGroups.listGroups(req.key!),
    platforms: rows.map((p) => ({
      ...p,
      description: decryptNullable(p.description, req.key!),
      url: decryptNullable(p.url, req.key!),
      avatar: decryptNullable(p.avatar, req.key!),
    })),
  })
})

/** 新增平台：name 唯一 */
platformsRouter.post('/', (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  const color = req.body?.color ? String(req.body.color).trim() : null
  if (!name) {
    res.status(400).json({ error: '平台名不能为空' })
    return
  }
  const exists = db.prepare(`SELECT id FROM platforms WHERE name = ?`).get(name) as
    | { id: number }
    | undefined
  if (exists) {
    res.status(409).json({ error: '平台名已存在', id: exists.id })
    return
  }
  // 新平台排在末尾
  const maxRow = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM platforms`).get() as {
    m: number
  }
  const url = website(req.body?.url)
  if (req.body?.url && !url) {
    res.status(400).json({ error: '平台网址无效' })
    return
  }
  const avatar = req.body?.avatar ?? null
  if (!validAvatar(avatar)) {
    res.status(400).json({ error: '头像格式无效，请重新选择图片' })
    return
  }
  const description = req.body?.description
  if (!validDescription(description)) {
    res.status(400).json({ error: '说明应为 2000 字以内的文本' })
    return
  }
  const groupId = req.body?.group_id ?? null
  if (!platformGroups.validGroup(groupId)) return void res.status(400).json({ error: '请选择有效的平台分组' })
  const now = Date.now()
  const info = db
    .prepare(
      `INSERT INTO platforms (name, color, sort_order, created_at,url,avatar,description,group_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      name,
      color,
      maxRow.m + 1,
      now,
      encryptNullable(url, req.key!),
      encryptNullable(avatar, req.key!),
      encryptNullable(description?.trim(), req.key!),
      groupId,
    )
  res.json({
    platform: {
      id: info.lastInsertRowid,
      group_id: groupId,
      name,
      color,
      avatar,
      description: description?.trim() || null,
      sort_order: maxRow.m + 1,
      created_at: now,
      url,
      account_count: 0,
    },
  })
})

/** 单独更新头像、名称、网址或顺序，旧版客户端仍可读写 color。 */
platformsRouter.put('/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare(`SELECT * FROM platforms WHERE id = ?`).get(id) as PlatformRow | undefined
  if (!existing) {
    res.status(404).json({ error: '平台不存在' })
    return
  }
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
  const color =
    req.body?.color !== undefined
      ? req.body.color
        ? String(req.body.color).trim()
        : null
      : existing.color
  const url = website(req.body?.url)
  if (req.body?.url && !url) {
    res.status(400).json({ error: '平台网址无效' })
    return
  }
  if (!validAvatar(req.body?.avatar)) {
    res.status(400).json({ error: '头像格式无效，请重新选择图片' })
    return
  }
  const description = req.body?.description
  if (!validDescription(description)) {
    res.status(400).json({ error: '说明应为 2000 字以内的文本' })
    return
  }
  const groupId = req.body?.group_id === undefined ? existing.group_id : req.body.group_id
  if (!platformGroups.validGroup(groupId)) return void res.status(400).json({ error: '请选择有效的平台分组' })
  if (req.body?.previous_group_id !== undefined && req.body.previous_group_id !== existing.group_id)
    return void res.status(409).json({ error: '平台分组已变化，请刷新后重试' })
  const storedAvatar =
    req.body?.avatar === undefined ? existing.avatar : encryptNullable(req.body.avatar, req.key!)
  const storedUrl = req.body?.url === undefined ? existing.url : encryptNullable(url, req.key!)
  const sortOrder =
    req.body?.sort_order !== undefined ? Number(req.body.sort_order) : existing.sort_order

  if (!name) {
    res.status(400).json({ error: '平台名不能为空' })
    return
  }
  // 改名查重（排除自身）
  const dup = db.prepare(`SELECT id FROM platforms WHERE name = ? AND id != ?`).get(name, id) as
    | { id: number }
    | undefined
  if (dup) {
    res.status(409).json({ error: '平台名已存在' })
    return
  }
  db.prepare(`UPDATE platforms SET name = ?, color = ?, sort_order = ?,url=?,avatar=?,description=?,group_id=? WHERE id = ?`).run(
    name,
    color,
    sortOrder,
    storedUrl,
    storedAvatar,
    description === undefined ? existing.description : encryptNullable(description?.trim(), req.key!),
    groupId,
    id,
  )
  res.json({ ok: true })
})

/** 批量调序：body.order = [id1, id2, ...] 按数组顺序写 sort_order */
platformsRouter.post('/reorder',reorder('platforms'))

/**
 * 删除平台：
 * - 无账号：直接删。
 * - 有账号：必须指定 mode：
 *   - mode=migrate&to=<id>：把旗下账号迁到目标平台后删除本平台。
 *   - mode=cascade：连同账号一起删（外键 ON DELETE CASCADE）。
 */
platformsRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare(`SELECT id FROM platforms WHERE id = ?`).get(id) as
    | { id: number }
    | undefined
  if (!existing) {
    res.status(404).json({ error: '平台不存在' })
    return
  }
  const countRow = db.prepare(`SELECT COUNT(*) AS c FROM accounts WHERE platform_id = ?`).get(id) as {
    c: number
  }

  if (countRow.c === 0) {
    const trashIds=recyclePlatform(id,req.key!)
    res.json({ ok: true, migrated: 0, deletedAccounts: 0,trashIds })
    return
  }

  const mode = String(req.query.mode ?? '')
  if (mode === 'migrate') {
    const to = Number(req.query.to)
    if (!to || to === id) {
      res.status(400).json({ error: '迁移目标平台无效' })
      return
    }
    const target = db.prepare(`SELECT id FROM platforms WHERE id = ?`).get(to) as
      | { id: number }
      | undefined
    if (!target) {
      res.status(400).json({ error: '迁移目标平台不存在' })
      return
    }
    const tx = db.transaction(() => {
      db.prepare(`UPDATE accounts SET platform_id = ?, updated_at = ? WHERE platform_id = ?`).run(
        to,
        Date.now(),
        id,
      )
      return recyclePlatform(id,req.key!,countRow.c)
    })
    const trashIds=tx()
    res.json({ ok: true, migrated: countRow.c, deletedAccounts: 0,trashIds })
    return
  }

  if (mode === 'cascade') {
    // ON DELETE CASCADE 会带走账号
    const trashIds=recyclePlatform(id,req.key!)
    res.json({ ok: true, migrated: 0, deletedAccounts: countRow.c,trashIds })
    return
  }

  res.status(400).json({
    error: '该平台下仍有账号，请指定 mode=migrate&to=<id> 或 mode=cascade',
    accountCount: countRow.c,
  })
})
