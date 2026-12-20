import { useEffect, useState } from 'react'
import { Globe2, Trash2 } from 'lucide-react'
import { api } from '../api'
import type { Platform } from '../types'
import { platformColor } from '../utils'
import { useToast } from '../Toast'

interface Props {
  platforms: Platform[]
  onClose: () => void
  onNewPlatform: () => void
  onEditSite?: (p: Platform) => void
  onChanged: () => void
}

/** 平台管理面板：新增 / 改名 / 改色 / 调序 / 删除（迁移或连带删除） */
export default function PlatformManager({
  platforms,
  onClose,
  onChanged,
  onEditSite,
  onNewPlatform,
}: Props) {
  const toast = useToast()
  const [list, setList] = useState<Platform[]>(platforms)
  const [busy, setBusy] = useState(false)
  // 删除确认状态
  const [deleting, setDeleting] = useState<Platform | null>(null)
  const [delMode, setDelMode] = useState<'migrate' | 'cascade'>('migrate')
  const [migrateTo, setMigrateTo] = useState<number | null>(null)

  useEffect(() => {
    setList(platforms)
  }, [platforms])

  async function refresh() {
    const r = await api.listPlatforms()
    setList(r.platforms)
    onChanged()
  }

  async function rename(p: Platform, name: string) {
    const trimmed = name.trim()
    if (!trimmed || trimmed === p.name) return
    try {
      await api.updatePlatform(p.id, { name: trimmed })
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '改名失败')
    }
  }

  async function changeColor(p: Platform, color: string) {
    try {
      await api.updatePlatform(p.id, { color })
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '改色失败')
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const target = index + dir
    if (target < 0 || target >= list.length) return
    const next = [...list]
    const tmp = next[index]
    next[index] = next[target]
    next[target] = tmp
    setList(next)
    try {
      await api.reorderPlatforms(next.map((p) => p.id))
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '调序失败')
      await refresh()
    }
  }

  function startDelete(p: Platform) {
    setDeleting(p)
    setDelMode(p.account_count > 0 ? 'migrate' : 'cascade')
    const other = list.find((x) => x.id !== p.id)
    setMigrateTo(other ? other.id : null)
  }

  async function confirmDelete() {
    if (!deleting) return
    setBusy(true)
    try {
      if (deleting.account_count === 0) {
        await api.deletePlatform(deleting.id)
      } else if (delMode === 'migrate') {
        if (!migrateTo) {
          toast.error('请选择迁移目标平台')
          setBusy(false)
          return
        }
        await api.deletePlatform(deleting.id, 'migrate', migrateTo)
      } else {
        await api.deletePlatform(deleting.id, 'cascade')
      }
      toast.success('平台已删除')
      setDeleting(null)
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">管理平台</h2>
          <button
            className="ml-auto mr-3 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white"
            onClick={onNewPlatform}
          >
            新建平台
          </button>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        {/* 平台列表 */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {list.length === 0 && (
            <div className="py-8 text-center text-sm text-slate-400">还没有平台，先在上方添加一个</div>
          )}
          {list.map((p, i) => (
            <div
              key={p.id}
              className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
            >
              {/* 调序 */}
              <div className="flex flex-col">
                <button
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  className="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-30"
                  title="上移"
                >
                  ▲
                </button>
                <button
                  onClick={() => move(i, 1)}
                  disabled={i === list.length - 1}
                  className="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-30"
                  title="下移"
                >
                  ▼
                </button>
              </div>

              <input
                type="color"
                value={platformColor(p.name, p.color)}
                onChange={(e) => changeColor(p, e.target.value)}
                className="h-7 w-7 shrink-0 cursor-pointer rounded border border-slate-200"
                title="改颜色"
              />

              <input
                key={p.name}
                defaultValue={p.name}
                onBlur={(e) => rename(p, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                }}
                className="min-w-0 flex-1 rounded border border-transparent px-2 py-1 text-sm hover:border-slate-200 focus:border-slate-900 focus:outline-none"
              />

              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                {p.account_count} 个账号
              </span>

              {onEditSite && (
                <button
                  title={'编辑' + p.name + '网址'}
                  className="shrink-0 p-1 text-blue-600"
                  onClick={() => onEditSite(p)}
                >
                  <Globe2 size={16} />
                </button>
              )}
              <button
                onClick={() => startDelete(p)}
                className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                title="删除平台"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 删除确认弹窗 */}
      {deleting && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">删除平台「{deleting.name}」</h3>
            {deleting.account_count === 0 ? (
              <p className="mt-2 text-sm text-slate-600">该平台下没有账号，确认删除？</p>
            ) : (
              <>
                <p className="mt-2 text-sm text-slate-600">
                  该平台下还有{' '}
                  <span className="font-semibold text-rose-600">{deleting.account_count}</span>{' '}
                  个账号，请选择处理方式：
                </p>
                <div className="mt-3 space-y-2">
                  <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                    <input
                      type="radio"
                      name="delmode"
                      checked={delMode === 'migrate'}
                      onChange={() => setDelMode('migrate')}
                      className="mt-0.5"
                    />
                    <span className="flex-1">
                      <span className="font-medium text-slate-800">迁移到其它平台</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        账号保留，转移到所选平台下
                      </span>
                      {delMode === 'migrate' && (
                        <select
                          value={migrateTo ?? ''}
                          onChange={(e) => setMigrateTo(Number(e.target.value))}
                          className="mt-2 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-slate-900"
                        >
                          {list
                            .filter((x) => x.id !== deleting.id)
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </span>
                  </label>
                  <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                    <input
                      type="radio"
                      name="delmode"
                      checked={delMode === 'cascade'}
                      onChange={() => setDelMode('cascade')}
                      className="mt-0.5"
                    />
                    <span className="flex-1">
                      <span className="font-medium text-rose-600">连同账号一起删除</span>
                      <span className="mt-0.5 block text-xs text-slate-500">不可恢复，请谨慎操作</span>
                    </span>
                  </label>
                </div>
              </>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDeleting(null)}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                onClick={confirmDelete}
                disabled={busy}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
