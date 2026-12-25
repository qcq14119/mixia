import { useState } from 'react'
import ExpiryInput from '../components/ExpiryInput'
import { ProjectDeadline } from './ProjectExpiry'
import { dateInputValue, dateValueToMs } from '../utils'
import { QuickLinks } from './ProjectLinks'
import {
  Plus,
  Pencil,
  Check,
  Globe2,
  Link2,
  Trash2,
  Folder,
  BookOpen,
  Monitor,
  Box,
  UserRound,
  ChevronRight,
} from 'lucide-react'
import { api } from '../api'
import type { Project, Platform, Website } from '../types'
import { Btn, Icon, Modal, Brand, Visit, projectAddress, cn } from './ui'
import { useToast } from '../Toast'

export type Entry = Project | Platform
export type Target = { kind: 'project' | 'platform'; entry?: Entry }
export const projectIcon = (i: number) => [BookOpen, Monitor, UserRound, Box][i] || Folder
export function linksFor(p: Entry): Website[] {
  return 'links' in p ? p.links : p.url ? [{ url: p.url, label: p.name }] : []
}
export function Sites({
  entry,
  compact,
  edit,
}: {
  entry: Entry
  compact?: boolean
  edit: (target: Target) => void
}) {
  const platform = 'url' in entry,
    links = linksFor(entry),
    label = platform ? '平台网址' : '项目网址'
  return (
    <div className={cn('siteLinks', compact && 'compactLinks')}>
      <div className="inline linkHeading">
        <Icon i={platform ? Globe2 : Link2} size={16} />
        <b>{compact ? (platform ? '平台' : entry.name) : label}</b>
      </div>
      {links.map((l, i) => (
        <Visit
          key={i}
          {...l}
          project={'links' in entry ? entry : undefined}
          index={l.index}
          small={platform}
        />
      ))}
      <Btn
        i={links.length ? Pencil : Plus}
        size={15}
        label={'编辑' + label}
        onClick={() => edit({ kind: platform ? 'platform' : 'project', entry })}
      >
        {!links.length ? '添加网址' : null}
      </Btn>
    </div>
  )
}
export function DirectoryRow({
  entry,
  query,
  index,
  count,
  open,
  edit,
}: {
  entry: Entry
  query: string
  index: number
  count: number
  open: () => void
  edit: (target: Target) => void
}) {
  const platform = 'url' in entry,
    links = linksFor(entry)
  return (
    <article className="folioRow directoryRow">
      <button className="folioOpen" onClick={open}>
        {'url' in entry ? (
          <Brand p={entry} size={39} />
        ) : (
          <span className="folderIcon">
            <Icon i={projectIcon(index)} size={21} />
          </span>
        )}
        <span className="text">
          <strong>{entry.name}</strong>
          {'links' in entry ? (
            <small className="projectLine">
              <span>
                {links.length} 个服务{count ? '　·　' + count + ' 个关联账号' : ''}
              </span>
              <ProjectDeadline value={entry.expires_at} />
            </small>
          ) : (
            <small>{count} 个账号</small>
          )}
        </span>
      </button>
      {'links' in entry ? (
        <QuickLinks
          project={entry}
          query={query}
          open={open}
          edit={() => edit({ kind: 'project', entry })}
        />
      ) : (
        <div className="directoryLinks">
          {links.map((l, i) => (
            <Visit key={i} {...l} small />
          ))}
        </div>
      )}
      <Btn
        i={!platform || links.length ? Pencil : Plus}
        label={platform ? '编辑' + entry.name + '网址' : '编辑项目 ' + entry.name}
        onClick={() => edit({ kind: platform ? 'platform' : 'project', entry })}
      >
        {platform && !links.length ? '添加网址' : null}
      </Btn>
      <Btn i={ChevronRight} label={'查看' + entry.name + (platform ? '账号' : '服务')} onClick={open} />
    </article>
  )
}
export function ProjectEditor({
  entry,
  close,
  changed,
}: {
  entry?: Project
  close: () => void
  changed: (removed?: boolean) => void
}) {
  const toast = useToast()
  const [name, rename] = useState(entry?.name || ''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [expiry, setExpiry] = useState(() => dateInputValue(entry?.expires_at))
  const [expiryInvalid, setExpiryInvalid] = useState(false)
  const expiresAt = dateValueToMs(expiry)
  const [links, change] = useState<Website[]>(() =>
    entry && linksFor(entry).length ? linksFor(entry) : [{ label: '', url: '' }],
  )
  function set(i: number, key: 'label' | 'url' | 'urlLabels', value: string) {
    warn('')
    change(links.map((l, n) => (n === i ? { ...l, [key]: key === 'urlLabels' ? [value] : value } : l)))
  }
  async function save(remove: boolean) {
    if (busy) return
    if (
      remove &&
      !window.confirm(
        '删除项目及其中的 ' +
          (entry?.links.length ?? 0) +
          ' 个服务？服务地址、独立账密和部署信息将一起删除，关联的平台账号会保留。',
      )
    )
      return
    const data = links
      .filter((l) => l.url.trim() || l.label.trim() || l.urlLabels?.[0]?.trim())
      .map((l) => ({
        index: l.index,
        url: projectAddress(l.url),
        label: l.label.trim(),
        urlLabels: [l.urlLabels?.[0]?.trim() ?? ''],
      }))
    if (!remove) {
      if (!name.trim()) return warn('请填写项目名称')
      if (expiry.trim() && (expiresAt ?? 0) <= 0) return setExpiryInvalid(true)
      if (data.some((l) => l.index !== undefined && entry?.links[l.index]?.urls?.slice(1).includes(l.url)))
        return warn('主地址与已有的附加地址重复，请在「编辑服务」中调整')
      if (data.some((l) => !l.url))
        return warn('请检查地址，支持不含登录凭证的 HTTP / HTTPS 网址，或完整的本地目录路径（如 D:\\project、/opt/app）')
    }
    wait(true)
    try {
      if (remove && entry) await api.deleteProject(entry)
      else
        await api.saveProject(entry?.id ?? null, {
          name,
          links: data,
          expires_at: expiresAt,
          revision: entry?.revision,
        })
      toast.success('项目' + (remove ? '已删除' : '已保存'))
      changed(remove)
    } catch (e) {
      warn(e instanceof Error ? e.message : '操作失败')
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={(entry ? '编辑' : '新建') + '项目'}
      close={() => !busy && close()}
      actions={
        <>
          {entry && (
            <Btn i={Trash2} cls="danger" onClick={() => save(true)} disabled={busy}>
              删除项目
            </Btn>
          )}
          <span className="spacer" />
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn cls="primary" type="submit" form="sites" i={Check} disabled={busy}>
            保存项目
          </Btn>
        </>
      }
    >
      <form
        id="sites"
        className="sites"
        onSubmit={(e) => {
          e.preventDefault()
          void save(false)
        }}
        autoComplete="off"
      >
        <label className="single">
          项目名称
          <input
            data-focus=""
            value={name}
            placeholder="如 山岚笔记"
            maxLength={80}
            onChange={(e) => {
              rename(e.target.value)
              warn('')
            }}
          />
        </label>
        <div className="single projectExpiryField">
          <label htmlFor="project-expiry">
            到期时间 <small>留空则不限期</small>
          </label>
          <ExpiryInput
            id="project-expiry"
            value={expiry}
            invalid={expiryInvalid}
            onInvalid={() => setExpiryInvalid(true)}
            onChange={(date) => {
              setExpiry(date)
              setExpiryInvalid(false)
              warn('')
            }}
          />
          {expiryInvalid && <span className="bad" role="alert">请输入有效日期，如 2028-06-07</span>}
        </div>
        <div className="between">
          <h4>服务与主地址</h4>
          <Btn
            i={Plus}
            disabled={links.length >= 100}
            onClick={() => change([...links, { label: '', url: '' }])}
          >
            添加服务
          </Btn>
        </div>
        {links.map((l, i) => (
          <div className="inline addressLine" key={i}>
            <input
              className="addressName"
              aria-label={'服务名称' + (i + 1)}
              value={l.label}
              onChange={(e) => set(i, 'label', e.target.value)}
              maxLength={80}
              placeholder="服务名称"
            />
            <input
              className="addressAlias"
              aria-label={'地址名称' + (i + 1)}
              value={l.urlLabels?.[0] ?? ''}
              onChange={(e) => set(i, 'urlLabels', e.target.value)}
              maxLength={80}
              placeholder="地址名称（选填）"
            />
            <input
              className="addressValue"
              aria-label={'项目地址' + (i + 1)}
              value={l.url}
              placeholder="网址或本地目录"
              maxLength={4096}
              onChange={(e) => set(i, 'url', e.target.value)}
            />
            <Btn
              i={Trash2}
              label={'移除地址' + (i + 1)}
              onClick={() => {
                const service = l.index === undefined ? undefined : entry?.links[l.index]
                if (
                  service &&
                  (service.account ||
                    service.has_password ||
                    service.note ||
                    service.kind ||
                    service.urlLabels?.some(Boolean) ||
                    service.location ||
                    (service.urls?.length ?? 0) > 1)
                ) {
                  warn('这项服务已有详细记录或多个地址，请在服务详情中删除。')
                  return
                }
                warn('')
                change(links.filter((_, n) => i !== n))
              }}
            />
          </div>
        ))}
        {error && (
          <div className="bad" role="alert">
            {error}
          </div>
        )}
        <small>每行是一项服务。要给同一服务添加更多地址，请保存后在「编辑服务」中添加。</small>
      </form>
    </Modal>
  )
}
