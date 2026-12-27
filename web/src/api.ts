import type {
  Account,
  AccountInput,
  CustomImportFormat,
  DirectoryOpenResult,
  ExportFormat,
  ImportPreviewResponse,
  Platform,
  Project,
  ProjectGroup,
  Website,
  ServiceInput,
  StatusResponse,
  TotpResult,
} from './types'

// Desktop keeps unlock state in memory only. Browser tabs retain it across reloads.
export const desktop = '__mixiaDesktop' in window
const TOKEN_KEY = 'am_token'

let token: string | null = desktop ? null : sessionStorage.getItem(TOKEN_KEY)

export function getToken(): string | null {
  return token
}

export function setToken(t: string | null) {
  token = t
  if (desktop) return
  if (t) sessionStorage.setItem(TOKEN_KEY, t)
  else sessionStorage.removeItem(TOKEN_KEY)
}

// 当会话失效（401）时触发，App 监听后切回解锁页
type LockedHandler = () => void
let onLocked: LockedHandler | null = null
export function setOnLocked(fn: LockedHandler) {
  onLocked = fn
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

interface RequestOptions {
  method?: string
  body?: unknown
  // 返回原始 Response（用于下载文件）
  raw?: boolean
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`/api${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })

  if (res.status === 401) {
    let code: string | undefined
    let message = '会话已过期，请重新解锁'
    try {
      const data = await res.json()
      code = data.code
      if (data.error) message = data.error
    } catch {
      // ignore
    }
    if (token) {
      setToken(null)
      onLocked?.()
    }
    throw new ApiError(message, 401, code)
  }

  if (opts.raw) {
    if (!res.ok) {
      throw await toError(res)
    }
    // 调用方自行处理 blob
    return res as unknown as T
  }

  if (!res.ok) {
    throw await toError(res)
  }

  // 某些接口可能无 body
  const text = await res.text()
  const result=text ? JSON.parse(text) : {}
  if (result?.trashIds?.length && !result.migrated)
    window.dispatchEvent(new CustomEvent('mixia-recycle',{detail:result.trashIds}))
  return result as T
}

async function toError(res: Response): Promise<ApiError> {
  let message = `请求失败（${res.status}）`
  try {
    const data = await res.json()
    if (data.error) message = data.error
  } catch {
    // ignore
  }
  return new ApiError(message, res.status)
}

// ---- 认证 ----
export const api = {
  status: () => request<StatusResponse>('/status'),
  setup: (password: string) =>
    request<{ token: string }>('/setup', { method: 'POST', body: { password } }),
  unlock: (password: string) =>
    request<{ token: string }>('/unlock', { method: 'POST', body: { password } }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
  lock: () => request<{ ok: boolean }>('/lock', { method: 'POST' }),

  listProjects: () => request<{ projects: Project[]; groups: ProjectGroup[] }>('/projects'),
  saveProject: (
    id: number | null,
    data: { name: string; group_id?: number | null; fields?: Project['fields']; directory?: string | null; avatar?: string | null; description?: string; links: Website[]; expires_at: number | null; revision?: string },
  ) =>
    request<{ id: number }>(id ? '/projects/' + id : '/projects', {
      method: id ? 'PUT' : 'POST',
      body: data,
    }),
  deleteProject: (project: Project) =>
    request<{ ok: boolean }>('/projects/' + project.id + '?revision=' + project.revision, {
      method: 'DELETE',
    }),
  servicePassword: (project: Project, index: number) =>
    request<{ password: string }>(
      '/projects/' + project.id + '/services/' + index + '/password?revision=' + project.revision,
    ),
  projectSecret: (p: Project, index: number) =>
    request<{value: string}>(`/projects/${p.id}/fields/${index}?revision=${p.revision}`),
  openProjectDirectory: (project: Project) =>
    request<DirectoryOpenResult>('/projects/' + project.id + '/directory/open', {
      method: 'POST',
      body: { revision: project.revision },
    }),
  openServiceDirectory: (project: Project, index: number, addrIndex = 0) =>
    request<DirectoryOpenResult>('/projects/' + project.id + '/services/' + index + '/open', {
      method: 'POST',
      body: { revision: project.revision, addrIndex },
    }),
  saveService: (project: Project, index: number | null, service: ServiceInput) =>
    request<{ ok: boolean }>('/projects/' + project.id + '/services', {
      method: 'PATCH',
      body: { index, revision: project.revision, service },
    }),
  deleteService: (project: Project, index: number) =>
    request<{ ok: boolean }>('/projects/' + project.id + '/services', {
      method: 'PATCH',
      body: { index, revision: project.revision, remove: true },
    }),
  favorite: (id: number, favorite: boolean) =>
    request<{ ok: boolean }>('/accounts/' + id + '/favorite', { method: 'PATCH', body: { favorite } }),
  // ---- 平台 ----
  listPlatforms: () => request<{ platforms: Platform[]; groups: ProjectGroup[] }>('/platforms'),
  createPlatform: (name: string, avatar: string, url?: string | null, description?: string, group_id?: number | null) =>
    request<{ platform: Platform }>('/platforms', {
      method: 'POST',
      body: { name, avatar, url, description, group_id },
    }),
  updatePlatform: (
    id: number,
    patch: { group_id?: number | null; previous_group_id?: number | null; description?: string; url?: string | null; name?: string; avatar?: string; sort_order?: number },
  ) => request<{ ok: boolean }>(`/platforms/${id}`, { method: 'PUT', body: patch }),
  reorderPlatforms: (order: number[]) =>
    request<{ ok: boolean }>('/platforms/reorder', {
      method: 'POST',
      body: { order },
    }),
  deletePlatform: (id: number, mode?: 'migrate' | 'cascade', to?: number) => {
    const params = new URLSearchParams()
    if (mode) params.set('mode', mode)
    if (to) params.set('to', String(to))
    const qs = params.toString()
    return request<{
      ok?: boolean
      error?: string
      accountCount?: number
      migrated?: number
      deletedAccounts?: number
    }>(`/platforms/${id}${qs ? `?${qs}` : ''}`, { method: 'DELETE' })
  },

  // ---- 账号 ----
  listAccounts: (params: { q?: string; status?: string; platform?: number }) => {
    const qs = new URLSearchParams()
    if (params.q) qs.set('q', params.q)
    if (params.status) qs.set('status', params.status)
    if (params.platform) qs.set('platform', String(params.platform))
    const s = qs.toString()
    return request<{ accounts: Account[] }>(`/accounts${s ? `?${s}` : ''}`)
  },
  getStatuses: () => request<{ statuses: string[] }>('/accounts/statuses'),
  createStatus: (name: string) =>
    request<{ status: string }>('/accounts/statuses', {
      method: 'POST',
      body: { name },
    }),
  getSources: () => request<{ sources: string[] }>('/accounts/sources'),
  createSource: (name: string) =>
    request<{ source: string }>('/accounts/sources', {
      method: 'POST',
      body: { name },
    }),
  getAccount: (id: number) => request<{ account: Account }>(`/accounts/${id}`),
  createAccount: (input: AccountInput) =>
    request<{ id: number }>('/accounts', { method: 'POST', body: input }),
  updateAccount: (id: number, input: AccountInput) =>
    request<{ ok: boolean }>(`/accounts/${id}`, { method: 'PUT', body: input }),
  deleteAccount: (id: number) => request<{ ok: boolean }>(`/accounts/${id}`, { method: 'DELETE' }),
  assignProject: (
    ids: number[],
    project_id: number | null,
    action: 'add' | 'remove' | 'replace' = 'add',
  ) =>
    request<{ ok: boolean }>('/accounts/bulk-project', {
      method: 'POST',
      body: { ids, project_id, action },
    }),
  bulkDelete: (ids: number[]) =>
    request<{ ok: boolean; deleted: number }>('/accounts/bulk-delete', {
      method: 'POST',
      body: { ids },
    }),
  getTotp: (id: number) => request<TotpResult>(`/accounts/${id}/totp`),
  previewTotp: (secret: string) =>
    request<TotpResult>('/accounts/totp-preview', {
      method: 'POST',
      body: { secret },
    }),

  // ---- 导入 ----
  importPreview: (text: string, format?: CustomImportFormat) =>
    request<ImportPreviewResponse>('/import/preview', {
      method: 'POST',
      body: { text, format },
    }),
  importCommit: (payload: {
    project_id?: number | null
    platform_id: number
    rows: Array<{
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
    }>
    defaultStatus?: string | null
    defaultSource?: string | null
  }) =>
    request<{ ok: boolean; inserted: number; skipped: number }>('/import/commit', {
      method: 'POST',
      body: payload,
    }),

  // ---- 导出（返回 Response 以便下载）----
  exportAccounts: (payload: {
    ids?: number[]
    format: ExportFormat
    encrypted: boolean
    exportPassword?: string
  }) => request<Response>('/export', { method: 'POST', body: payload, raw: true }),
}
