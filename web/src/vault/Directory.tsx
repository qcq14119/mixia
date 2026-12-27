import { FolderSelect } from './ProjectGroups'
import { FieldEditor, prepareFields } from './ProjectFields'
import { AddressInput, ProjectName } from './ProjectDirectory'
import { ProjectAvatar } from './ProjectAvatar'
import { AvatarPicker, useAvatar } from './AvatarPicker'
import { Description, DescriptionField, Summary } from './Description'
import type { EntryBindings } from './EntryMenu'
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
  ChevronRight,
} from 'lucide-react'
import { api } from '../api'
import type { Project, Platform, Website, ProjectGroup } from '../types'
import { Btn, Icon, Modal, Brand, Visit, directoryPath, projectAddress, cn } from './ui'
import { useToast } from '../Toast'

export type Entry = Project | Platform
export type Target = { kind: 'project' | 'platform'; entry?: Entry; groupId?: number; focusDescription?: boolean }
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
    label = platform ? '平台信息' : '项目信息'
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
        i={Pencil}
        size={15}
        label="编辑"
        onClick={() => edit({ kind: platform ? 'platform' : 'project', entry })}
      />
      {!compact && entry.description && (
        <Description key={entry.id} value={entry.description} />
      )}
    </div>
  )
}
export function DirectoryRow({
  entry,
  query,
  menuFor,
  count,
  open,
  edit,
}: {
  entry: Entry
  query: string
  menuFor: EntryBindings
  count: number
  open: () => void
  edit: (target: Target) => void
}) {
  const platform = 'url' in entry,
    links = linksFor(entry)
  return (
    <article data-project={platform ? undefined : entry.id} data-platform={platform ? entry.id : undefined} className="folioRow directoryRow" {...menuFor(entry)}>
      <button className="folioOpen" onClick={open}>
        {'url' in entry ? (
          <Brand p={entry} size={39} />
        ) : (
          <ProjectAvatar project={entry} size={39} />
        )}
        <span className="text">
          <strong>{entry.name}</strong>
          {'links' in entry ? (
            <small className="projectLine">
              <span>
                {links.length} 个服务{count ? '　·　' + count + ' 个关联账号' : ''}
              </span>
              <ProjectDeadline value={entry.expires_at} />
              <Summary entry={entry} query={query} />
            </small>
          ) : (
            <small className="platformLine">
              <span>{count} 个账号</span>
              <Summary entry={entry} query={query} />
            </small>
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
        i={Pencil}
        label={'编辑' + entry.name}
        title="编辑"
        onClick={() => edit({ kind: platform ? 'platform' : 'project', entry })}
      />
      <Btn i={ChevronRight} label={'查看' + entry.name + (platform ? '账号' : '服务')} onClick={open} />
    </article>
  )
}
export function ProjectEditor({
  groups, groupId,
  newIconSlot,
  entry,
  close,
  changed,
  focusDescription,
}: {
  groups: ProjectGroup[]
  groupId?: number
  newIconSlot: number
  focusDescription?: boolean
  entry?: Project
  close: () => void
  changed: (removed?: boolean) => void
}) {
  const toast = useToast()
  const [name, rename] = useState(entry?.name || ''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [folder, setFolder] = useState(entry?.group_id ?? groupId ?? 0)
  const avatar = useAvatar(entry?.avatar ?? 'auto')
  const [fields, setFields] = useState(entry?.fields ?? [])
  const [directory, setDirectory] = useState(entry?.directory ?? '')
  const [description, describe] = useState(entry?.description ?? '')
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
    if (busy || avatar.reading) return
    if (
      remove &&
      !window.confirm(
        '将项目及其中的 ' +
          (entry?.links.length ?? 0) +
          ' 个服务移入回收站？30 天内可恢复，关联的平台账号会保留。',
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
      if (directory.trim() && !directoryPath(directory)) return warn('请填写完整的本地目录路径')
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
          group_id: folder || null,
          links: data,
          fields: prepareFields(fields),
          directory: directoryPath(directory) || null,
          ...(avatar.icon !== (entry?.avatar ?? 'auto') && { avatar: avatar.icon }),
          description,
          expires_at: expiresAt,
          revision: entry?.revision,
        })
      if(!remove && !entry?.links.some((_,i)=>!data.some(l=>l.index===i)))toast.success('项目已保存')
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
            <Btn i={Trash2} cls="danger" onClick={() => save(true)} disabled={busy || avatar.reading}>
              删除项目
            </Btn>
          )}
          <span className="spacer" />
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn cls="primary" type="submit" form="sites" i={Check} disabled={busy || avatar.reading}>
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
        <AvatarPicker
          state={avatar}
          name={name}
          slot={entry?.icon_slot ?? newIconSlot}
          busy={busy}
          warn={warn}
        />
        <ProjectName
          name={name}
          path={directory}
          focus={!focusDescription}
          rename={(value) => { rename(value); warn('') }}
          change={(value) => { setDirectory(value); warn('') }}
        />
        <FolderSelect groups={groups} value={folder} onChange={setFolder} />
        <DescriptionField kind="项目" focus={focusDescription} value={description} change={describe} />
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
        <FieldEditor fields={fields} change={rows => { setFields(rows); warn('') }} />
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
            <AddressInput
              className="addressValue"
              aria-label={'项目地址' + (i + 1)}
              value={l.url}
              placeholder="网址或本地目录"
              maxLength={4096}
              change={(value) => set(i, 'url', value)}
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
