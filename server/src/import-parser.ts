import { looksLikeTotpSecret } from './totp'

export const IMPORT_FIELDS = [
  'account',
  'password',
  'recovery_email',
  'totp_secret',
  'phone',
  'backup_codes',
  'note',
  'status',
  'source',
  'expires_at',
  'ignore',
] as const

export type ImportField = (typeof IMPORT_FIELDS)[number]

export interface CustomImportFormat {
  separator: string
  fields: ImportField[]
}

/** 解析后的单行预览 */
export interface ParsedRow {
  /** 原始行号（从 1 起） */
  line: number
  /** 原始整行文本 */
  raw: string
  account: string | null
  password: string | null
  recovery_email: string | null
  totp_secret: string | null
  phone: string | null
  backup_codes: string | null
  note: string | null
  status: string | null
  source: string | null
  expires_at: string | null
  /** 切分后的段数 */
  segments: number
  /** 是否被解析器视为有效（至少有账号 + 密码） */
  valid: boolean
}

const SEP = '----'

/**
 * 把一行按 `----` 拆分并智能映射字段。
 * 规则（按段数）：
 *  - 1 段：仅账号（缺密码，标记 invalid，但仍展示供修正）
 *  - 2 段：账号 / 密码
 *  - 3 段：账号 / 密码 / 第三段（base32 → 2FA，否则辅助邮箱）
 *  - 4 段及以上：账号 / 密码 / 辅助邮箱 / 2FA（取第 4 段；多余段忽略）
 * 末段若为长 base32 串则强制识别为 2FA 密钥。
 */
export function parseLine(raw: string, line: number): ParsedRow {
  const trimmed = raw.trim()
  const parts = trimmed.split(SEP).map((p) => p.trim())
  const segments = parts.length

  let account: string | null = null
  let password: string | null = null
  let recovery_email: string | null = null
  let totp_secret: string | null = null

  if (segments >= 1) account = parts[0] || null
  if (segments >= 2) password = parts[1] || null

  if (segments === 3) {
    // 第三段：base32 → 2FA，否则当辅助邮箱
    if (looksLikeTotpSecret(parts[2])) {
      totp_secret = parts[2] || null
    } else {
      recovery_email = parts[2] || null
    }
  } else if (segments >= 4) {
    recovery_email = parts[2] || null
    totp_secret = parts[3] || null
    // 容错：若第 4 段不像 2FA，但某后续段像，挑出来
    if (totp_secret && !looksLikeTotpSecret(totp_secret)) {
      const cand = parts.slice(3).find((p) => looksLikeTotpSecret(p))
      if (cand) totp_secret = cand
    }
  }

  const valid = !!(account && password)

  return {
    line,
    raw: trimmed,
    account,
    password,
    recovery_email,
    totp_secret,
    phone: null,
    backup_codes: null,
    note: null,
    status: null,
    source: null,
    expires_at: null,
    segments,
    valid,
  }
}

function decodeSeparator(value: string): string {
  return value === '\\t' ? '\t' : value
}

function parseCustomLine(
  raw: string,
  line: number,
  format: CustomImportFormat,
): ParsedRow {
  const separator = decodeSeparator(format.separator)
  const parts = raw.trim().split(separator).map((part) => part.trim())
  const values: Record<Exclude<ImportField, 'ignore'>, string | null> = {
    account: null,
    password: null,
    recovery_email: null,
    totp_secret: null,
    phone: null,
    backup_codes: null,
    note: null,
    status: null,
    source: null,
    expires_at: null,
  }

  format.fields.forEach((field, index) => {
    if (field !== 'ignore') values[field] = parts[index] || null
  })

  return {
    line,
    raw: raw.trim(),
    ...values,
    segments: parts.length,
    valid: !!values.account,
  }
}

/**
 * 解析整段文本，跳过空行。返回逐行预览。
 */
export function parseText(
  text: string,
  format?: CustomImportFormat,
): ParsedRow[] {
  const lines = text.split(/\r?\n/)
  const result: ParsedRow[] = []
  let lineNo = 0
  for (const ln of lines) {
    lineNo++
    if (ln.trim() === '') continue
    result.push(format ? parseCustomLine(ln, lineNo, format) : parseLine(ln, lineNo))
  }
  return result
}
