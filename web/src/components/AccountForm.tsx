import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { Account, AccountInput, Platform, Project } from '../types'
import { useToast } from '../Toast'
import { dateInputValue, dateValueToMs, normalizeDateInput } from '../utils'
import SourcePicker from './SourcePicker'
import StatusPicker from './StatusPicker'

interface Props {
  /** 编辑时传入账号；新增为 null */
  account: Account | null
  projects: Project[]
  defaultProjectId: number | null
  platforms: Platform[]
  onNewPlatform: (created: (id: number) => void) => void
  /** 默认平台（新增时带入当前选中平台） */
  defaultPlatformId: number | null
  /** 已有状态值，供自动补全 */
  statuses: string[]
  /** 可复用来源选项 */
  sources: string[]
  onSourcesChanged?: () => void
  onStatusesChanged?: () => void
  onClose: () => void
  /** 保存成功后回调（可能新建了平台，需父组件刷新） */
  onSaved: () => void
}

type FormState = {
  platform_id: number | ''
  account: string
  password: string
  recovery_email: string
  totp_secret: string
  phone: string
  backup_codes: string
  note: string
  status: string
  source: string
  expires_at: string
}

function toForm(acc: Account | null, defaultPlatformId: number | null): FormState {
  return {
    platform_id: acc?.platform_id ?? defaultPlatformId ?? '',
    account: acc?.account ?? '',
    password: acc?.password ?? '',
    recovery_email: acc?.recovery_email ?? '',
    totp_secret: acc?.totp_secret ?? '',
    phone: acc?.phone ?? '',
    backup_codes: acc?.backup_codes ?? '',
    note: acc?.note ?? '',
    status: acc?.status ?? '',
    source: acc?.source ?? '',
    expires_at: dateInputValue(acc?.expires_at),
  }
}

/** 新增 / 编辑账号抽屉：全字段 + 平台选择（可现场新建）+ 状态自动补全 */
export default function AccountForm({
  account,
  platforms,
  onNewPlatform,
  projects,
  defaultProjectId,
  defaultPlatformId,
  statuses,
  sources,
  onSourcesChanged,
  onStatusesChanged,
  onClose,
  onSaved,
}: Props) {
  const toast = useToast()
  const initialProjects = account ? account.project_ids : defaultProjectId ? [defaultProjectId] : []
  const [selected, selectProjects] = useState(initialProjects)
  const [projectSearch, searchProjects] = useState('')
  const changedProjects = selected.join() !== initialProjects.join()
  const [purpose, setPurpose] = useState(account?.purpose ?? '')
  const [showBackup, setShowBackup] = useState(false)
  const [reveal, setReveal] = useState(false)
  const isEdit = !!account
  const [form, setForm] = useState<FormState>(() => toForm(account, defaultPlatformId))
  const [busy, setBusy] = useState(false)

  const [expiryError, setExpiryError] = useState<string | null>(null)
  // TOTP 试算预览
  const [totpPreview, setTotpPreview] = useState<string | null>(null)
  const firstInputRef = useRef<HTMLSelectElement>(null)
  const expiryPickerRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setForm(toForm(account, defaultPlatformId))
    setExpiryError(null)
  }, [account, defaultPlatformId])

  // 2FA 密钥试算
  useEffect(() => {
    const secret = form.totp_secret.trim()
    if (!secret) {
      setTotpPreview(null)
      return
    }
    let alive = true
    const t = setTimeout(async () => {
      try {
        const r = await api.previewTotp(secret)
        if (alive) setTotpPreview(r.code)
      } catch {
        if (alive) setTotpPreview(null)
      }
    }, 400)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [form.totp_secret])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function normalizeExpiryInput(): boolean {
    const raw = form.expires_at.trim()
    if (!raw) {
      set('expires_at', '')
      setExpiryError(null)
      return true
    }

    const normalized = normalizeDateInput(raw)
    if (normalized === null) {
      setExpiryError('请输入有效日期，如 2026-06-07')
      return false
    }

    set('expires_at', normalized)
    setExpiryError(null)
    return true
  }

  function openExpiryPicker() {
    const picker = expiryPickerRef.current
    if (!picker) return
    const pickerWithShowPicker = picker as HTMLInputElement & {
      showPicker?: () => void
    }
    if (pickerWithShowPicker.showPicker) {
      pickerWithShowPicker.showPicker()
    } else {
      picker.focus()
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.platform_id) {
      toast.error('请选择所属平台')
      return
    }
    if (!form.account.trim()) {
      toast.error('请填写账号')
      return
    }
    const expiresAtText = form.expires_at.trim()
    const normalizedExpiresAt = normalizeDateInput(expiresAtText)
    if (expiresAtText && normalizedExpiresAt === null) {
      setExpiryError('请输入有效日期，如 2026-06-07')
      toast.error('到期时间格式应为 YYYY-MM-DD')
      return
    }
    if (normalizedExpiresAt !== null && normalizedExpiresAt !== form.expires_at) {
      set('expires_at', normalizedExpiresAt)
    }
    setExpiryError(null)
    const expiresAt = dateValueToMs(normalizedExpiresAt ?? '')
    setBusy(true)
    const input: AccountInput = {
      platform_id: Number(form.platform_id),
      project_ids: isEdit && !changedProjects ? undefined : selected,
      previous_project_ids: changedProjects ? account?.project_ids : undefined,
      purpose: purpose.trim() || null,
      account: form.account.trim(),
      password: form.password,
      recovery_email: form.recovery_email.trim() || null,
      totp_secret: form.totp_secret.trim() || null,
      phone: form.phone.trim() || null,
      backup_codes: form.backup_codes.trim() || null,
      note: form.note.trim() || null,
      status: form.status.trim() || null,
      source: form.source.trim() || null,
      expires_at: expiresAt,
    }
    try {
      if (isEdit && account) {
        await api.updateAccount(account.id, input)
        toast.success('已保存')
      } else {
        await api.createAccount(input)
        toast.success('已新增')
      }
      onSaved()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    if (busy) return
    const dirty =
      JSON.stringify(form) !== JSON.stringify(toForm(account, defaultPlatformId)) ||
      changedProjects ||
      purpose !== (account?.purpose ?? '')
    if (!dirty || window.confirm('放弃尚未保存的修改？')) onClose()
  }
  const inputCls =
    'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900'
  const labelCls = 'mb-1 block text-sm font-medium text-slate-700'
  const expiryPickerValue = normalizeDateInput(form.expires_at) ?? ''

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25">
      <div
        className="accountSheet flex h-full w-full max-w-lg flex-col overflow-hidden bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{isEdit ? '编辑账号' : '新增账号'}</h2>
          <button
            onClick={cancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4">
          {/* 所属平台 */}
          <label className={labelCls}>
            所属平台 <span className="text-rose-500">*</span>
          </label>

          <div className="mb-3 flex gap-2">
            <select
              ref={firstInputRef}
              value={form.platform_id}
              onChange={(e) => set('platform_id', e.target.value ? Number(e.target.value) : '')}
              className={inputCls}
            >
              <option value="">选择平台…</option>
              {platforms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onNewPlatform((id) => set('platform_id', id))}
              className="shrink-0 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-100"
              title="新建平台"
            >
              + 新建
            </button>
          </div>
          <div className="mb-3 grid grid-cols-2 gap-3">
            <details className="min-w-0">
              <summary className={labelCls + ' cursor-pointer'}>
                关联项目
                <span className={inputCls + ' mt-1 flex items-center justify-between gap-1 font-normal'}>
                  <span className="truncate">
                    {selected.length > 1
                      ? '已关联 ' + selected.length + ' 个项目'
                      : projects.find((p) => p.id === selected[0])?.name || '选择项目（可多选）'}
                  </span>
                  <span aria-hidden="true">⌄</span>
                </span>
              </summary>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-1 text-sm">
                {projects.length > 6 && (
                  <input
                    className={inputCls}
                    type="search"
                    value={projectSearch}
                    onChange={(e) => searchProjects(e.target.value)}
                    placeholder="搜索项目"
                    aria-label="搜索项目"
                  />
                )}
                {projects
                  .filter((p) => p.name.toLowerCase().includes(projectSearch.trim().toLowerCase()))
                  .map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-2 break-all p-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(p.id)}
                        onChange={(e) =>
                          selectProjects(
                            e.target.checked
                              ? [...selected, p.id].sort((a, b) => a - b)
                              : selected.filter((id) => id !== p.id),
                          )
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                {!projects.some((p) =>
                  p.name.toLowerCase().includes(projectSearch.trim().toLowerCase()),
                ) && <p className="p-2">暂无匹配项目</p>}
              </div>
            </details>
            <label className={labelCls}>
              用途
              <input
                className={inputCls + ' mt-1'}
                value={purpose}
                placeholder="如 生产环境"
                maxLength={100}
                onChange={(e) => setPurpose(e.target.value)}
              />
            </label>
          </div>
          {/* 账号 */}
          <label className={labelCls}>
            账号 <span className="text-rose-500">*</span>
          </label>
          <input
            value={form.account}
            onChange={(e) => set('account', e.target.value)}
            placeholder="邮箱 / 用户名"
            className={`mb-3 ${inputCls}`}
          />

          {/* 密码 */}
          <div className="flex justify-between">
            <label className={labelCls}>密码</label>
            <button type="button" className="text-xs text-blue-600" onClick={() => setReveal((v) => !v)}>
              {reveal ? '隐藏' : '显示'}密码及密钥
            </button>
          </div>
          <input
            type={reveal ? 'text' : 'password'}
            value={form.password}
            onChange={(e) => set('password', e.target.value)}
            placeholder="密码"
            autoComplete="new-password"
            className={`mb-3 ${inputCls} font-mono`}
          />

          {/* 辅助邮箱 */}
          <label className={labelCls}>辅助邮箱</label>
          <input
            value={form.recovery_email}
            onChange={(e) => set('recovery_email', e.target.value)}
            placeholder="可空"
            className={`mb-3 ${inputCls}`}
          />

          {/* 2FA 密钥 */}
          <label className={labelCls}>2FA 密钥（base32）</label>
          <input
            type={reveal ? 'text' : 'password'}
            autoComplete="off"
            value={form.totp_secret}
            onChange={(e) => set('totp_secret', e.target.value)}
            placeholder="可空，如 i5vgmzma5hujxn2k…"
            className={`${inputCls} font-mono`}
          />
          {reveal && totpPreview && (
            <p className="mb-3 mt-1 text-xs text-emerald-600">
              当前动态码：
              <span className="font-mono font-semibold tracking-widest">{totpPreview}</span>
            </p>
          )}
          {(!reveal || !totpPreview) && <div className="mb-3" />}

          {/* 手机号 */}
          <label className={labelCls}>手机号</label>
          <input
            value={form.phone}
            onChange={(e) => set('phone', e.target.value)}
            placeholder="可空"
            className={`mb-3 ${inputCls}`}
          />

          {/* 备用验证码 */}
          <div className="flex justify-between">
            <label className={labelCls} htmlFor="backupCodes">
              备用验证码
            </label>
            {showBackup && (
              <button
                type="button"
                onClick={() => setShowBackup(false)}
                className="text-xs text-blue-600"
              >
                隐藏
              </button>
            )}
          </div>
          {!showBackup ? (
            <button
              type="button"
              onClick={() => setShowBackup(true)}
              className={inputCls + ' mb-3 text-left text-slate-500'}
            >
              {form.backup_codes ? '••••••••　点击查看或编辑' : '添加备用验证码（可选）'}
            </button>
          ) : (
            <textarea
              id="backupCodes"
              autoFocus
              value={form.backup_codes}
              onChange={(e) => set('backup_codes', e.target.value)}
              placeholder="可空，多行文本"
              rows={4}
              className={`mb-3 ${inputCls} min-h-[5rem] resize-y font-mono leading-relaxed`}
            />
          )}

          {/* 状态 + 来源 */}
          <div className="mb-3 space-y-3">
            <div>
              <label className={labelCls}>状态</label>
              <StatusPicker
                value={form.status}
                statuses={statuses}
                onChange={(value) => set('status', value)}
                onCreated={onStatusesChanged}
              />
            </div>
            <div>
              <label className={labelCls}>来源</label>
              <SourcePicker
                value={form.source}
                sources={sources}
                onChange={(value) => set('source', value)}
                onCreated={onSourcesChanged}
              />
            </div>
          </div>

          {/* 到期时间 */}
          <label className={labelCls}>到期时间</label>
          <div className="mb-1 flex gap-2">
            <input
              type="text"
              value={form.expires_at}
              onChange={(e) => {
                set('expires_at', e.target.value)
                setExpiryError(null)
              }}
              onBlur={normalizeExpiryInput}
              placeholder="YYYY-MM-DD"
              inputMode="numeric"
              aria-invalid={!!expiryError}
              className={`min-w-0 flex-1 ${inputCls} h-10 py-0 ${
                expiryError ? 'border-rose-400 focus:border-rose-500' : ''
              }`}
            />
            <input
              ref={expiryPickerRef}
              type="date"
              value={expiryPickerValue}
              onChange={(e) => {
                set('expires_at', e.target.value)
                setExpiryError(null)
              }}
              onClick={openExpiryPicker}
              className="relative h-10 w-20 shrink-0 cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white px-0 py-0 text-transparent outline-none focus:border-slate-900 [color-scheme:light] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:left-1/2 [&::-webkit-calendar-picker-indicator]:top-1/2 [&::-webkit-calendar-picker-indicator]:h-5 [&::-webkit-calendar-picker-indicator]:w-5 [&::-webkit-calendar-picker-indicator]:-translate-x-1/2 [&::-webkit-calendar-picker-indicator]:-translate-y-1/2 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-datetime-edit]:opacity-0"
              aria-label="选择到期时间"
              title="点击选择日期"
            />
          </div>
          {expiryError && <p className="mb-1 text-xs text-rose-500">{expiryError}</p>}
          <p className="mb-3 text-xs text-slate-400">
            可手动输入 YYYY-MM-DD / 20260607，也可点右侧图标选择；可空
          </p>

          {/* 备注 */}
          <label className={labelCls}>备注 / 用途</label>
          <textarea
            value={form.note}
            onChange={(e) => set('note', e.target.value)}
            placeholder="可空（明文存储，可被搜索）"
            rows={4}
            className={`mb-4 ${inputCls} min-h-[5rem] resize-y leading-relaxed`}
          />

          <div className="sticky bottom-0 mt-auto flex justify-end gap-2 border-t border-slate-100 bg-white py-3">
            <button
              type="button"
              onClick={cancel}
              className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
