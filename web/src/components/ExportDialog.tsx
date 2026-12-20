import { useState } from 'react'
import { api } from '../api'
import type { ExportFormat } from '../types'
import { useToast } from '../Toast'
import { downloadBlob, filenameFromResponse } from '../utils'

interface Props {
  /** 当前多选的账号 id（可空） */
  selectionLabel?: string
  selectedIds: number[]
  /** 当前平台（用于"当前平台全部"范围）；null = 全部 */
  platformId: number | null
  platformName: string | null
  onClose: () => void
}

type Scope = 'selected' | 'platform' | 'all'

/** 导出对话框：选范围（多选 / 当前平台 / 全部）+ 格式 + 是否加密 */
export default function ExportDialog({
  selectionLabel = '当前所选',
  selectedIds,
  platformId,
  platformName,
  onClose,
}: Props) {
  const toast = useToast()
  const hasSelection = selectedIds.length > 0
  const [scope, setScope] = useState<Scope>(hasSelection ? 'selected' : platformId ? 'platform' : 'all')
  const [format, setFormat] = useState<ExportFormat>('txt')
  const [encrypted, setEncrypted] = useState(false)
  const [exportPassword, setExportPassword] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [busy, setBusy] = useState(false)

  async function resolveIds(): Promise<number[] | undefined> {
    // selected：直接用多选 id
    if (scope === 'selected') return selectedIds
    // all：不传 ids = 全部
    if (scope === 'all') return undefined
    // platform：取当前平台全部账号 id
    if (platformId == null) return undefined
    const r = await api.listAccounts({ platform: platformId })
    return r.accounts.map((a) => a.id)
  }

  async function doExport() {
    if (encrypted) {
      if (exportPassword.length < 4) {
        toast.error('导出密码至少 4 位')
        return
      }
      if (exportPassword !== confirmPwd) {
        toast.error('两次输入的导出密码不一致')
        return
      }
    }
    setBusy(true)
    try {
      const ids = await resolveIds()
      if (ids && ids.length === 0) {
        toast.error('当前范围没有可导出的账号')
        setBusy(false)
        return
      }
      const res = await api.exportAccounts({
        ids,
        format,
        encrypted,
        exportPassword: encrypted ? exportPassword : undefined,
      })
      const blob = await res.blob()
      const fallback = `accounts.${encrypted ? 'enc' : format}`
      downloadBlob(blob, filenameFromResponse(res, fallback))
      toast.success('已开始下载导出文件')
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '导出失败')
    } finally {
      setBusy(false)
    }
  }

  const radioCls = 'flex items-start gap-2 rounded-lg border p-3 text-sm cursor-pointer transition'
  const activeCls = 'border-slate-900 bg-slate-50'
  const idleCls = 'border-slate-200 hover:border-slate-300'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">导出账号</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-4 text-xs text-slate-500">
            仅导出平台账号原有字段。项目服务及其账密、网址、用途、收藏和封面不会导出。
          </p>
          {/* 范围 */}
          <div className="mb-4">
            <div className="mb-2 text-sm font-medium text-slate-700">范围</div>
            <div className="space-y-2">
              <label
                className={`${radioCls} ${scope === 'selected' ? activeCls : idleCls} ${
                  hasSelection ? '' : 'cursor-not-allowed opacity-40'
                }`}
              >
                <input
                  type="radio"
                  name="scope"
                  checked={scope === 'selected'}
                  disabled={!hasSelection}
                  onChange={() => setScope('selected')}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-slate-800">{selectionLabel}</span>
                  <span className="ml-1 text-xs text-slate-500">（{selectedIds.length} 个）</span>
                </span>
              </label>

              <label
                className={`${radioCls} ${scope === 'platform' ? activeCls : idleCls} ${
                  platformId != null ? '' : 'cursor-not-allowed opacity-40'
                }`}
              >
                <input
                  type="radio"
                  name="scope"
                  checked={scope === 'platform'}
                  disabled={platformId == null}
                  onChange={() => setScope('platform')}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium text-slate-800">当前平台全部</span>
                  {platformName && (
                    <span className="ml-1 text-xs text-slate-500">（{platformName}）</span>
                  )}
                </span>
              </label>

              <label className={`${radioCls} ${scope === 'all' ? activeCls : idleCls}`}>
                <input
                  type="radio"
                  name="scope"
                  checked={scope === 'all'}
                  onChange={() => setScope('all')}
                  className="mt-0.5"
                />
                <span className="font-medium text-slate-800">全部账号</span>
              </label>
            </div>
          </div>

          {/* 格式 */}
          <div className="mb-4">
            <div className="mb-2 text-sm font-medium text-slate-700">格式</div>
            <div className="flex gap-2">
              {(
                [
                  { v: 'txt', label: '---- 文本', hint: '便于再导入' },
                  { v: 'json', label: 'JSON', hint: '全字段备份' },
                  { v: 'csv', label: 'CSV', hint: '表格查看' },
                ] as Array<{ v: ExportFormat; label: string; hint: string }>
              ).map((f) => (
                <button
                  key={f.v}
                  onClick={() => setFormat(f.v)}
                  className={
                    'flex-1 rounded-lg border px-3 py-2 text-center text-sm transition ' +
                    (format === f.v
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100')
                  }
                >
                  <div className="font-medium">{f.label}</div>
                  <div
                    className={'text-[10px] ' + (format === f.v ? 'text-white/70' : 'text-slate-400')}
                  >
                    {f.hint}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 是否加密 */}
          <div className="mb-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={encrypted}
                onChange={(e) => setEncrypted(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span className="font-medium text-slate-700">加密导出（用独立导出密码打包为 .enc）</span>
            </label>
          </div>

          {encrypted ? (
            <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3">
              <input
                type="password"
                value={exportPassword}
                onChange={(e) => setExportPassword(e.target.value)}
                placeholder="导出密码（可与主密码不同）"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
              <input
                type="password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="确认导出密码"
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
              <p className="text-xs text-slate-500">
                解开此文件需要这个导出密码，请牢记。本应用也可反向解密。
              </p>
            </div>
          ) : (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
              明文导出文件包含真实密码、2FA 密钥等敏感信息，请妥善保管，用完及时删除。
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
          >
            取消
          </button>
          <button
            onClick={doExport}
            disabled={busy}
            className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? '导出中…' : '导出下载'}
          </button>
        </div>
      </div>
    </div>
  )
}
