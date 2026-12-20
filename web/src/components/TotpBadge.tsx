import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { copyText } from '../utils'
import { useToast } from '../Toast'

interface Props {
  accountId: number
  /** 为真时组件挂载即自动取码并开始倒计时（用于详情框，列表卡片仍按需点击） */
  autoStart?: boolean
}

/**
 * 按需加载的 TOTP 动态码。
 * - 默认只渲染一个「动态码」按钮，不发请求、不跑定时器（几十个账号也零开销）。
 * - 点击后才向后端取码并开始本地倒计时，到期自动刷新。
 * - 再次点击（收起）立即停止定时器，释放开销。
 * - `autoStart` 为真时挂载即激活（详情框场景，只有一个码在跑，无性能问题）。
 */
export default function TotpBadge({ accountId, autoStart = false }: Props) {
  const [active, setActive] = useState(autoStart)
  const [code, setCode] = useState<string | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [period, setPeriod] = useState(30)
  const [error, setError] = useState(false)
  const toast = useToast()
  const timerRef = useRef<number | null>(null)
  // 避免组件卸载后仍 setState
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  async function fetchCode() {
    try {
      const r = await api.getTotp(accountId)
      if (!aliveRef.current) return
      setCode(r.code)
      setRemaining(r.remaining)
      setPeriod(r.period)
      setError(false)
    } catch {
      if (!aliveRef.current) return
      setError(true)
      setCode(null)
    }
  }

  // active 为真时才取码 + 跑定时器；收起或卸载时清理
  useEffect(() => {
    if (!active) return
    fetchCode()
    timerRef.current = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          fetchCode()
          return period
        }
        return r - 1
      })
    }, 1000)
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, period])

  async function onCopy() {
    if (!code) return
    if (await copyText(code)) toast.success('动态码已复制')
    else toast.error('复制失败')
  }

  function collapse() {
    setActive(false)
    setCode(null)
    setError(false)
    setRemaining(0)
  }

  // 未激活：只显示一个轻量按钮
  if (!active) {
    return (
      <button
        type="button"
        onClick={() => setActive(true)}
        title="点击获取实时动态码"
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700"
      >
        <span className="text-sm">🔑</span>
        动态码
      </button>
    )
  }

  if (error) {
    return (
      <button
        type="button"
        onClick={collapse}
        title="点击收起"
        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-600"
      >
        密钥无效 ✕
      </button>
    )
  }

  if (code === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-400">
        加载中…
      </span>
    )
  }

  const pct = (remaining / period) * 100
  // 颜色：剩余 <=5 秒变红提醒
  const ringColor = remaining <= 5 ? '#ef4444' : '#10b981'

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={onCopy}
        title="点击复制动态码"
        className="group inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 transition hover:border-slate-300 hover:bg-slate-50"
      >
        {/* 倒计时环 */}
        <span className="relative inline-flex h-6 w-6 items-center justify-center">
          <svg className="h-6 w-6 -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="4"
            />
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke={ringColor}
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * 94.2} 94.2`}
            />
          </svg>
          <span className="absolute text-[10px] font-medium text-slate-500">
            {remaining}
          </span>
        </span>
        <span className="font-mono text-base font-semibold tracking-widest text-slate-800">
          {code.slice(0, 3)} {code.slice(3)}
        </span>
      </button>
      {!autoStart && (
        <button
          type="button"
          onClick={collapse}
          title="收起（停止刷新）"
          className="rounded-lg px-1 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          ✕
        </button>
      )}
    </div>
  )
}
