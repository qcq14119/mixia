import { useEffect, useRef, useState } from 'react'
import { api, setToken } from '../api'
import { useToast } from '../Toast'

interface Props {
  initialized: boolean
  onUnlocked: () => void
}

export default function UnlockScreen({ initialized, onUnlocked }: Props) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const isSetup = !initialized

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (isSetup ? !password.trim() : !password) {
      setError('请输入主密码')
      return
    }
    if (isSetup && password !== confirm) {
      setError('两次输入的主密码不一致')
      return
    }
    setBusy(true)
    try {
      const res = isSetup ? await api.setup(password) : await api.unlock(password)
      setToken(res.token)
      toast.success(isSetup ? '主密码已设置' : '已解锁')
      onUnlocked()
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200"
      >
        <div className="mb-6 text-center">
          <img className="mx-auto mb-3" src="/dt.ico" width="64" height="64" alt="" />
          <h1 className="text-lg font-semibold text-slate-900">密匣 · 账号管理</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSetup ? '首次使用，请设置主密码' : '请输入主密码解锁'}
          </p>
        </div>

        <label className="mb-1 block text-sm font-medium text-slate-700">主密码</label>
        <input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
          placeholder={isSetup ? '设置主密码' : '输入主密码'}
          autoComplete={isSetup ? 'new-password' : 'current-password'}
        />

        {isSetup && (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">确认主密码</label>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              placeholder="再次输入主密码"
              autoComplete="new-password"
            />
          </>
        )}

        {error && (
          <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
        )}

        {isSetup && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
            建议使用较长且独立的口令。主密码用于加密账号数据，遗忘后无法找回。
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-[#1475ec] px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600 disabled:opacity-50"
        >
          {busy ? '处理中…' : isSetup ? '设置并进入' : '解锁'}
        </button>
      </form>
    </div>
  )
}
