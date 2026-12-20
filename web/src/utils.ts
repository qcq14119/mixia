// 前端通用工具

/** 复制文本到剪贴板，返回是否成功 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 回退到 execCommand
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    const host=document.querySelector('dialog[open]')||document.body
    host.appendChild(ta)
    ta.focus()
    ta.select()
    try{return document.execCommand('copy')}finally{ta.remove()}
  } catch {
    return false
  }
}

// 状态徽章配色：按文本派生稳定颜色（同状态同色）
const STATUS_PALETTE = [
  { bg: 'bg-emerald-100', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
  { bg: 'bg-rose-100', text: 'text-rose-700', dot: 'bg-rose-500' },
  { bg: 'bg-sky-100', text: 'text-sky-700', dot: 'bg-sky-500' },
  { bg: 'bg-violet-100', text: 'text-violet-700', dot: 'bg-violet-500' },
  { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-500' },
  { bg: 'bg-cyan-100', text: 'text-cyan-700', dot: 'bg-cyan-500' },
  { bg: 'bg-fuchsia-100', text: 'text-fuchsia-700', dot: 'bg-fuchsia-500' },
  { bg: 'bg-lime-100', text: 'text-lime-700', dot: 'bg-lime-500' },
  { bg: 'bg-indigo-100', text: 'text-indigo-700', dot: 'bg-indigo-500' },
]

// 一些常见状态语义色（优先匹配关键词）
const STATUS_KEYWORDS: Array<{ re: RegExp; idx: number }> = [
  { re: /正常|可用|活|good|ok/i, idx: 0 }, // 绿
  { re: /短期|临时|警告|风控|限制/i, idx: 1 }, // 黄
  { re: /已死|封|废|失效|dead|ban/i, idx: 2 }, // 红
  { re: /长期/i, idx: 5 }, // 橙
]

function hashString(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}

export function statusColor(status: string | null | undefined) {
  const s = (status ?? '').trim()
  if (!s) {
    return { bg: 'bg-slate-100', text: 'text-slate-500', dot: 'bg-slate-400' }
  }
  for (const k of STATUS_KEYWORDS) {
    if (k.re.test(s)) return STATUS_PALETTE[k.idx]
  }
  return STATUS_PALETTE[hashString(s) % STATUS_PALETTE.length]
}

// 平台颜色点：留空时按名字派生
const PLATFORM_DOTS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
  '#f97316',
  '#6366f1',
]

export function platformColor(
  name: string,
  color: string | null | undefined,
): string {
  if (color && color.trim()) return color.trim()
  return PLATFORM_DOTS[hashString(name) % PLATFORM_DOTS.length]
}

/** 触发浏览器下载一个 Blob */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 从 Content-Disposition 解析文件名，失败用兜底 */
export function filenameFromResponse(res: Response, fallback: string): string {
  const cd = res.headers.get('Content-Disposition') || ''
  const m = /filename="?([^"]+)"?/.exec(cd)
  return m ? m[1] : fallback
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function startOfLocalDay(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function formatDate(ms: number | null | undefined): string {
  if (!ms) return ''
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function dateInputValue(ms: number | null | undefined): string {
  return formatDate(ms)
}

export function normalizeDateInput(value: string): string | null {
  const raw = value.trim()
  if (!raw) return ''

  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(raw)
  const separated = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw)
  const m = compact ?? separated
  if (!m) return null

  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const date = new Date(y, mo - 1, d)
  if (
    date.getFullYear() !== y ||
    date.getMonth() !== mo - 1 ||
    date.getDate() !== d
  ) {
    return null
  }
  return `${y}-${pad2(mo)}-${pad2(d)}`
}

export function dateValueToMs(value: string): number | null {
  const normalized = normalizeDateInput(value)
  if (!normalized) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const date = new Date(y, mo - 1, d)
  return date.getTime()
}

export type ExpiryState = 'expired' | 'soon' | 'normal'

export function getExpiryState(ms: number | null | undefined): {
  state: ExpiryState
  days: number
} | null {
  if (!ms) return null
  const target = startOfLocalDay(ms)
  if (!Number.isFinite(target)) return null
  const today = startOfLocalDay(Date.now())
  const days = Math.round((target - today) / 86400000)
  if (days < 0) return { state: 'expired', days }
  if (days <= 7) return { state: 'soon', days }
  return { state: 'normal', days }
}

export function formatExpiryCountdown(ms: number | null | undefined): string {
  const expiry = getExpiryState(ms)
  if (!expiry) return ''
  if (expiry.days < 0) return `已过期 ${Math.abs(expiry.days)} 天`
  if (expiry.days === 0) return '今天到期'
  return `剩余 ${expiry.days} 天`
}
