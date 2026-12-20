import type { Account } from '../types'
import { formatDate, formatExpiryCountdown, getExpiryState } from '../utils'
import StatusBadge from './StatusBadge'

interface Props {
  account: Account
  selectMode: boolean
  selected: boolean
  onToggleSelect: (id: number) => void
  /** 普通模式点击整卡：打开详情 Modal */
  onOpen: (account: Account) => void
}

/**
 * 账号概要卡片：账号名 + 平台 + 状态 + 来源 + 到期提醒 + 2FA 标记。
 * - 普通模式：点击整卡打开详情 Modal。
 * - 多选模式：点击整卡切换选中（不打开详情）。
 * 密码、密钥、邮箱、手机号、动态码等明细全部移入详情 Modal。
 */
export default function AccountRow({
  account,
  selectMode,
  selected,
  onToggleSelect,
  onOpen,
}: Props) {
  function handleClick() {
    if (selectMode) onToggleSelect(account.id)
    else onOpen(account)
  }

  const expiry = getExpiryState(account.expires_at)
  const expiryDate = formatDate(account.expires_at)
  const expiryCountdown = formatExpiryCountdown(account.expires_at)
  const expiryTextCls = expiry
    ? expiry.state === 'expired'
      ? 'text-rose-600'
      : expiry.state === 'soon'
        ? 'text-amber-700'
        : 'text-slate-600'
    : ''
  const expiryMutedCls = expiry?.state === 'normal' ? 'text-slate-400' : expiryTextCls

  return (
    <div
      onClick={handleClick}
      className={
        'flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 transition ' +
        (selected
          ? 'border-slate-900 ring-1 ring-slate-900'
          : 'border-slate-200 hover:border-slate-300')
      }
    >
      {selectMode && (
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(account.id)}
          onClick={(e) => e.stopPropagation()}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
        {/* 左侧标签区：平台 / 状态 / 来源 / 2FA */}
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-64">
          {account.platform_name && (
            <span
              className="inline-flex max-w-[8rem] items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600"
              title={account.platform_name}
            >
              <span className="truncate">{account.platform_name}</span>
            </span>
          )}
          <StatusBadge status={account.status} />
          {account.source && (
            <span
              className="inline-flex max-w-[7rem] items-center rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-500"
              title={account.source}
            >
              <span className="truncate">{account.source}</span>
            </span>
          )}
          {account.has_totp && (
            <span
              className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-500"
              title="该账号已配置 2FA 动态码"
            >
              2FA
            </span>
          )}
        </div>

        {/* 中间内容区：账号 + 备注 */}
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-medium text-slate-950">
            {account.account || <span className="text-slate-400">（无账号）</span>}
          </div>
          {account.note && (
            <div
              className="line-clamp-2 mt-1 text-sm leading-5 text-slate-500"
              title={account.note}
            >
              {account.note}
            </div>
          )}
        </div>

        {/* 右侧到期区：到期日期 + 倒计时 */}
        {expiry && (
          <div
            className="w-full shrink-0 text-left sm:w-36"
            title={`${expiryDate} · ${expiryCountdown}`}
          >
            <div className={`text-xs font-medium leading-4 ${expiryMutedCls}`}>
              到期日期
            </div>
            <div className="font-mono text-sm font-semibold leading-5 text-slate-700">
              {expiryDate}
            </div>
            <div className={`mt-0.5 truncate text-sm leading-5 ${expiryTextCls}`}>
              {expiryCountdown}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
