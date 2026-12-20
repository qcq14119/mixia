import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'
import { AccountRow, decryptRow, AccountPlain } from '../accounts-util'
import { deriveKey, generateSalt, encrypt, decrypt } from '../crypto'

export const exporterRouter = Router()

exporterRouter.use(requireUnlock)

type ExportFormat = 'txt' | 'json' | 'csv'

/** 取出要导出的账号（已解密），附带平台名 */
function loadAccounts(ids: number[] | null, key: Buffer): AccountPlain[] {
  const platformNames = new Map<number, string>()
  for (const p of db
    .prepare(`SELECT id, name FROM platforms`)
    .all() as { id: number; name: string }[]) {
    platformNames.set(p.id, p.name)
  }

  let rows: AccountRow[]
  if (ids && ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',')
    rows = db
      .prepare(
        `SELECT * FROM accounts WHERE id IN (${placeholders})
         ORDER BY platform_id ASC, id ASC`,
      )
      .all(...ids) as AccountRow[]
  } else {
    rows = db
      .prepare(`SELECT * FROM accounts ORDER BY platform_id ASC, id ASC`)
      .all() as AccountRow[]
  }

  return rows.map((r) => {
    const dec = decryptRow(r, key)
    dec.platform_name = platformNames.get(r.platform_id)
    return dec
  })
}

/** `----` 文本格式：账号----密码----辅助邮箱----2FA（每行一条） */
function toTxt(list: AccountPlain[]): string {
  return list
    .map((a) =>
      [a.account ?? '', a.password ?? '', a.recovery_email ?? '', a.totp_secret ?? '']
        .join('----'),
    )
    .join('\n')
}

/** JSON：全字段（含平台名 / 状态 / 备注） */
function toJson(list: AccountPlain[]): string {
  const out = list.map((a) => ({
    platform: a.platform_name ?? '',
    account: a.account,
    password: a.password,
    recovery_email: a.recovery_email,
    totp_secret: a.totp_secret,
    phone: a.phone,
    backup_codes: a.backup_codes,
    status: a.status,
    source: a.source,
    expires_at: a.expires_at,
    note: a.note,
  }))
  return JSON.stringify(out, null, 2)
}

/** CSV：转义双引号与逗号 */
function toCsv(list: AccountPlain[]): string {
  const headers = [
    'platform',
    'account',
    'password',
    'recovery_email',
    'totp_secret',
    'phone',
    'backup_codes',
    'status',
    'source',
    'expires_at',
    'note',
  ]
  const esc = (v: string | number | null): string => {
    const s = v === null ? '' : String(v)
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"'
    }
    return s
  }
  const lines = [headers.join(',')]
  for (const a of list) {
    lines.push(
      [
        a.platform_name ?? '',
        a.account,
        a.password,
        a.recovery_email,
        a.totp_secret,
        a.phone,
        a.backup_codes,
        a.status,
        a.source,
        a.expires_at,
        a.note,
      ]
        .map(esc)
        .join(','),
    )
  }
  return lines.join('\n')
}

function buildPlain(list: AccountPlain[], format: ExportFormat): {
  body: string
  mime: string
  ext: string
} {
  if (format === 'json') {
    return { body: toJson(list), mime: 'application/json', ext: 'json' }
  }
  if (format === 'csv') {
    return { body: toCsv(list), mime: 'text/csv', ext: 'csv' }
  }
  return { body: toTxt(list), mime: 'text/plain', ext: 'txt' }
}

/**
 * 导出。
 * body: {
 *   ids?: number[],            // 省略 = 全部
 *   format: 'txt'|'json'|'csv',
 *   encrypted: boolean,
 *   exportPassword?: string    // encrypted=true 时必填，可与主密码不同
 * }
 * 返回下载文件（明文对应格式；加密返回 .enc JSON 包）。
 */
exporterRouter.post('/', (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? (req.body.ids as unknown[]).map((x) => Number(x)).filter((n) => Number.isFinite(n))
    : null
  const format = (String(req.body?.format ?? 'txt') as ExportFormat)
  const encrypted = !!req.body?.encrypted

  if (!['txt', 'json', 'csv'].includes(format)) {
    res.status(400).json({ error: '不支持的格式' })
    return
  }

  const list = loadAccounts(ids, req.key!)
  if (list.length === 0) {
    res.status(400).json({ error: '没有可导出的账号' })
    return
  }

  const plain = buildPlain(list, format)
  const stamp = new Date()
    .toISOString()
    .replace(/[:T]/g, '-')
    .slice(0, 19)

  if (!encrypted) {
    res.setHeader('Content-Type', `${plain.mime}; charset=utf-8`)
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="accounts-${stamp}.${plain.ext}"`,
    )
    res.send(plain.body)
    return
  }

  // 加密导出：用独立导出密码再做 scrypt + AES-GCM
  const exportPassword = String(req.body?.exportPassword ?? '')
  if (exportPassword.length < 4) {
    res.status(400).json({ error: '导出密码至少 4 位' })
    return
  }
  const salt = generateSalt()
  const expKey = deriveKey(exportPassword, salt)
  const ciphertext = encrypt(plain.body, expKey)
  // 加密包：自描述 JSON，便于本应用反向解开
  const pkg = {
    app: 'account-manager',
    type: 'encrypted-export',
    version: 1,
    format,
    salt: salt.toString('base64'),
    payload: ciphertext,
    createdAt: Date.now(),
  }
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="accounts-${stamp}.enc"`,
  )
  res.send(JSON.stringify(pkg, null, 2))
})

/**
 * 解开加密导出包（验证 / 找回用）。
 * body: { pkg: <对象或字符串>, exportPassword: string }
 * 返回 { format, content }（明文）。
 */
exporterRouter.post('/decrypt', (req, res) => {
  let pkg = req.body?.pkg
  try {
    if (typeof pkg === 'string') pkg = JSON.parse(pkg)
  } catch {
    res.status(400).json({ error: '加密包不是有效 JSON' })
    return
  }
  if (!pkg || pkg.type !== 'encrypted-export' || !pkg.salt || !pkg.payload) {
    res.status(400).json({ error: '不是有效的加密导出包' })
    return
  }
  const exportPassword = String(req.body?.exportPassword ?? '')
  if (!exportPassword) {
    res.status(400).json({ error: '请提供导出密码' })
    return
  }
  try {
    const salt = Buffer.from(String(pkg.salt), 'base64')
    const key = deriveKey(exportPassword, salt)
    const content = decrypt(String(pkg.payload), key)
    res.json({ format: pkg.format ?? 'txt', content })
  } catch {
    res.status(401).json({ error: '导出密码错误或加密包损坏' })
  }
})
