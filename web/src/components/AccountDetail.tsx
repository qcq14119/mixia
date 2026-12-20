import { useEffect, type ReactNode } from 'react'
import type { Account } from '../types'
import {
  copyText,
  formatDate,
  formatExpiryCountdown,
  getExpiryState,
} from '../utils'
import { useToast } from '../Toast'
import StatusBadge from './StatusBadge'
import TotpBadge from './TotpBadge'

interface Props {
  account: Account
  onClose: () => void
  onEdit: (account: Account) => void
  onDelete: (account: Account) => void
}

/** 把毫秒时间戳格式化为本地日期时间字符串 */
function fmtTime(ms: number): string {
  if (!ms) return ''
  try {
    return new Date(ms).toLocaleString()
  } catch {
    return ''
  }
}

/**
 * 账号详情居中弹窗：集中展示全部字段，逐项可复制，密码/密钥默认掩码可显隐。
 * - 点击遮罩 / 右上角 ✕ / Esc 关闭。
 * - 底部「删除」「编辑」「关闭」。
 * - 有 2FA 时自动显示动态码（TotpBadge autoStart）。
 */
export default function AccountDetail({
  account,
  onClose,
  onEdit,
  onDelete,
}: Props) {
  const toast = useToast()

  // Esc 关闭
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function copy(value: string | null | undefined, label: string) {
    if (!value) {
      toast.info(`没有${label}可复制`)
      return
    }
    if (await copyText(value)) toast.success(`${label}已复制`)
    else toast.error('复制失败')
  }

  const created = fmtTime(account.created_at)
  const updated = fmtTime(account.updated_at)
  const expiry = getExpiryState(account.expires_at)
  const expiryDate = formatDate(account.expires_at)
  const expiryCountdown = formatExpiryCountdown(account.expires_at)
  const expiryText =
    expiry && expiryDate ? `${expiryDate}（${expiryCountdown}）` : ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <button
              onClick={() => copy(account.account, '账号')}
              title="点击复制账号"
              className="max-w-full truncate text-left text-lg font-semibold text-slate-900 hover:text-slate-600"
            >
              {account.account || (
                <span className="text-slate-400">（无账号）</span>
              )}
            </button>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {account.platform_name && (
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                  {account.platform_name}
                </span>
              )}
              <StatusBadge status={account.status} />
              {account.source && (
                <span className="text-xs text-slate-400">· {account.source}</span>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            title="关闭"
            className="shrink-0 rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {/* 字段区 */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="flex flex-col divide-y divide-slate-100">
            {/* 账号 */}
            <FieldRow
              label="账号"
              onCopy={() => copy(account.account, '账号')}
            >
              <span className="break-all text-slate-800">
                {account.account || <span className="text-slate-400">—</span>}
              </span>
            </FieldRow>

            {/* 密码 */}
            <FieldRow label="密码" onCopy={() => copy(account.password, '密码')}>
              {account.password ? (
                <span className="break-all font-mono text-slate-800">
                  {account.password}
                </span>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </FieldRow>

            {/* 动态码 TOTP（有 2FA 时自动显示） */}
            {account.has_totp && (
              <FieldRow label="动态码">
                <TotpBadge accountId={account.id} autoStart />
              </FieldRow>
            )}

            {/* 2FA 密钥 */}
            {account.totp_secret && (
              <FieldRow
                label="2FA密钥"
                onCopy={() => copy(account.totp_secret, '2FA 密钥')}
              >
                <span className="break-all font-mono text-slate-800">
                  {account.totp_secret}
                </span>
              </FieldRow>
            )}

            {/* 辅助邮箱 */}
            {account.recovery_email && (
              <FieldRow
                label="辅助邮箱"
                onCopy={() => copy(account.recovery_email, '辅助邮箱')}
              >
                <span className="break-all text-slate-800">
                  {account.recovery_email}
                </span>
              </FieldRow>
            )}

            {/* 手机号 */}
            {account.phone && (
              <FieldRow
                label="手机号"
                onCopy={() => copy(account.phone, '手机号')}
              >
                <span className="break-all text-slate-800">{account.phone}</span>
              </FieldRow>
            )}

            {/* 备用验证码（多行） */}
            {account.backup_codes && (
              <FieldRow
                label="备用验证码"
                onCopy={() => copy(account.backup_codes, '备用验证码')}
              >
                <span className="whitespace-pre-wrap break-all font-mono text-slate-800">
                  {account.backup_codes}
                </span>
              </FieldRow>
            )}

            {/* 到期时间 */}
            {expiry && (
              <FieldRow label="到期时间">
                <span
                  className={
                    expiry.state === 'expired'
                      ? 'text-rose-600'
                      : expiry.state === 'soon'
                        ? 'text-amber-700'
                        : 'text-slate-700'
                  }
                >
                  {expiryText}
                </span>
              </FieldRow>
            )}

            {/* 备注 / 用途 */}
            {account.note && (
              <FieldRow label="备注">
                <span className="whitespace-pre-wrap break-words text-slate-700">
                  {account.note}
                </span>
              </FieldRow>
            )}

            {/* 时间（只读小字） */}
            {(created || updated) && (
              <div className="flex flex-col gap-0.5 py-2 text-xs text-slate-400">
                {created && <span>创建于 {created}</span>}
                {updated && <span>更新于 {updated}</span>}
              </div>
            )}
          </div>
        </div>

        {/* 底部操作 */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-3">
          <button
            onClick={() => onDelete(account)}
            className="rounded-lg border border-rose-300 px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50"
          >
            删除
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              关闭
            </button>
            <button
              onClick={() => onEdit(account)}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              编辑
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

interface FieldRowProps {
  label: string
  children: ReactNode
  onCopy?: () => void
}

/** 统一字段行：左侧标签，右侧值 + 可选复制按钮 */
function FieldRow({ label, children, onCopy }: FieldRowProps) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="w-20 shrink-0 pt-0.5 text-xs text-slate-400">{label}</span>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
      {onCopy && (
        <button
          onClick={onCopy}
          title={`复制${label}`}
          className="shrink-0 text-slate-400 hover:text-slate-700"
        >
          📋
        </button>
      )}
    </div>
  )
}
