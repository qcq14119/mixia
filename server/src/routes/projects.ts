import { createHash } from 'node:crypto'
import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'
import { encryptNullable, decryptNullable } from '../crypto'

export const projectsRouter = Router()
projectsRouter.use(requireUnlock)

export function website(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 4096 || /[\s\\]/.test(raw.trim()))
    return null
  try {
    const u = new URL(raw.trim())
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null
  } catch {
    return null
  }
}

export function validProject(id: unknown) {
  return (
    id === null ||
    id === undefined ||
    (Number.isSafeInteger(id) && !!db.prepare('SELECT id FROM projects WHERE id=?').get(id))
  )
}

// 旧版的每个网址就是一个未填写登录信息的服务。账密、备注与网址一起加密。
interface ProjectRow {
  id: number
  name: string
  links: string | null
  expires_at: number | null
}
interface Service {
  label: string
  url: string
  account?: string
  password?: string
  note?: string
  kind?: string
  location?: string
}
function readServices(row: ProjectRow, key: Buffer): Service[] {
  return JSON.parse(decryptNullable(row.links, key) || '[]')
}
function findProject(id: number) {
  return db.prepare('SELECT id,name,links,expires_at FROM projects WHERE id=?').get(id) as
    | ProjectRow
    | undefined
}
// 下标只对这一版列表有效，阻止旧窗口把密码写到排序已经变化的服务。
function revision(row: ProjectRow) {
  return createHash('sha256')
    .update(JSON.stringify([row.id, row.name, row.links, row.expires_at]))
    .digest('hex')
}
function hasDetails(s: Service) {
  return !!(s.account || s.password || s.note || s.kind || s.location)
}
function address(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Service>
  const url = website(value.url)
  const label = String(value.label ?? '').trim()
  if (!url || label.length > 80) return null
  return { label: label || new URL(url).host, url }
}
const conflict = '项目已在其他窗口更新，请刷新后重试'
projectsRouter.get('/', (req, res) => {
  const rows = db
    .prepare('SELECT id,name,links,expires_at FROM projects ORDER BY id')
    .all() as ProjectRow[]
  res.json({
    projects: rows.map((row) => ({
      id: row.id,
      name: row.name,
      revision: revision(row),
      expires_at: row.expires_at,
      links: readServices(row, req.key!).map(
        ({ label, url, account, password, note, kind, location }, index) => ({
          label,
          url,
          index,
          account: account || '',
          has_password: !!password,
          note: note || '',
          kind: kind || '',
          location: location || '',
        }),
      ),
    })),
  })
})

projectsRouter.get('/:id/services/:index/password', (req, res) => {
  const row = findProject(Number(req.params.id))
  if (!row) {
    res.status(404).json({ error: '项目不存在' })
    return
  }
  if (req.query.revision !== revision(row)) {
    res.status(409).json({ error: conflict })
    return
  }
  const service = readServices(row, req.key!)[Number(req.params.index)]
  if (!service) {
    res.status(404).json({ error: '服务不存在' })
    return
  }
  res.json({ password: service.password ?? '' })
})

projectsRouter.patch('/:id/services', (req, res) => {
  const row = findProject(Number(req.params.id))
  if (!row) {
    res.status(404).json({ error: '项目不存在' })
    return
  }
  if (req.body?.revision !== revision(row)) {
    res.status(409).json({ error: conflict })
    return
  }
  const list = readServices(row, req.key!)
  const { index, service, remove } = req.body
  if (index !== null && (!Number.isSafeInteger(index) || !list[index])) {
    res.status(404).json({ error: '服务不存在' })
    return
  }
  if (remove === true) {
    if (index === null) {
      res.status(400).json({ error: '请选择服务' })
      return
    }
    list.splice(index, 1)
  } else {
    const link = address(service)
    if (
      !link ||
      typeof service.account !== 'string' ||
      typeof service.note !== 'string' ||
      (service.password !== undefined && typeof service.password !== 'string')
    ) {
      res.status(400).json({ error: '请检查服务地址和登录信息' })
      return
    }
    const account = service.account.trim(),
      note = service.note.trim()
    const kind = String(service.kind ?? '').trim(),
      location = String(service.location ?? '').trim()
    if (kind.length > 30 || location.length > 500) {
      res.status(400).json({ error: '服务类型或部署位置过长' })
      return
    }
    const password = service.password ?? (index === null ? '' : (list[index].password ?? ''))
    if (account.length > 1024 || note.length > 8192 || password.length > 4096) {
      res.status(400).json({ error: '账号、密码或备注超过长度限制' })
      return
    }
    const next = { ...link, account, password, note, kind, location }
    if (index === null) {
      if (list.length >= 100) {
        res.status(400).json({ error: '每个项目最多保存 100 个服务' })
        return
      }
      list.push(next)
    } else list[index] = next
  }
  db.prepare('UPDATE projects SET links=? WHERE id=?').run(
    encryptNullable(JSON.stringify(list), req.key!),
    row.id,
  )
  res.json({ ok: true })
})

const write: import('express').RequestHandler = (req, res) => {
  const id = req.method === 'PUT' ? Number(req.params.id) : null
  const name = String(req.body?.name ?? '').trim()
  const links = req.body?.links
  if (!name || name === '所有项目' || name.length > 80 || !Array.isArray(links) || links.length > 100) {
    res.status(400).json({ error: '请检查项目名称和服务数量（最多 100 条）' })
    return
  }
  const row = id === null ? undefined : findProject(id)
  if (id !== null && !row) {
    res.status(404).json({ error: '项目不存在' })
    return
  }
  if (db.prepare('SELECT id FROM projects WHERE name=? AND id<>?').get(name, id ?? -1)) {
    res.status(409).json({ error: '项目名称已存在' })
    return
  }
  // Older clients may update the project without sending a deadline. Only explicit null clears it.
  const expiresAt = req.body.expires_at === undefined ? (row?.expires_at ?? null) : req.body.expires_at
  if (
    expiresAt !== null &&
    (!Number.isSafeInteger(expiresAt) || expiresAt <= 0 || expiresAt >= Date.UTC(10000, 0, 1))
  ) {
    res.status(400).json({ error: '项目到期日期无效' })
    return
  }
  const previous = row ? readServices(row, req.key!) : []
  if (
    row &&
    (req.body.revision !== undefined || previous.some(hasDetails)) &&
    req.body.revision !== revision(row)
  ) {
    res.status(409).json({ error: conflict })
    return
  }
  const entries: Service[] = []
  const retained = new Set<number>()
  for (const item of links) {
    const link = address(item)
    if (!link) {
      res.status(400).json({ error: '请检查网址与名称，仅支持 HTTP 或 HTTPS' })
      return
    }
    const i = item.index
    if (row && i !== undefined) {
      if (!Number.isSafeInteger(i) || !previous[i] || retained.has(i)) {
        res.status(409).json({ error: conflict })
        return
      }
      retained.add(i)
      entries.push({ ...previous[i], ...link })
    } else entries.push(link)
  }
  if (previous.some((s, i) => hasDetails(s) && !retained.has(i))) {
    res.status(409).json({ error: '请在服务详情中单独删除带有登录信息或备注的服务' })
    return
  }
  const encrypted = encryptNullable(JSON.stringify(entries), req.key!)
  if (!row) {
    const created = db
      .prepare('INSERT INTO projects(name,links,expires_at) VALUES(?,?,?)')
      .run(name, encrypted, expiresAt)
    res.json({ id: created.lastInsertRowid })
  } else {
    db.prepare('UPDATE projects SET name=?,links=?,expires_at=? WHERE id=?').run(
      name,
      encrypted,
      expiresAt,
      row.id,
    )
    res.json({ id: row.id })
  }
}
projectsRouter.post('/', write)
projectsRouter.put('/:id', write)
projectsRouter.delete('/:id', (req, res) => {
  const row = findProject(Number(req.params.id))
  if (!row) {
    res.status(404).json({ error: '项目不存在' })
    return
  }
  if (
    (req.query.revision !== undefined || readServices(row, req.key!).some(hasDetails)) &&
    req.query.revision !== revision(row)
  ) {
    res.status(409).json({ error: conflict })
    return
  }
  db.prepare('DELETE FROM projects WHERE id=?').run(row.id)
  res.json({ ok: true })
})
