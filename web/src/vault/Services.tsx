import { useState, useRef, useEffect } from 'react'
import {
  Globe2,
  PanelsTopLeft,
  Server,
  Database,
  Boxes,
  Waypoints,
  ShieldCheck,
  ChevronRight,
  KeyRound,
  Copy,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Plus,
  Link2,
  FolderOpen,
  UserRound,
  MapPin,
  Search,
} from 'lucide-react'
import { AddressInput } from './ProjectDirectory'
import { api } from '../api'
import { copyText } from '../utils'
import { useToast } from '../Toast'
import type { Project, Service } from '../types'
import {
  Btn,
  Icon,
  Modal,
  Visit,
  addressCaption,
  displayAddress,
  isDirectoryPath,
  projectAddress,
  serviceAddresses,
} from './ui'
import { Field, CopyButton } from './Account'
import './services.css'

const kinds = [
  ['管理面板', PanelsTopLeft],
  ['网站', Globe2],
  ['应用', Boxes],
  ['API', Waypoints],
  ['数据库', Database],
  ['运维工具', Server],
  ['监控', ShieldCheck],
  ['本地目录', FolderOpen],
] as const
function Badge({ kind, url, urls }: { kind: string; url?: string; urls?: string[] }) {
  const list = urls?.length ? urls : url ? [url] : []
  const local = list.length > 0 && list.every((u) => isDirectoryPath(u))
  return (
    <span className="svcBadge" data-kind={kind || (local ? '本地目录' : '')}>
      <Icon i={kinds.find(([name]) => kind === name)?.[1] ?? (local ? FolderOpen : Globe2)} size={20} />
    </span>
  )
}
const msg = (e: unknown) => (e instanceof Error ? e.message : '操作失败')
function Secret({ project, item, quick = false }: { project: Project; item: Service; quick?: boolean }) {
  const [visible, show] = useState(''),
    [busy, wait] = useState(false),
    [copied, done] = useState(false)
  const toast = useToast()
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  async function get(copy: boolean) {
    if (busy) return
    if (!copy && visible) {
      show('')
      return
    }
    wait(true)
    try {
      const { password } = await api.servicePassword(project, item.index)
      if (!alive.current) return
      if (!copy) show(password)
      else if (await copyText(password)) {
        toast.success('服务密码已复制')
        done(true)
        setTimeout(() => done(false), 1400)
      } else toast.error('复制失败，请检查剪贴板权限')
    } catch (e) {
      toast.error(msg(e))
    } finally {
      wait(false)
    }
  }
  const button = (
    <Btn
      label="复制服务密码"
      disabled={busy}
      cls={copied ? 'copied' : ''}
      i={copied ? Check : quick ? KeyRound : Copy}
      onClick={() => get(true)}
    />
  )
  if (quick) return button
  return (
    <div className="credential">
      <Icon i={KeyRound} />
      <div>
        <small>服务密码</small>
        <span className="value mono">{visible || '••••••••••'}</span>
      </div>
      <Btn
        label={visible ? '隐藏服务密码' : '显示服务密码'}
        disabled={busy}
        i={visible ? EyeOff : Eye}
        onClick={() => get(false)}
      />
      {button}
    </div>
  )
}

export function ServiceList({
  project,
  query,
  clear,
  open,
  add,
}: {
  project: Project
  query: string
  clear: () => void
  open: (s: Service, editing?: boolean) => void
  add: () => void
}) {
  const rows = project.links.filter((s) =>
    [s.label, ...(s.urlLabels ?? []), ...serviceAddresses(s), s.kind, s.location, s.account, s.note]
      .join(' ')
      .toLowerCase()
      .includes(query),
  )
  if (!rows.length)
    return (
      <div className="empty">
        <Icon i={query ? Search : Boxes} size={30} />
        <h3>{query ? '没有匹配的服务' : '还没有服务'}</h3>
        {!query && <p>可以添加管理面板、网站或服务所在的文件夹，登录信息选填。</p>}
        <Btn i={query ? Search : Plus} cls="outline" onClick={query ? clear : add}>
          {query ? '清空搜索' : '新增服务'}
        </Btn>
      </div>
    )
  const compact = !project.links.some(
    (s) =>
      s.kind ||
      s.location ||
      s.note ||
      s.account ||
      s.has_password ||
      serviceAddresses(s).length > 1,
  )
  const maxVisits = Math.min(3, Math.max(1, ...rows.map((s) => serviceAddresses(s).length)))
  const listStyle =
    maxVisits > 1
      ? ({ '--svc-tools': 116 + (maxVisits - 1) * 36 + 'px' } as React.CSSProperties)
      : undefined
  return (
    <div
      className={compact ? 'folioGroup serviceList linkOnly' : 'folioGroup serviceList'}
      style={listStyle}
    >
      <div className="svcHeader">
        <span>服务与地址</span>
        <span>部署与备注</span>
        <span>登录账号</span>
      </div>
      {rows.map((s) => {
        const urls = serviceAddresses(s)
        return (
          <article className="svcRow" key={project.revision + ':' + s.index}>
            <button className="svcOpen" onClick={() => open(s)}>
              <span className="svcName">
                <Badge kind={s.kind} urls={urls} />
                <span className="text">
                  <strong>{s.label}</strong>
                  <small>{urls.map((url, i) => s.urlLabels?.[i] || displayAddress(url)).join('  ·  ')}</small>
                </span>
              </span>
              <span className="text svcWhere">
                <span>{s.location || s.kind}</span>
                {s.note && <small>{s.note}</small>}
              </span>
              <span className="svcAccount truncate">{s.account}</span>
            </button>
            <div className="svcTools">
              {compact && (
                <button className="addServiceInfo" onClick={() => open(s, true)}>
                  补充部署与登录信息
                </button>
              )}
              {urls.slice(0, 3).map((u, addrIdx) => (
                <Visit
                  key={addrIdx}
                  project={project}
                  index={s.index}
                  addrIndex={addrIdx}
                  url={u}
                  label={addressCaption(s, addrIdx)}
                  icon
                />
              ))}
              {s.has_password ? (
                <Secret project={project} item={s} quick />
              ) : (
                <Btn i={Pencil} label="补充服务信息" onClick={() => open(s, true)} />
              )}
              <Btn i={ChevronRight} size={16} label={'查看' + s.label + '详情'} onClick={() => open(s)} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

export function ServicePanel({
  project,
  item,
  editing,
  close,
  changed,
}: {
  project: Project
  item?: Service
  editing: boolean
  close: () => void
  changed: () => void
}) {
  const initialAddresses = (item ? serviceAddresses(item) : ['']).map((url, index) => ({
    url, name: item?.urlLabels?.[index] ?? '',
  }))
  const [edit, setEdit] = useState(editing || !item)
  const [label, setLabel] = useState(item?.label ?? ''),
    [addresses, setAddresses] = useState(initialAddresses)
  const [kind, setKind] = useState(item?.kind ?? ''),
    [location, setLocation] = useState(item?.location ?? '')
  const [account, setAccount] = useState(item?.account ?? ''),
    [password, setPassword] = useState('')
  const [note, setNote] = useState(item?.note ?? ''),
    [clear, removePassword] = useState(false)
  const [visible, show] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState('')
  const toast = useToast()
  const sameAddresses =
    addresses.length === initialAddresses.length &&
    addresses.every((v, idx) => v.url === initialAddresses[idx].url && v.name === initialAddresses[idx].name)
  const dirty =
    label !== (item?.label ?? '') ||
    !sameAddresses ||
    kind !== (item?.kind ?? '') ||
    location !== (item?.location ?? '') ||
    account !== (item?.account ?? '') ||
    note !== (item?.note ?? '') ||
    password ||
    clear
  function cancel() {
    if (!busy && (!dirty || window.confirm('放弃尚未保存的服务信息？'))) close()
  }
  async function save(remove = false) {
    if (busy) return
    const urls: string[] = []
    const urlLabels: string[] = []
    if (!remove) {
      for (const [i, entry] of addresses.entries()) {
        const name = entry.name.trim()
        if (!entry.url.trim() && !name) continue
        const url = projectAddress(entry.url)
        if (!url) return warn(`第 ${i + 1} 条地址无效，请填写网址或完整的本地目录路径。`)
        if (urls.includes(url)) return warn(`第 ${i + 1} 条地址重复，请修改或移除。`)
        urls.push(url)
        urlLabels.push(name)
      }
      if (!urls.length) return warn('请填写至少一条服务地址。')
    }
    if (remove && !window.confirm('将此服务及其独立账密移入回收站？30 天内可恢复，关联的平台账号不受影响。')) return
    wait(true)
    try {
      if (remove && item) await api.deleteService(project, item.index)
      else
        await api.saveService(project, item?.index ?? null, {
          label,
          url: urls[0],
          urls,
          urlLabels,
          kind,
          location,
          account,
          note,
          password: clear ? '' : password || undefined,
        })
      if(!remove)toast.success('服务已保存')
      changed()
    } catch (e) {
      warn(msg(e))
    } finally {
      wait(false)
    }
  }
  if (!edit && item) {
    const itemUrls = serviceAddresses(item)
    const allLocal = itemUrls.every((u) => isDirectoryPath(u))
    const multi = itemUrls.length > 1
    return (
      <Modal
        drawer
        title="服务详情"
        close={cancel}
        actions={
          <>
            <Btn cls="danger" i={Trash2} disabled={busy} onClick={() => save(true)}>
              删除服务
            </Btn>
            <span className="spacer" />
            <Btn cls="primary" i={Pencil} disabled={busy} onClick={() => setEdit(true)}>
              编辑服务
            </Btn>
          </>
        }
      >
        <div className="identity">
          <Badge kind={item.kind} urls={itemUrls} />
          <div>
            <h2>{item.label}</h2>
            <span>
              {project.name}
              {item.kind ? ' · ' + item.kind : allLocal ? ' · 本地目录' : ''}
            </span>
          </div>
        </div>
        <div className="surface fields">
          {itemUrls.map((u, addrIdx) => {
            const local = isDirectoryPath(u)
            const addrLabel = multi || item.urlLabels?.[addrIdx]
              ? addressCaption(item, addrIdx)
              : local ? '本地路径' : '服务地址'
            return (
              <div className="credential" key={addrIdx}>
                <Icon i={local ? FolderOpen : Link2} />
                <div>
                  <small>{addrLabel}</small>
                  <span className="value">{u}</span>
                </div>
                <Visit
                  project={project}
                  index={item.index}
                  addrIndex={addrIdx}
                  url={u}
                  label={addrLabel}
                  icon
                />
                <CopyButton value={u} label={addrLabel} />
              </div>
            )
          })}
          <Field icon={MapPin} label="部署位置" value={item.location} />
        </div>
        <h4 className="subheading">登录信息</h4>
        <div className="surface fields">
          <Field icon={UserRound} label="服务账号" value={item.account} />
          {item.has_password && <Secret project={project} item={item} />}
          {!item.account && !item.has_password && (
            <Btn cls="expandRow" i={Plus} onClick={() => setEdit(true)}>
              添加登录信息
            </Btn>
          )}
        </div>
        {item.note && (
          <>
            <h4 className="subheading">维护备注</h4>
            <div className="surface note">{item.note}</div>
          </>
        )}
        {error && (
          <p role="alert" className="bad">
            {error}
          </p>
        )}
      </Modal>
    )
  }
  return (
    <Modal
      drawer
      title={item ? '编辑服务' : '新增服务'}
      close={cancel}
      actions={
        <>
          <Btn onClick={cancel} disabled={busy}>
            取消
          </Btn>
          <Btn form="service-form" type="submit" cls="primary" disabled={busy} i={Check}>
            保存服务
          </Btn>
        </>
      }
    >
      <form
        id="service-form"
        autoComplete="off"
        className="formgrid"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <small className="full truncate">所属项目　{project.name}</small>
        <label>
          服务名称
          <input
            data-focus=""
            value={label}
            maxLength={80}
            placeholder="如 1Panel"
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label>
          服务类型
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">未分类</option>
            {kinds.map(([k]) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <div className="single full">
          <div className="between svcAddrHead">
            <label htmlFor="svcAddr0">服务地址</label>
            <button
              type="button"
              className="addServiceAddr"
              disabled={addresses.length >= 10}
              onClick={() => {
                setAddresses([...addresses, { url: '', name: '' }])
                warn('')
              }}
            >
              <Icon i={Plus} size={14} />
              添加地址
            </button>
          </div>
          <div className="svcAddrList">
            {addresses.map((addr, idx) => (
              <div className="inline svcAddrRow" key={idx}>
                <input
                  className="svcAddrName"
                  aria-label={'地址名称 ' + (idx + 1)}
                  placeholder="名称（选填）"
                  maxLength={80}
                  value={addr.name}
                  onChange={(e) => {
                    const next = [...addresses]
                    next[idx] = { ...addr, name: e.target.value }
                    setAddresses(next)
                    warn('')
                  }}
                />
                <AddressInput
                  className="svcAddrValue"
                  id={'svcAddr' + idx}
                  required={idx === 0 && addresses.every((x) => !x.url.trim())}
                  aria-label={'服务地址 ' + (idx + 1)}
                  placeholder="网址或本地目录"
                  maxLength={4096}
                  value={addr.url}
                  change={(url) => {
                    const next = [...addresses]
                    next[idx] = { ...addr, url }
                    setAddresses(next)
                    warn('')
                  }}
                />
                {addresses.length > 1 && (
                  <Btn
                    i={Trash2}
                    label={'移除地址 ' + (idx + 1)}
                    onClick={() => {
                      setAddresses(addresses.filter((_, n) => n !== idx))
                      warn('')
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <label className="full">
          部署位置
          <input
            value={location}
            maxLength={500}
            placeholder="如 Docker · 端口 8080 · /opt/app"
            onChange={(e) => setLocation(e.target.value)}
          />
        </label>
        <label className="full">
          维护备注
          <textarea
            rows={3}
            value={note}
            maxLength={8192}
            placeholder="如部署方式、配置文件位置、更新步骤"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="full svcHeading">
          <h4>
            登录信息 <small>选填</small>
          </h4>
          <small>仅保存在此服务中，与平台账号互不影响。</small>
        </div>
        <label className="full">
          服务账号
          <input
            value={account}
            autoComplete="off"
            maxLength={1024}
            placeholder="用户名或邮箱"
            onChange={(e) => setAccount(e.target.value)}
          />
        </label>
        <div className="single full">
          <label htmlFor="svcPass">服务密码</label>
          <div className="inline">
            <input
              id="svcPass"
              disabled={clear}
              autoComplete="new-password"
              value={password}
              maxLength={4096}
              data-reveal-control="external"
              type={visible ? 'text' : 'password'}
              placeholder={item?.has_password ? '已保存，留空保留原密码' : '选填'}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Btn
              disabled={clear}
              label={visible ? '隐藏密码' : '显示密码'}
              i={visible ? EyeOff : Eye}
              onClick={() => show(!visible)}
            />
          </div>
        </div>
        {item?.has_password && (
          <label className="full clearServicePass">
            <input type="checkbox" checked={clear} onChange={(e) => removePassword(e.target.checked)} />
            移除已保存的密码
          </label>
        )}
        {error && (
          <div className="full bad" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  )
}
