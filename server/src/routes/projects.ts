import { projectGroups, listGroups, validGroup } from './project-groups'
import { recycleProject, recycleService } from './trash'
import { reorder } from '../reorder'
import { validAvatar } from '../avatar'
import { validDescription } from '../description'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'
import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'
import { encryptNullable, decryptNullable } from '../crypto'

export const projectsRouter = Router()
projectsRouter.use(requireUnlock)
projectsRouter.use(projectGroups)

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

function unwrapQuotes(raw: string): string {
  const t = raw.trim()
  if (
    t.length >= 2 &&
    ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
  ) {
    return t.slice(1, -1).trim()
  }
  return t
}

export function directoryPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let text = unwrapQuotes(raw)
  if (!text || text.length > 4096 || /[\u0000-\u001f\u007f]/.test(text)) return null

  if (/^file:\/\//i.test(text)) {
    try {
      const u = new URL(text)
      if (u.protocol !== 'file:' || (u.hostname && u.hostname.toLowerCase() !== 'localhost'))
        return null
      const decoded = decodeURIComponent(u.pathname)
      if (/[\u0000-\u001f\u007f]/.test(decoded)) return null
      text = /^\/[a-zA-Z]:(?:\/|$)/.test(decoded) ? decoded.slice(1) : decoded
    } catch {
      return null
    }
  }

  // Windows 本地盘符路径，如 D:\、D:\projects\演示、D:/work/app（拒绝 UNC 网络路径）
  if (/^[a-zA-Z]:[\\/]/.test(text)) {
    const drive = text[0].toUpperCase() + ':'
    const rest = text.slice(2)
    if (/[<>:"|?*]/.test(rest)) return null
    const parts: string[] = []
    for (const seg of rest.split(/[\\/]+/)) {
      if (!seg || seg === '.') continue
      if (seg === '..') {
        parts.pop()
        continue
      }
      if (/[. ]$/.test(seg)) return null
      parts.push(seg)
    }
    return parts.length ? `${drive}\\${parts.join('\\')}` : `${drive}\\`
  }

  // Linux / Unix 本地路径，如 /opt/app、/、~/projects/app（拒绝 // 协议相对或网络共享路径）
  if (/^\/(?!\/)/.test(text) || /^~(?:\/|$)/.test(text)) {
    if (text.includes('\\')) return null
    const home = text.startsWith('~')
    const rest = text.slice(1)
    const parts: string[] = []
    for (const seg of rest.split(/\/+/)) {
      if (!seg || seg === '.') continue
      if (seg === '..') {
        if (home && !parts.length) return null
        parts.pop()
        continue
      }
      parts.push(seg)
    }
    if (home) return parts.length ? `~/${parts.join('/')}` : '~'
    return parts.length ? `/${parts.join('/')}` : '/'
  }

  return null
}

export function serviceAddress(raw: unknown): string | null {
  const dir = directoryPath(raw)
  if (dir || typeof raw !== 'string') return dir
  const text = raw.trim()
  if (!text || /^[/.~\\]/.test(text)) return null
  if (/^https?:\/\//i.test(text)) return website(text)
  if (/^[a-z][a-z0-9+.-]*:(?![0-9])/i.test(text)) return null
  return website('https://' + text)
}

function defaultLabel(target: string): string {
  if (/^https?:\/\//i.test(target)) return new URL(target).host.slice(0, 80)
  const trimmed = target.replace(/[\\/]+$/, '')
  if (!trimmed || /^[A-Z]:$/i.test(trimmed) || trimmed === '~') return target
  const idx = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  const base = idx >= 0 ? trimmed.slice(idx + 1) : trimmed
  return (base || target).slice(0, 80)
}

export type DirectoryOpenReason =
  | 'remote'
  | 'cross_platform'
  | 'headless'
  | 'not_found'
  | 'not_directory'
  | 'unavailable'

type DirectoryOpener = (resolvedPath: string) => Promise<boolean>

// Wait for the launcher to finish, not just for its process to start. On Windows
// Explorer's exit code is ambiguous; use the folder's ShellExecute verb instead.
function defaultOpenWithSystem(resolvedPath: string): Promise<boolean> {
  const windows = process.platform === 'win32'
  const command = windows
    ? win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open'
  const args = windows
    ? ['-NoLogo', '-NonInteractive', '-NoProfile', '-Command',
        'Start-Process -FilePath $env:MIXIA_FOLDER -Verb Explore -ErrorAction Stop']
    : [resolvedPath]
  return new Promise((resolve) => {
    execFile(command, args, {
      windowsHide: true,
      timeout: 8000,
      // Never interpolate a path into a command string.
      env: windows ? { SystemRoot: process.env.SystemRoot, MIXIA_FOLDER: resolvedPath } : process.env,
    }, (err) => resolve(!err))
  })
}

let openWithSystem: DirectoryOpener = defaultOpenWithSystem
export function setDirectoryOpener(fn?: DirectoryOpener) {
  openWithSystem = fn ?? defaultOpenWithSystem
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
  group_id: number | null
  id: number
  name: string
  avatar: string | null
  icon_slot: number
  fields: string | null
  directory: string | null
  description: string | null
  links: string | null
  expires_at: number | null
}
interface Service {
  label: string
  url: string
  urls?: string[]
  urlLabels?: string[]
  account?: string
  password?: string
  note?: string
  kind?: string
  location?: string
}
function serviceUrls(s: Pick<Service, 'url' | 'urls'>): string[] {
  const list = Array.isArray(s.urls) && s.urls.length ? s.urls : [s.url]
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of list) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item)
      result.push(item)
    }
  }
  return result.length ? result : [s.url]
}
function readServices(row: ProjectRow, key: Buffer): Service[] {
  return JSON.parse(decryptNullable(row.links, key) || '[]')
}
function findProject(id: number) {
  return db.prepare('SELECT id,name,links,expires_at,description,avatar,icon_slot,directory,fields,group_id FROM projects WHERE id=?').get(id) as
    | ProjectRow
    | undefined
}
// 下标只对这一版列表有效，阻止旧窗口把密码写到排序已经变化的服务。
function revision(row: ProjectRow) {
  return createHash('sha256')
    .update(JSON.stringify([row.id, row.name, row.links, row.expires_at, row.description, row.avatar, row.directory, row.fields, row.group_id]))
    .digest('hex')
}
function hasDetails(s: Service) {
  return !!(
    s.account ||
    s.password ||
    s.note ||
    s.kind ||
    s.location ||
    s.urlLabels?.some(Boolean) ||
    serviceUrls(s).length > 1
  )
}
// Single-address clients edit only the primary address. Only an explicit urls list
// can remove extra entries. Keep names attached to their addresses across reordering.
function address(raw: unknown, previous?: Service) {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Service>
  let label = String(value.label ?? '').trim()
  if (label.length > 80) {
    if (label !== previous?.label) return null
    label = label.slice(0, 80)
  }
  const before = previous ? serviceUrls(previous) : []
  const primaryOnly = value.urls === undefined
  const list = primaryOnly ? [value.url] : value.urls
  if (!Array.isArray(list) || !list.length || list.length > 10) return null
  const names = value.urlLabels
  if (names !== undefined && (!Array.isArray(names) || names.length !== list.length)) return null

  const urls: string[] = []
  const urlLabels: string[] = []
  for (let i = 0; i < list.length; i++) {
    const url = serviceAddress(list[i])
    if (!url || urls.includes(url)) return null
    const old = before.indexOf(url)
    const name = names ? names[i] : previous?.urlLabels?.[primaryOnly && old < 0 ? 0 : old] ?? ''
    if (typeof name !== 'string' || name.trim().length > 80) return null
    urls.push(url)
    urlLabels.push(name.trim())
  }
  if (primaryOnly) {
    for (let i = 1; i < before.length; i++) {
      if (urls.includes(before[i])) return null
      urls.push(before[i])
      urlLabels.push(previous?.urlLabels?.[i] ?? '')
    }
  }
  return {
    label: label || defaultLabel(urls[0]),
    url: urls[0],
    urls: urls.length > 1 ? urls : undefined,
    urlLabels: urlLabels.some(Boolean) ? urlLabels : undefined,
  }
}
interface Field {
  name: string
  type: 'text' | 'url' | 'secret'
  value: string
}
function readFields(row: ProjectRow, key: Buffer): Field[] {
  return JSON.parse(decryptNullable(row.fields, key) ?? '[]')
}

function projectFields(input: unknown, previous: Field[]) {
  if (!Array.isArray(input) || input.length > 30) return null
  const result: Field[] = []
  for (const f of input) {
    if (!f || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 60 ||
        !['text', 'url', 'secret'].includes(f.type)) return null
    let value = f.value
    if (f.type === 'secret' && value === undefined && Number.isInteger(f.index)) {
      const old = previous[f.index]
      if (old?.type === 'secret') value = old.value
    }
    if (typeof value !== 'string' || !value.trim() || value.length > 4096) return null
    if (f.type === 'url' && !website(value)) return null
    result.push({ name: f.name.trim(), type: f.type, value: f.type === 'secret' ? value : value.trim() })
  }
  return result
}

const conflict = '项目已在其他窗口更新，请刷新后重试'
projectsRouter.post('/reorder',reorder('projects'))
projectsRouter.get('/', (req, res) => {
  const rows = db
    .prepare('SELECT id,name,links,expires_at,description,avatar,icon_slot,directory,fields,group_id FROM projects ORDER BY sort_order,id')
    .all() as ProjectRow[]
  res.json({
    groups: listGroups(req.key!),
    projects: rows.map((row) => ({
      group_id: row.group_id,
      id: row.id,
      name: row.name,
      avatar: decryptNullable(row.avatar, req.key!),
      icon_slot: row.icon_slot,
      fields: readFields(row, req.key!).map(({name, type, value}, index) => ({
        name, type, index, value: type === 'secret' ? undefined : value,
      })),
      directory: decryptNullable(row.directory, req.key!),
      description: decryptNullable(row.description, req.key!),
      revision: revision(row),
      expires_at: row.expires_at,
      links: readServices(row, req.key!).map((svc, index) => {
        const urls = serviceUrls(svc)
        return {
          label: svc.label.slice(0, 80),
          urlLabels: urls.map((_, i) => svc.urlLabels?.[i] ?? ''),
          url: urls[0],
          urls,
          index,
          account: svc.account || '',
          has_password: !!svc.password,
          note: svc.note || '',
          kind: svc.kind || '',
          location: svc.location || '',
        }
      }),
    })),
  })
})

projectsRouter.get('/:id/fields/:index', (req, res) => {
  const row = findProject(Number(req.params.id))
  if (!row) return void res.status(404).json({ error: '项目不存在' })
  if (req.query.revision !== revision(row)) return void res.status(409).json({ error: conflict })
  const field = readFields(row, req.key!)[Number(req.params.index)]
  if (field?.type !== 'secret') return void res.status(404).json({ error: '敏感字段不存在' })
  res.json({ value: field.value })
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

projectsRouter.post(['/:id/directory/open', '/:id/services/:index/open'], async (req, res) => {
  const row = findProject(Number(req.params.id))
  if (!row) {
    res.status(404).json({ error: '项目不存在' })
    return
  }
  if (req.body?.revision !== revision(row)) {
    res.status(409).json({ error: conflict })
    return
  }
  // Only open a stored target from the unlocked project, never a path in this request.
  let directory: string | null
  if (req.params.index === undefined) {
    directory = decryptNullable(row.directory, req.key!)
  } else {
    const service = readServices(row, req.key!)[Number(req.params.index)]
    if (!service) {
      res.status(404).json({ error: '服务不存在' })
      return
    }
    const urls = serviceUrls(service)
    const addrIndex = req.body?.addrIndex === undefined ? 0 : req.body.addrIndex
    if (!Number.isSafeInteger(addrIndex) || addrIndex < 0 || addrIndex >= urls.length) {
      res.status(404).json({ error: '服务地址不存在' })
      return
    }
    directory = urls[addrIndex]
  }
  const dir = directoryPath(directory)
  if (!dir) {
    res.status(400).json({ error: '未设置有效的本地目录' })
    return
  }
  const authority = req.get('host') || ''
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(authority)
  const remoteAddr = req.socket?.remoteAddress || ''
  const localSocket =
    remoteAddr === '127.0.0.1' ||
    remoteAddr === '::1' ||
    remoteAddr === '::ffff:127.0.0.1'
  // A loopback peer alone is not proof of a GUI client (e.g. SSH port forwarding).
  const localLaunch = process.env.MIXIA_LOCAL_OPEN === '1' &&
    !process.env.PUBLIC_ORIGIN && !process.env.SSH_CONNECTION && !process.env.SSH_CLIENT &&
    !req.get('forwarded') && !req.get('x-forwarded-for') && !req.get('x-forwarded-host')
  if (!localLaunch || !localHost || !localSocket) {
    res.json({ opened: false, reason: 'remote' as DirectoryOpenReason, path: dir })
    return
  }
  const isWinPath = /^[A-Z]:\\/.test(dir)
  if ((process.platform === 'win32') !== isWinPath) {
    res.json({ opened: false, reason: 'cross_platform' as DirectoryOpenReason, path: dir })
    return
  }
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    res.json({ opened: false, reason: 'headless' as DirectoryOpenReason, path: dir })
    return
  }
  const expanded =
    !isWinPath && (dir === '~' || dir.startsWith('~/'))
      ? dir === '~'
        ? homedir()
        : posix.join(homedir(), dir.slice(2))
      : dir
  const resolved = isWinPath ? win32.resolve(expanded) : posix.resolve(expanded)
  let real: string
  try {
    if (!(await stat(resolved)).isDirectory()) {
      res.json({ opened: false, reason: 'not_directory' as DirectoryOpenReason, path: dir })
      return
    }
    real = await realpath(resolved)
    if (!(await stat(real)).isDirectory()) {
      res.json({ opened: false, reason: 'not_directory' as DirectoryOpenReason, path: dir })
      return
    }
  } catch {
    res.json({ opened: false, reason: 'not_found' as DirectoryOpenReason, path: dir })
    return
  }
  if (isWinPath && !/^[a-zA-Z]:\\/.test(real)) {
    res.json({ opened: false, reason: 'unavailable' as DirectoryOpenReason, path: dir })
    return
  }
  // macOS packages are directories but opening one can launch an application.
  if (process.platform === 'darwin' && /\.(app|bundle|pkg|workflow|plugin)$/i.test(real)) {
    res.json({ opened: false, reason: 'unavailable' as DirectoryOpenReason, path: dir })
    return
  }
  const current = findProject(row.id)
  if (!current || revision(current) !== req.body.revision) {
    res.status(409).json({ error: conflict })
    return
  }
  const opened = await openWithSystem(real).catch(() => false)
  res.json(
    opened
      ? { opened: true, path: dir }
      : { opened: false, reason: 'unavailable' as DirectoryOpenReason, path: dir },
  )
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
  let removed: Service | undefined
  if (remove === true) {
    if (index === null) {
      res.status(400).json({ error: '请选择服务' })
      return
    }
    removed=list.splice(index, 1)[0]
  } else {
    const link = address(service, index === null ? undefined : list[index])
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
    const next: Service = {
      ...link,
      account,
      password,
      note,
      kind,
      location,
    }
    if (index === null) {
      if (list.length >= 100) {
        res.status(400).json({ error: '每个项目最多保存 100 个服务' })
        return
      }
      list.push(next)
    } else list[index] = next
  }
  const trashIds=db.transaction(()=>{
    const ids=removed?[recycleService(row,removed,index,req.key!)]:[]
    db.prepare('UPDATE projects SET links=? WHERE id=?').run(
      encryptNullable(JSON.stringify(list), req.key!),row.id)
    return ids
  })()
  res.json({ ok: true,trashIds })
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
  const groupId = req.body.group_id === undefined ? row?.group_id ?? null : req.body.group_id
  if (!validGroup(groupId)) {
    res.status(400).json({ error: '分组不存在，请重新选择' })
    return
  }
  let fields = row?.fields ?? null
  if (req.body.fields !== undefined) {
    if (row && req.body.revision !== revision(row)) {
      res.status(409).json({ error: conflict })
      return
    }
    const checked = projectFields(req.body.fields, row ? readFields(row, req.key!) : [])
    if (!checked) {
      res.status(400).json({ error: '请检查自定义信息的名称、内容和网址' })
      return
    }
    fields = checked.length ? encryptNullable(JSON.stringify(checked), req.key!) : null
  }
  let storedDirectory = row?.directory ?? null
  if (req.body.directory !== undefined) {
    const value = req.body.directory
    const path = directoryPath(value)
    if (!path && value !== null && !(typeof value === 'string' && !value.trim())) {
      res.status(400).json({ error: '请填写完整的本地目录路径' })
      return
    }
    storedDirectory = encryptNullable(path, req.key!)
  }
  const avatar = req.body.avatar
  if (!validAvatar(avatar, true)) {
    res.status(400).json({ error: '头像格式无效，请重新选择图片' })
    return
  }
  const storedAvatar = avatar === undefined
    ? row?.avatar ?? null
    : encryptNullable(avatar === 'auto' ? null : avatar, req.key!)
  const description = req.body?.description
  if (!validDescription(description)) {
    res.status(400).json({ error: '说明应为 2000 字以内的文本' })
    return
  }
  const storedDescription = description === undefined
    ? row?.description ?? null
    : encryptNullable(description?.trim(), req.key!)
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
    const i = item?.index
    const indexed = row && i !== undefined
    if (indexed && (!Number.isSafeInteger(i) || !previous[i] || retained.has(i))) {
      res.status(409).json({ error: conflict })
      return
    }
    const prev = indexed ? previous[i] : undefined
    const link = address(item, prev)
    if (!link) {
      res.status(400).json({ error: '请检查地址与名称，支持 HTTP / HTTPS 网址或本地目录路径' })
      return
    }
    if (prev) retained.add(i)
    entries.push({ ...prev, ...link })
  }
  if (previous.some((s, i) => hasDetails(s) && !retained.has(i))) {
    res.status(409).json({ error: '请在服务详情中单独删除含详细信息或多个地址的服务' })
    return
  }
  const encrypted = encryptNullable(JSON.stringify(entries), req.key!)
  if (!row) {
    const created = db
      .prepare(`INSERT INTO projects(name,links,expires_at,description,avatar,directory,fields,group_id,sort_order,icon_slot)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(sort_order),0)+1, MIN(4, COALESCE(MAX(icon_slot) + 1, 0)) FROM projects`)
      .run(name, encrypted, expiresAt, storedDescription, storedAvatar, storedDirectory, fields, groupId)
    res.json({ id: created.lastInsertRowid })
  } else {
    const trashIds=db.transaction(()=>{
    const ids=previous.flatMap((svc,i)=>retained.has(i)?[]:[recycleService(row,svc,i,req.key!)])
    db.prepare('UPDATE projects SET name=?,links=?,expires_at=?,description=?,avatar=?,directory=?,fields=?,group_id=? WHERE id=?').run(
      name,
      encrypted,
      expiresAt,
      storedDescription,
      storedAvatar,
      storedDirectory,
      fields,
      groupId,
      row.id,
    )
    return ids
    })()
    res.json({ id: row.id,trashIds })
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
  const trashIds=recycleProject(row.id,req.key!)
  res.json({ ok: true,trashIds })
})
