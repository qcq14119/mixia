// 与后端 API 对应的类型定义

export type Website = { label: string; url: string; urls?: string[]; urlLabels?: string[]; index?: number }
export type DirectoryOpenReason =
  | 'remote'
  | 'cross_platform'
  | 'headless'
  | 'not_found'
  | 'not_directory'
  | 'unavailable'
export interface DirectoryOpenResult {
  opened: boolean
  path: string
  reason?: DirectoryOpenReason
}
export type Service = Website & {
  urls: string[]
  index: number
  account: string
  has_password: boolean
  note: string
  kind: string
  location: string
}
export type ServiceInput = Omit<Service, 'index' | 'has_password' | 'urls'> & {
  urls?: string[]
  password?: string
}
export type ProjectField = { name: string; type: 'text' | 'url' | 'secret'; value?: string; index?: number }

export type ProjectGroup = { id: number; name: string; icon: string }
export interface Project {
  group_id: number | null
  fields?: ProjectField[]
  directory?: string | null
  avatar?: string | null
  icon_slot: number
  description?: string | null
  id: number
  name: string
  revision: string
  expires_at: number | null
  links: Service[]
}
export interface Platform {
  group_id: number | null
  description?: string | null
  avatar?: string | null
  url: string | null
  id: number
  name: string
  color: string | null
  sort_order: number
  created_at: number
  account_count: number
}

export interface Account {
  project_ids: number[]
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

// 新增 / 编辑表单的可写字段
export interface AccountInput {
  project_ids?: number[]
  previous_project_ids?: number[]
  project_id?: number | null
  purpose?: string | null
  favorite?: boolean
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

export interface TotpResult {
  code: string
  period: number
  remaining: number
}

export interface StatusResponse {
  initialized: boolean
  unlocked: boolean
  remaining: number
}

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

// 导入预览的单行
export interface ParsedRow {
  line: number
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
  segments: number
  valid: boolean
}

export interface ImportPreviewResponse {
  rows: ParsedRow[]
  total: number
  validCount: number
  invalidCount: number
}

export type ExportFormat = 'txt' | 'json' | 'csv'
export type ExportScope = 'selected' | 'platform' | 'all'
