import type { Platform } from '../types'
import { platformColor } from '../utils'

interface Props {
  platforms: Platform[]
  /** 当前选中的平台 id；null = 全部 */
  selected: number | null
  totalCount: number
  onSelect: (id: number | null) => void
  onManage: () => void
}

/**
 * 左侧平台分类侧栏：全部 + 各平台（名 + 账号数 + 颜色点）。
 * 底部「管理平台」按钮。
 */
export default function Sidebar({
  platforms,
  selected,
  totalCount,
  onSelect,
  onManage,
}: Props) {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="px-4 py-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-sm text-white">
            🔐
          </span>
          <span className="text-sm font-semibold text-slate-900">账号管理</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        <button
          onClick={() => onSelect(null)}
          className={
            'mb-1 flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition ' +
            (selected === null
              ? 'bg-slate-900 text-white'
              : 'text-slate-700 hover:bg-slate-100')
          }
        >
          <span className="flex items-center gap-2">
            <span className="text-base">📋</span>
            全部账号
          </span>
          <span
            className={
              'rounded-full px-1.5 text-xs ' +
              (selected === null
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-500')
            }
          >
            {totalCount}
          </span>
        </button>

        <div className="my-2 px-3 text-xs font-medium uppercase tracking-wider text-slate-400">
          平台
        </div>

        {platforms.length === 0 && (
          <div className="px-3 py-4 text-center text-xs text-slate-400">
            还没有平台
            <br />
            点下方「管理平台」添加
          </div>
        )}

        {platforms.map((p) => {
          const active = selected === p.id
          return (
            <button
              key={p.id}
              onClick={() => onSelect(p.id)}
              className={
                'mb-0.5 flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition ' +
                (active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100')
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: platformColor(p.name, p.color) }}
                />
                <span className="truncate">{p.name}</span>
              </span>
              <span
                className={
                  'shrink-0 rounded-full px-1.5 text-xs ' +
                  (active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500')
                }
              >
                {p.account_count}
              </span>
            </button>
          )
        })}
      </nav>

      <div className="border-t border-slate-200 p-2">
        <button
          onClick={onManage}
          className="flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 transition hover:bg-slate-100"
        >
          <span>⚙️</span>
          管理平台
        </button>
      </div>
    </aside>
  )
}
