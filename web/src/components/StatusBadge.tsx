import { statusColor } from '../utils'

interface Props {
  status: string | null | undefined
}

/** 状态彩色徽章：按文本派生稳定颜色 */
export default function StatusBadge({ status }: Props) {
  const s = (status ?? '').trim()
  if (!s) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-400">
        未设置
      </span>
    )
  }
  const c = statusColor(s)
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${c.bg} ${c.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {s}
    </span>
  )
}
