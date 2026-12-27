import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import type { Account, Platform } from '../types'
import { useToast } from '../Toast'
import { platformColor } from '../utils'
import AccountRow from './AccountRow'
import AccountDetail from './AccountDetail'

const COLLAPSE_KEY = 'account-manager:group-collapsed'

interface Props {
  platforms: Platform[]
  /** 当前选中平台 id；null = 全部 */
  selectedPlatform: number | null
  /** 数据变动后通知父组件刷新平台计数 */
  onDataChanged: () => void
  /** 注册一个刷新函数给父组件调用 */
  registerReload: (fn: () => void) => void
  onAdd: () => void
  onEdit: (account: Account) => void
  onImport: () => void
  onExport: (scope: { ids: number[]; platform: number | null }) => void
  onLock: () => void
}

export default function AccountList({
  platforms,
  selectedPlatform,
  onDataChanged,
  registerReload,
  onAdd,
  onEdit,
  onImport,
  onExport,
  onLock,
}: Props) {
  const toast = useToast()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [statuses, setStatuses] = useState<string[]>([])
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [detailAccount, setDetailAccount] = useState<Account | null>(null)
  // 折叠的平台 id 集合（默认空 = 全部展开），持久化到 localStorage
  const [collapsed, setCollapsed] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSE_KEY)
      return new Set<number>(raw ? JSON.parse(raw) : [])
    } catch {
      return new Set<number>()
    }
  })

  const platformName = useMemo(
    () => platforms.find((p) => p.id === selectedPlatform)?.name ?? null,
    [platforms, selectedPlatform],
  )

  async function load() {
    setLoading(true)
    try {
      const r = await api.listAccounts({
        q: q.trim() || undefined,
        status: statusFilter || undefined,
        platform: selectedPlatform ?? undefined,
      })
      setAccounts(r.accounts)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }

  async function loadStatuses() {
    try {
      const r = await api.getStatuses()
      setStatuses(r.statuses)
    } catch {
      // ignore
    }
  }

  // 每次渲染都更新为最新闭包（捕获最新的 q / statusFilter / selectedPlatform），
  // 避免注册给父组件的刷新函数永久捕获首次渲染时的 load（导致导入后跳回全部账号）
  const reloadFnRef = useRef<() => void>(() => {})
  reloadFnRef.current = () => {
    load()
    loadStatuses()
  }

  // 注册刷新函数给父组件
  useEffect(() => {
    registerReload(() => reloadFnRef.current())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 平台 / 筛选变化时重新加载（搜索做防抖）
  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, statusFilter, selectedPlatform])

  useEffect(() => {
    loadStatuses()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 切换平台时清空多选
  useEffect(() => {
    setSelectedIds(new Set())
  }, [selectedPlatform])

  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    if (selectedIds.size === accounts.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(accounts.map((a) => a.id)))
    }
  }

  async function onDeleteOne(acc: Account) {
    if (!confirm(`确认删除账号「${acc.account ?? acc.id}」？此操作不可恢复。`)) return
    try {
      await api.deleteAccount(acc.id)
      toast.success('已删除')
      await load()
      onDataChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败')
    }
  }

  async function bulkDelete() {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    if (!confirm(`确认删除选中的 ${ids.length} 个账号？此操作不可恢复。`)) return
    try {
      const r = await api.bulkDelete(ids)
      toast.success(`已删除 ${r.deleted} 个账号`)
      setSelectedIds(new Set())
      await load()
      onDataChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '批量删除失败')
    }
  }

  function toggleCollapse(id: number) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try {
        localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next]))
      } catch {
        // ignore
      }
      return next
    })
  }

  // 「全部账号」页面按平台分组（按 platforms 既有 sort_order 顺序，仅保留有账号的组）
  const grouped = useMemo(() => {
    const map = new Map<number, Account[]>()
    for (const a of accounts) {
      if (!map.has(a.platform_id)) map.set(a.platform_id, [])
      map.get(a.platform_id)!.push(a)
    }
    const ordered = platforms
      .filter((p) => map.has(p.id))
      .map((p) => ({ platform: p, items: map.get(p.id)! }))
    // 兜底：accounts 里存在但不在 platforms 列表的（理论上不会）
    const known = new Set(platforms.map((p) => p.id))
    for (const a of accounts) {
      if (
        !known.has(a.platform_id) &&
        !ordered.find((g) => g.platform.id === a.platform_id)
      ) {
        const fallback: Platform = {
          group_id: null,
          id: a.platform_id,
          name: a.platform_name ?? '未分类',
          url: null,
          color: null,
          sort_order: 0,
          created_at: 0,
          account_count: map.get(a.platform_id)!.length,
        }
        ordered.push({ platform: fallback, items: map.get(a.platform_id)! })
      }
    }
    return ordered
  }, [accounts, platforms])

  const isFiltering = !!(q.trim() || statusFilter)

  function isOpen(platformId: number): boolean {
    if (isFiltering) return true // 搜索/筛选时忽略折叠，命中的组全部展开
    return !collapsed.has(platformId)
  }

  const canImport = selectedPlatform !== null

  return (
    <div className="flex h-full flex-col">
      {/* 工具条 */}
      <div className="border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900">
              {platformName ?? '全部账号'}
            </h1>
            <p className="text-xs text-slate-400">{accounts.length} 个账号</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={onAdd}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              + 新增
            </button>
            <button
              onClick={onImport}
              disabled={!canImport}
              title={canImport ? '导入到当前平台' : '请先在左侧选择一个平台'}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              导入
            </button>
            <button
              onClick={() =>
                onExport({ ids: [...selectedIds], platform: selectedPlatform })
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              导出
            </button>
            <button
              onClick={() => {
                setSelectMode((v) => !v)
                setSelectedIds(new Set())
              }}
              className={
                'rounded-lg border px-3 py-1.5 text-sm ' +
                (selectMode
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100')
              }
            >
              多选
            </button>
            <button
              onClick={onLock}
              title="锁定"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              🔒
            </button>
          </div>
        </div>

        {/* 搜索 + 筛选 */}
        <div className="mt-3 flex items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索账号 / 备注 / 辅助邮箱 / 手机号"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-900"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-slate-900"
          >
            <option value="">全部状态</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* 多选操作条 */}
        {selectMode && (
          <div className="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <button
              onClick={toggleSelectAll}
              className="text-slate-600 hover:text-slate-900"
            >
              {selectedIds.size === accounts.length && accounts.length > 0
                ? '取消全选'
                : '全选'}
            </button>
            <span className="text-slate-400">已选 {selectedIds.size} 个</span>
            <div className="ml-auto flex items-center gap-2">
              <button
                onClick={() =>
                  onExport({ ids: [...selectedIds], platform: selectedPlatform })
                }
                disabled={selectedIds.size === 0}
                className="rounded-lg border border-slate-300 px-3 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
              >
                导出所选
              </button>
              <button
                onClick={bulkDelete}
                disabled={selectedIds.size === 0}
                className="rounded-lg border border-rose-300 px-3 py-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
              >
                批量删除
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 列表 */}
      <div className="flex-1 overflow-y-auto bg-slate-50 px-5 py-4">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">加载中…</div>
        ) : accounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-3 text-4xl">📭</div>
            <p className="text-sm text-slate-500">
              {q || statusFilter
                ? '没有匹配的账号'
                : canImport
                  ? '该平台还没有账号，点「新增」或「导入」添加'
                  : '还没有账号，点「新增」添加'}
            </p>
          </div>
        ) : selectedPlatform === null ? (
          // 全部账号：按平台分组（瀑布流式可折叠）
          <div className="flex flex-col gap-3">
            {grouped.map(({ platform, items }) => {
              const open = isOpen(platform.id)
              return (
                <div key={platform.id} className="rounded-xl">
                  <button
                    onClick={() => toggleCollapse(platform.id)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-slate-100"
                  >
                    <span
                      className={
                        'text-slate-400 transition-transform ' +
                        (open ? 'rotate-90' : '')
                      }
                    >
                      ▸
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        background: platformColor(platform.name, platform.color),
                      }}
                    />
                    <span className="text-sm font-medium text-slate-700">
                      {platform.name}
                    </span>
                    <span className="text-xs text-slate-400">{items.length}</span>
                  </button>
                  {open && (
                    <div className="mt-2 flex flex-col gap-2 pl-1">
                      {items.map((a) => (
                        <AccountRow
                          key={a.id}
                          account={a}
                          selectMode={selectMode}
                          selected={selectedIds.has(a.id)}
                          onToggleSelect={toggleSelect}
                          onOpen={(acc) => setDetailAccount(acc)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          // 单平台：平铺列表
          <div className="flex flex-col gap-2">
            {accounts.map((a) => (
              <AccountRow
                key={a.id}
                account={a}
                selectMode={selectMode}
                selected={selectedIds.has(a.id)}
                onToggleSelect={toggleSelect}
                onOpen={(acc) => setDetailAccount(acc)}
              />
            ))}
          </div>
        )}
      </div>

      {/* 账号详情 Modal */}
      {detailAccount && (
        <AccountDetail
          account={detailAccount}
          onClose={() => setDetailAccount(null)}
          onEdit={(a) => {
            setDetailAccount(null)
            onEdit(a)
          }}
          onDelete={async (a) => {
            await onDeleteOne(a)
            setDetailAccount(null)
          }}
        />
      )}
    </div>
  )
}
