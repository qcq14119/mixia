import { useState } from 'react'
import {
  Check,
  Copy,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Folder,
  StickyNote,
  Mail,
  Phone,
  Star,
  Pencil,
  UserRound,
  ShieldCheck,
  Trash2,
  ChevronDown,
  LifeBuoy,
  FileKey2,
  type LucideIcon,
} from 'lucide-react'
import { useToast } from '../Toast'
import { copyText, getExpiryState, formatExpiryCountdown, formatDate } from '../utils'
import type { Account, Project, Platform } from '../types'
import TotpBadge from '../components/TotpBadge'
import { cn, Btn, Icon, Brand, Modal, Visit } from './ui'
import { ProjectAccess } from './ProjectLinks'
import { Sites, type Target } from './Directory'

export function CopyButton({
  value,
  label,
  quick,
}: {
  value: string | null
  label: string
  quick?: boolean
}) {
  const toast = useToast(),
    [result, set] = useState('')
  async function copy() {
    if (!value) return
    const ok = await copyText(value).catch(() => false)
    set(ok ? 'ok' : 'error')
    setTimeout(() => set(''), 1600)
    if (ok) toast.success(label + '已复制')
    else toast.error('复制失败，请检查剪贴板权限')
  }
  return (
    <Btn
      i={result === 'ok' ? Check : quick ? KeyRound : Copy}
      size={16}
      disabled={!value}
      label={'复制' + label}
      cls={cn(quick && 'keyCopy', result === 'ok' && 'copied', result === 'error' && 'danger')}
      onClick={copy}
    />
  )
}

type RecordProps = { a: Account; pl: Platform; pr?: Project }
function Status({ value }: { value: string | null }) {
  if (!value) return <span className="status muted noStatus">—</span>
  return (
    <span
      title={value}
      className={cn(
        'status',
        /停用|异常|封禁|失效|冻结/.test(value)
          ? 'bad'
          : /待|受限/.test(value)
            ? 'wait'
            : /正常|可用|启用/.test(value)
              ? 'good'
              : 'muted',
      )}
    >
      {value}
    </span>
  )
}
export function Row({
  a,
  pl,
  pr,
  open,
  mode,
  selected,
  hideProject,
}: { open: () => void; mode: boolean; selected: boolean; hideProject: boolean } & RecordProps) {
  const expiry = getExpiryState(a.expires_at)
  const projectName = hideProject ? undefined : pr?.name
  const note = a.note?.trim().replace(/\s+/g, ' ')
  return (
    <article data-item={a.id} className={cn('folioRow', selected && 'current')}>
      {mode && (
        <input
          type="checkbox"
          aria-label={'选择' + (a.account || pl.name)}
          checked={selected}
          onChange={open}
        />
      )}
      <button className="folioOpen" onClick={open}>
        <Brand p={pl} size={39} />
        <span className="accountSummary">
          <span className="text">
            <strong>
              {pl.name} <span className="purpose">{a.purpose}</span>{' '}
              {a.favorite && <Icon i={Star} className="starred" size={12} />}{' '}
              {a.has_totp && (
                <Icon
                  i={ShieldCheck}
                  size={13}
                  className="otpMark"
                  aria-label="已配置 2FA"
                  aria-hidden={false}
                />
              )}
            </strong>
            <small>{a.account || '未填写账号'}</small>
          </span>
          {(projectName || note) && (
            <span className="rowContext">
              {projectName && (
                <span className="rowProject">
                  <Icon i={Folder} size={14} />
                  <span className="truncate">{projectName}</span>
                  {a.project_ids.length > 1 && (
                    <small className="moreProjects">+{a.project_ids.length - 1}</small>
                  )}
                </span>
              )}
              {note && (
                <span className="rowNote">
                  <Icon i={StickyNote} size={14} />
                  <span>{note}</span>
                </span>
              )}
            </span>
          )}
        </span>
        <Status value={a.status} />
        {expiry ? (
          <span
            className={cn(
              'due',
              expiry.state === 'expired' ? 'bad' : expiry.state === 'soon' ? 'wait' : 'muted',
            )}
            title={formatDate(a.expires_at)}
          >
            {formatExpiryCountdown(a.expires_at)}
          </span>
        ) : (
          <span className="due muted"></span>
        )}
      </button>
      {!mode && (
        <>
          {pl.url ? (
            <Visit icon url={pl.url} label={pl.name} />
          ) : (
            <span className="visit justIcon" aria-hidden="true" />
          )}
          <CopyButton quick value={a.password} label="密码" />
          <Btn label="查看账号详情" i={ChevronRight} size={16} onClick={open} />
        </>
      )}
    </article>
  )
}
export function Field({
  icon,
  label,
  value,
  secret = false,
}: {
  icon: LucideIcon
  label: string
  value: string | null
  secret?: boolean
}) {
  const [visible, show] = useState(false)
  if (!value) return null
  return (
    <div className="credential">
      <Icon i={icon} />
      <div>
        <small>{label}</small>
        <span className={cn('value', secret && 'mono')}>
          {secret && !visible ? '••••••••••' : value}
        </span>
      </div>
      {secret && (
        <Btn
          i={visible ? EyeOff : Eye}
          label={(visible ? '隐藏' : '显示') + label}
          onClick={() => show(!visible)}
        />
      )}
      <CopyButton value={value} label={label} />
    </div>
  )
}
type Actions = {
  close: () => void
  edit: () => void
  remove: () => void
  favorite: () => void
  address: (t: Target) => void
}
export function Detail({
  a,
  pl,
  projects,
  visitProject,
  close,
  edit,
  remove,
  favorite,
  address,
}: RecordProps & Actions & { projects: Project[]; visitProject: (id: number) => void }) {
  const summary = projects.length > 1 ? '已关联 ' + projects.length + ' 个项目' : projects[0]?.name
  const [recovery, toggle] = useState(false)
  return (
    <Modal
      drawer
      title="账号详情"
      close={close}
      actions={
        <>
          <Btn i={Trash2} cls="danger" onClick={remove}>
            删除
          </Btn>
          <span className="spacer" />
          <Btn i={Pencil} cls="primary" onClick={edit}>
            编辑账号
          </Btn>
        </>
      }
    >
      <div className="detailContent">
        <div className="identity">
          <Brand p={pl} size={52} />
          <div>
            <h2>{pl.name}</h2>
            <span>{a.purpose || summary || '账号'}</span>
          </div>
          <span className="spacer" />
          <Btn
            label={a.favorite ? '取消收藏' : '加入收藏'}
            i={Star}
            cls={a.favorite ? 'starred' : ''}
            onClick={favorite}
          />
        </div>
        <div className="detailLinks">
          <Sites entry={pl} compact edit={address} />
          <ProjectAccess
            projects={projects}
            visit={visitProject}
            edit={(entry) => address({ kind: 'project', entry })}
          />
        </div>
        <div className="surface fields">
          <Field icon={UserRound} label="账号" value={a.account} />
          <Field icon={KeyRound} secret label="密码" value={a.password} />
          {a.has_totp && (
            <div className="credential">
              <Icon i={ShieldCheck} />
              <div>
                <small>动态验证码</small>
                <TotpBadge accountId={a.id} autoStart />
              </div>
            </div>
          )}
        </div>
        <h4 className="subheading">账号信息</h4>
        <div className="surface meta">
          <div>
            <span>关联项目</span>
            <b>{summary || '未关联'}</b>
          </div>
          <div>
            <span>账号状态</span>
            {a.status ? <Status value={a.status} /> : <b>未设置</b>}
          </div>
          <div>
            <span>来源</span>
            <b>{a.source || '—'}</b>
          </div>
          <div>
            <span>到期时间</span>
            <b>{a.expires_at ? formatDate(a.expires_at) : '—'}</b>
            {a.expires_at && <small>{formatExpiryCountdown(a.expires_at)}</small>}
          </div>
        </div>
        {(a.recovery_email || a.phone || a.backup_codes || a.totp_secret) && (
          <div className="surface recovery">
            <button className="expandRow" aria-expanded={recovery} onClick={() => toggle(!recovery)}>
              <Icon i={LifeBuoy} />
              恢复信息与密钥
              <span className="spacer" />
              <Icon i={recovery ? ChevronDown : ChevronRight} />
            </button>
            {recovery && (
              <>
                <Field icon={Mail} label="辅助邮箱" value={a.recovery_email} />
                <Field icon={Phone} label="手机号" value={a.phone} />
                <Field icon={FileKey2} label="2FA 密钥" secret value={a.totp_secret} />
                <Field icon={ShieldCheck} secret label="备用验证码" value={a.backup_codes} />
              </>
            )}
          </div>
        )}
        {a.note && (
          <>
            <div className="subheading between">
              <h4>备注</h4>
              <CopyButton value={a.note} label="备注" />
            </div>
            <div className="note surface">{a.note}</div>
          </>
        )}
        <small className="times">
          创建于 {new Date(a.created_at).toLocaleString()}
          <br />
          更新于 {new Date(a.updated_at).toLocaleString()}
        </small>
      </div>
    </Modal>
  )
}
