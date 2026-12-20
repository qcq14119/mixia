import { encryptNullable, decryptNullable } from './crypto'

// 加密字段（凭证类六项）
export const ENCRYPTED_FIELDS = [
  'account',
  'password',
  'recovery_email',
  'totp_secret',
  'phone',
  'backup_codes',
] as const

// 明文字段
export const PLAIN_FIELDS = ['note', 'status', 'source', 'expires_at'] as const

export type EncryptedField = (typeof ENCRYPTED_FIELDS)[number]
export type PlainField = (typeof PLAIN_FIELDS)[number]

/** 数据库行（加密字段为密文 / null） */
export interface AccountRow {
  project_id: number | null
  purpose: string | null
  favorite: number
  id: number
  platform_id: number
  account: string | null
  password: string | null
  recovery_email: string | null
  totp_secret: string | null
  phone: string | null
  backup_codes: string | null
  note: string | null
  status: string | null
  source: string | null
  expires_at: number | null
  created_at: number
  updated_at: number
}

/** 解密后的账号（明文，供前端展示 / 导出） */
export interface AccountPlain {
  project_id: number | null
  purpose: string | null
  favorite: boolean
  id: number
  platform_id: number
  platform_name?: string
  account: string | null
  password: string | null
  recovery_email: string | null
  totp_secret: string | null
  phone: string | null
  backup_codes: string | null
  note: string | null
  status: string | null
  source: string | null
  expires_at: number | null
  created_at: number
  updated_at: number
  has_totp: boolean
}

/** 用户可写入的账号字段（新增 / 编辑请求体） */
export interface AccountInput {
  platform_id: number
  account?: string | null
  password?: string | null
  recovery_email?: string | null
  totp_secret?: string | null
  phone?: string | null
  backup_codes?: string | null
  note?: string | null
  status?: string | null
  source?: string | null
  expires_at?: number | null
}

function strOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

function timestampOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** 把数据库行解密为明文账号对象 */
export function decryptRow(row: AccountRow, key: Buffer): AccountPlain {
  return {
    id: row.id,
    project_id: row.project_id ?? null,
    purpose: row.purpose ?? null,
    favorite: !!row.favorite,
    platform_id: row.platform_id,
    account: decryptNullable(row.account, key),
    password: decryptNullable(row.password, key),
    recovery_email: decryptNullable(row.recovery_email, key),
    totp_secret: decryptNullable(row.totp_secret, key),
    phone: decryptNullable(row.phone, key),
    backup_codes: decryptNullable(row.backup_codes, key),
    note: row.note,
    status: row.status,
    source: row.source,
    expires_at: row.expires_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    has_totp: !!row.totp_secret,
  }
}

/** 把用户输入加密为可写库的列值 */
export function encryptInput(
  input: AccountInput,
  key: Buffer,
): {
  account: string | null
  password: string | null
  recovery_email: string | null
  totp_secret: string | null
  phone: string | null
  backup_codes: string | null
  note: string | null
  status: string | null
  source: string | null
  expires_at: number | null
} {
  return {
    account: encryptNullable(strOrNull(input.account), key),
    password: encryptNullable(strOrNull(input.password), key),
    recovery_email: encryptNullable(strOrNull(input.recovery_email), key),
    totp_secret: encryptNullable(strOrNull(input.totp_secret), key),
    phone: encryptNullable(strOrNull(input.phone), key),
    backup_codes: encryptNullable(strOrNull(input.backup_codes), key),
    note: strOrNull(input.note),
    status: strOrNull(input.status),
    source: strOrNull(input.source),
    expires_at: timestampOrNull(input.expires_at),
  }
}

/** 判断解密后账号是否命中搜索词（账号 / 备注 / 辅助邮箱 / 手机号） */
export function matchesQuery(acc: AccountPlain, q: string): boolean {
  if (!q) return true
  const needle = q.toLowerCase()
  const fields = [
    acc.account,
    acc.purpose,
    acc.platform_name,
    acc.source,
    acc.note,
    acc.recovery_email,
    acc.phone,
    acc.status,
  ]
  return fields.some((f) => f && f.toLowerCase().includes(needle))
}
