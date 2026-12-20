import { changeProjects, projectIds, replaceProjects } from '../account-projects'
import { validProject } from './projects'
import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'
import { AccountRow, AccountInput, decryptRow, encryptInput, matchesQuery } from '../accounts-util'
import { computeTotp } from '../totp'

export const accountsRouter = Router()

accountsRouter.use(requireUnlock)

function projectsFrom(body: { project_id?: unknown; project_ids?: unknown }) {
  const ids =
    body.project_ids !== undefined
      ? body.project_ids
      : body.project_id === undefined
        ? undefined
        : body.project_id === null
          ? []
          : [body.project_id]
  if (ids === undefined) return undefined
  if (!Array.isArray(ids) || !ids.every((id) => Number.isSafeInteger(id) && validProject(id)))
    return null
  return [...new Set<number>(ids)]
}

function getInput(body: unknown): AccountInput {
  const b = (body ?? {}) as Record<string, unknown>
  return {
    platform_id: Number(b.platform_id),
    account: b.account as string | null | undefined,
    password: b.password as string | null | undefined,
    recovery_email: b.recovery_email as string | null | undefined,
    totp_secret: b.totp_secret as string | null | undefined,
    phone: b.phone as string | null | undefined,
    backup_codes: b.backup_codes as string | null | undefined,
    note: b.note as string | null | undefined,
    status: b.status as string | null | undefined,
    source: b.source as string | null | undefined,
    expires_at: b.expires_at as number | null | undefined,
  }
}

function platformExists(id: number): boolean {
  if (!id || !Number.isFinite(id)) return false
  return !!db.prepare(`SELECT id FROM platforms WHERE id = ?`).get(id)
}

function rememberSource(source: string | null | undefined): void {
  const name = source?.trim()
  if (!name) return
  db.prepare(`INSERT OR IGNORE INTO source_options (name, created_at) VALUES (?, ?)`).run(
    name,
    Date.now(),
  )
}

function rememberStatus(status: string | null | undefined): void {
  const name = status?.trim()
  if (!name) return
  db.prepare(`INSERT OR IGNORE INTO status_options (name, created_at) VALUES (?, ?)`).run(
    name,
    Date.now(),
  )
}

/**
 * 列表 + 搜索 + 筛选。
 * query: q(全文)、status(精确)、platform(平台id)。
 * 平台/状态用 SQL 预过滤，加密字段读出后在内存解密再按 q 过滤。
 */
accountsRouter.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim()
  const status = String(req.query.status ?? '').trim()
  const platform = req.query.platform ? Number(req.query.platform) : null

  const where: string[] = []
  const params: unknown[] = []
  if (platform) {
    where.push('a.platform_id = ?')
    params.push(platform)
  }
  if (status) {
    where.push('a.status = ?')
    params.push(status)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const rows = db
    .prepare(
      `SELECT a.* FROM accounts a ${whereSql}
       ORDER BY a.updated_at DESC, a.id DESC`,
    )
    .all(...params) as AccountRow[]

  const platformNames = new Map<number, string>()
  for (const p of db.prepare(`SELECT id, name FROM platforms`).all() as { id: number; name: string }[]) {
    platformNames.set(p.id, p.name)
  }

  const byAccount = new Map<number, number[]>()
  for (const { account_id, project_id } of db
    .prepare('SELECT account_id, project_id FROM account_projects ORDER BY account_id, project_id')
    .iterate() as Iterable<{ account_id: number; project_id: number }>) {
    if (!byAccount.has(account_id)) byAccount.set(account_id, [])
    byAccount.get(account_id)!.push(project_id)
  }
  const list = rows
    .map((r) => {
      const dec = decryptRow(r, req.key!)
      dec.platform_name = platformNames.get(r.platform_id)
      const project_ids = byAccount.get(r.id) ?? []
      return { ...dec, project_ids, project_id: project_ids[0] ?? null }
    })
    .filter((acc) => matchesQuery(acc, q))

  res.json({ accounts: list })
})

/** 收集可复用的状态选项 */
accountsRouter.get('/statuses', (_req, res) => {
  const rows = db.prepare(`SELECT name FROM status_options ORDER BY id ASC`).all() as { name: string }[]
  res.json({ statuses: rows.map((r) => r.name) })
})

/** 新增可复用状态选项 */
accountsRouter.post('/statuses', (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  if (!name) {
    res.status(400).json({ error: '状态不能为空' })
    return
  }
  const existing = db.prepare(`SELECT id, name FROM status_options WHERE name = ?`).get(name) as
    | { id: number; name: string }
    | undefined
  if (existing) {
    res.json({ status: existing.name })
    return
  }
  db.prepare(`INSERT INTO status_options (name, created_at) VALUES (?, ?)`).run(name, Date.now())
  res.json({ status: name })
})

/** 收集来源选项；内置和新增来源统一持久化在 source_options 表 */
accountsRouter.get('/sources', (_req, res) => {
  const rows = db.prepare(`SELECT name FROM source_options ORDER BY id ASC`).all() as { name: string }[]
  res.json({ sources: rows.map((r) => r.name) })
})

/** 新增可复用来源选项 */
accountsRouter.post('/sources', (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  if (!name) {
    res.status(400).json({ error: '来源不能为空' })
    return
  }
  const existing = db.prepare(`SELECT id, name FROM source_options WHERE name = ?`).get(name) as
    | { id: number; name: string }
    | undefined
  if (existing) {
    res.json({ source: existing.name })
    return
  }
  db.prepare(`INSERT INTO source_options (name, created_at) VALUES (?, ?)`).run(name, Date.now())
  res.json({ source: name })
})

/** 单条详情 */
accountsRouter.get('/:id', (req, res) => {
  const id = Number(req.params.id)
  const row = db.prepare(`SELECT * FROM accounts WHERE id = ?`).get(id) as AccountRow | undefined
  if (!row) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  const dec = decryptRow(row, req.key!)
  const p = db.prepare(`SELECT name FROM platforms WHERE id = ?`).get(row.platform_id) as
    | { name: string }
    | undefined
  dec.platform_name = p?.name
  const project_ids = projectIds(id)
  res.json({ account: { ...dec, project_ids, project_id: project_ids[0] ?? null } })
})

/** 按 base32 密钥临时试算动态码（新增/编辑/导入预览用，不读库） */
accountsRouter.post('/totp-preview', (req, res) => {
  const secret = String(req.body?.secret ?? '').trim()
  if (!secret) {
    res.status(400).json({ error: '缺少密钥' })
    return
  }
  try {
    res.json(computeTotp(secret))
  } catch {
    res.status(400).json({ error: '2FA 密钥无效，无法生成动态码' })
  }
})

/** 实时 TOTP 动态码 */
accountsRouter.get('/:id/totp', (req, res) => {
  const id = Number(req.params.id)
  const row = db.prepare(`SELECT totp_secret FROM accounts WHERE id = ?`).get(id) as
    | { totp_secret: string | null }
    | undefined
  if (!row) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  const dec = decryptRow({ ...(row as AccountRow), id } as AccountRow, req.key!)
  if (!dec.totp_secret) {
    res.status(400).json({ error: '该账号没有 2FA 密钥' })
    return
  }
  try {
    res.json(computeTotp(dec.totp_secret))
  } catch {
    res.status(400).json({ error: '2FA 密钥无效，无法生成动态码' })
  }
})

/** 新增 */
accountsRouter.post('/', (req, res) => {
  const input = getInput(req.body)
  if (!platformExists(input.platform_id)) {
    res.status(400).json({ error: '所属平台无效' })
    return
  }
  const projects = projectsFrom(req.body)
  if (projects === null) {
    res.status(400).json({ error: '项目不存在' })
    return
  }
  const enc = encryptInput(input, req.key!)
  const now = Date.now()
  const info = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO accounts
       (purpose,favorite,platform_id, account, password, recovery_email, totp_secret, phone,
         backup_codes, note, status, source, expires_at, created_at, updated_at)
       VALUES (@purpose,@favorite,@platform_id, @account, @password, @recovery_email, @totp_secret,
         @phone, @backup_codes, @note, @status, @source, @expires_at, @created_at, @updated_at)`,
      )
      .run({
        platform_id: input.platform_id,
        purpose: String(req.body.purpose ?? '').trim() || null,
        favorite: req.body.favorite === true ? 1 : 0,
        ...enc,
        created_at: now,
        updated_at: now,
      })
    replaceProjects(Number(result.lastInsertRowid), projects)
    return result
  })()
  rememberSource(input.source)
  rememberStatus(input.status)
  res.json({ id: info.lastInsertRowid })
})

/** 修改（含改所属平台） */
accountsRouter.patch('/:id/favorite', (req, res) => {
  if (typeof req.body?.favorite !== 'boolean') {
    res.status(400).json({ error: '收藏状态无效' })
    return
  }
  const info = db
    .prepare('UPDATE accounts SET favorite=? WHERE id=?')
    .run(Number(req.body.favorite), Number(req.params.id))
  if (!info.changes) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ ok: true })
})
accountsRouter.put('/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare(`SELECT id FROM accounts WHERE id = ?`).get(id) as
    | { id: number }
    | undefined
  if (!existing) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  const input = getInput(req.body)
  if (!platformExists(input.platform_id)) {
    res.status(400).json({ error: '所属平台无效' })
    return
  }
  let projects = projectsFrom(req.body)
  if (projects === null) {
    res.status(400).json({ error: '项目不存在' })
    return
  }
  const current = projectIds(id)
  if (req.body.project_ids === undefined && projects && current.length > 1) {
    if (projects[0] !== current[0]) {
      res.status(409).json({ error: '账号已关联多个项目，请刷新后再编辑' })
      return
    }
    projects = undefined
  }
  if (
    projects &&
    req.body.previous_project_ids !== undefined &&
    JSON.stringify(current) !== JSON.stringify(req.body.previous_project_ids)
  ) {
    res.status(409).json({ error: '账号关联已变化，请刷新后再编辑' })
    return
  }
  const enc = encryptInput(input, req.key!)
  db.transaction(() => {
    db.prepare(
      `UPDATE accounts SET
       purpose = CASE WHEN @setPurpose THEN @purpose ELSE purpose END,
       favorite = COALESCE(@favorite,favorite),
       platform_id = @platform_id,
       account = @account,
       password = @password,
       recovery_email = @recovery_email,
       totp_secret = @totp_secret,
       phone = @phone,
       backup_codes = @backup_codes,
       note = @note,
       status = @status,
       source = @source,
       expires_at = @expires_at,
       updated_at = @updated_at
     WHERE id = @id`,
    ).run({
      id,
      platform_id: input.platform_id,
      ...enc,
      setPurpose: Number(req.body.purpose !== undefined),
      purpose: String(req.body.purpose ?? '').trim() || null,
      favorite: typeof req.body.favorite === 'boolean' ? Number(req.body.favorite) : null,
      updated_at: Date.now(),
    })
    replaceProjects(id, projects)
  })()
  rememberSource(input.source)
  rememberStatus(input.status)
  res.json({ ok: true })
})

/** 删除 */
accountsRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id)
  const info = db.prepare(`DELETE FROM accounts WHERE id = ?`).run(id)
  if (info.changes === 0) {
    res.status(404).json({ error: '账号不存在' })
    return
  }
  res.json({ ok: true })
})

/** 批量删除：body.ids = number[] */
accountsRouter.post('/bulk-delete', (req, res) => {
  const ids = req.body?.ids
  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: 'ids 必须是非空数组' })
    return
  }
  const stmt = db.prepare(`DELETE FROM accounts WHERE id = ?`)
  const tx = db.transaction((list: number[]) => {
    let n = 0
    for (const x of list) {
      n += stmt.run(Number(x)).changes
    }
    return n
  })
  const deleted = tx(ids)
  res.json({ ok: true, deleted })
})

// 单独修改项目归属，不从列表回传凭证。任一账号已不存在时整批取消。
accountsRouter.post('/bulk-project', (req, res) => {
  // 未传 action 的旧客户端沿用原有语义，新版明确区分添加、移除和清空。
  const { ids, project_id, action = 'replace' } = req.body ?? {}
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !ids.every(Number.isSafeInteger) ||
    !['add', 'remove', 'replace'].includes(action) ||
    (project_id === null && action !== 'replace') ||
    project_id === undefined ||
    !validProject(project_id)
  ) {
    res.status(400).json({ error: '请检查账号和项目' })
    return
  }
  try {
    changeProjects(ids, project_id, action)
    res.json({ ok: true })
  } catch {
    res.status(409).json({ error: '批量关联未完成，请刷新账号列表后重试' })
  }
})
