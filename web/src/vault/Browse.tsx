import { useMenuPosition, type EntryBindings } from './EntryMenu'
import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { GroupTree, useFolders, usePlatformFolders } from './ProjectGroups'
import type { Account, Platform, Project, ProjectGroup } from '../types'
import {
  Archive,
  CalendarClock,
  KeyRound,
  Star,
  Library,
  Layers3,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Folder,
  FolderPlus,
  Settings2,
  Plus,
  Box,
  Code2,
  Cloud,
  type LucideIcon,
} from 'lucide-react'
import { Btn, Brand, Icon, Modal, cn } from './ui'
import { getExpiryState, formatDate, formatExpiryCountdown } from '../utils'
import { ProjectAvatar } from './ProjectAvatar'
import type { Target } from './Directory'

export const groups: [string, LucideIcon, string][] = [
  ['所有账号', KeyRound, '#187aed'],
  ['个人收藏', Star, '#ed9a12'],
  ['即将到期', CalendarClock, '#e66d36'],
  ['已过期', Archive, '#858a9c'],
]
export function matches(a: Account, id: number) {
  if (!id) return true
  if (id === 1) return a.favorite
  return getExpiryState(a.expires_at)?.state === (id === 2 ? 'soon' : 'expired')
}
export const sections: [string, LucideIcon][] = [
  ['开发与协作', Code2],
  ['部署与基础设施', Cloud],
  ['应用与服务', Box],
]
export function sectionIndex(name: string) {
  if (
    /github|gitlab|gitee|linear|figma|notion|discord|jira|slack|飞书|语雀|腾讯文档|bitbucket|postman|cursor/i.test(
      name,
    )
  )
    return 0
  if (
    /vercel|cloud|supabase|docker|aws|azure|阿里云|腾讯云|华为云|域名|主机|部署|netlify|railway|render|digitalocean|宝塔/i.test(
      name,
    )
  )
    return 1
  return 2
}
export type Page = 'group' | 'projects' | 'platforms' | 'platform' | 'project'
export type Data = {
  accounts: Account[]
  platforms: Platform[]
  groups: ProjectGroup[]
  platformGroups: ProjectGroup[]
  projects: Project[]
  statuses: string[]
  sources: string[]
}
type Section = 'project' | 'platform'
type SectionPopup = { kind: Section; anchor: HTMLElement; x: number; y: number }

function SectionMenu({ popup, close, create, manage }: {
  popup: SectionPopup
  close: () => void
  create: () => void
  manage: () => void
}) {
  const { ref, keys, dismiss } = useMenuPosition(popup, close)
  const project = popup.kind === 'project'
  const projectFolders = useFolders()
  const platformFolders = usePlatformFolders()
  const folders = project ? projectFolders : platformFolders
  const name = project ? '项目' : '平台'
  function action(icon: LucideIcon, text: string, run: () => void) {
    return (
      <button type="button" role="menuitem" tabIndex={-1} onClick={() => {
        dismiss()
        run()
      }}>
        <Icon i={icon} size={16} />{text}
      </button>
    )
  }
  return (
    <div ref={ref} className="entryMenu" role="menu" aria-label={name + '操作'}
      onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      {action(Plus, '新建' + name, create)}
      {action(FolderPlus, '新建分组', () => folders.edit({ type: 'edit' }))}
      <hr />
      {action(Settings2, '管理' + name, manage)}
    </div>
  )
}

export function Navigation({
  data,
  page,
  id,
  browse,
  edit,
  manage,
  menuFor,
}: {
  manage: (kind: Section) => void
  menuFor: EntryBindings
  data: Data
  page: Page
  id: number
  browse: (page: Page, id?: number) => void
  edit: (t: Target) => void
}) {
  const folders=useFolders()
  const platformFolders=usePlatformFolders()
  const [popup, show] = useState<SectionPopup | null>(null)
  function sectionMenu(kind: Section) {
    return {
      'aria-keyshortcuts': 'Shift+F10',
      onContextMenu(e: MouseEvent<HTMLElement>) {
        e.preventDefault()
        const anchor = e.currentTarget
        const rect = anchor.getBoundingClientRect()
        const pointer = e.clientX !== 0 || e.clientY !== 0
        show({ kind, anchor, x: pointer ? e.clientX : rect.left + 16, y: pointer ? e.clientY : rect.bottom })
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
        e.preventDefault()
        const anchor = e.target as HTMLElement
        const rect = anchor.getBoundingClientRect()
        show({ kind, anchor, x: rect.left + 16, y: rect.bottom })
      },
    }
  }
  const grouped=!!data.groups.length
  const [fold, toggle] = useState({ project: false, platform: false })
  const [allProjects, expandProjects] = useState(false)
  const urgent = data.projects
    .map((p) => p.expires_at)
    .filter((d): d is number => !!d && getExpiryState(d)?.state !== 'normal')
  const visible = allProjects
    ? data.projects
    : data.projects.filter((p, i) => i < 6 || (page === 'project' && id === p.id))
  function item(
    kind: Page,
    n: number,
    name: string,
    I: LucideIcon,
    count: number,
    pl?: Platform,
    color?: string,
    project?: Project,
  ) {
    const expiresAt = project?.expires_at
    const urgency =
      kind === 'projects' && urgent.length
        ? urgent.some((d) => getExpiryState(d)?.state === 'soon')
          ? 'soon'
          : 'expired'
        : getExpiryState(expiresAt)?.state
    const deadline =
      kind === 'projects' && urgent.length
        ? urgent.length + ' 个项目即将到期或已过期'
        : expiresAt
          ? formatDate(expiresAt) + ' 到期 · ' + formatExpiryCountdown(expiresAt)
          : ''
    const active = kind === page && id === n
    return (
      <button
        key={kind + n}
        data-project={project?.id}
        data-platform={pl?.id}
        {...(kind === 'projects' ? sectionMenu('project') :
          kind === 'platforms' ? sectionMenu('platform') : menuFor(pl ?? project))}
        className={cn('navitem', active && 'selected')}
        aria-current={active ? 'page' : undefined}
        title={deadline ? name + ' · ' + deadline : name}
        onClick={() => browse(kind, n)}
      >
        {project ? <ProjectAvatar project={project} size={18} /> : pl ? (
          <Brand p={pl} size={18} />
        ) : (
          <Icon i={I} style={{ color }} />
        )}
        <span>{name}</span>
        {(urgency === 'soon' || urgency === 'expired') && (
          <span
            className={cn('projectAlert', urgency === 'soon' ? 'wait' : 'bad')}
            aria-label={deadline}
            title={deadline}
          >
            <Icon i={CalendarClock} size={14} />
          </span>
        )}
        <small
          title={
            kind === 'project' ? count + ' 个服务' : kind === 'platform' ? count + ' 个账号' : undefined
          }
        >
          {count}
        </small>
      </button>
    )
  }
  function head(name: string, kind: 'project' | 'platform') {
    return (
      <div className="between groupHead" {...sectionMenu(kind)}>
        <button aria-keyshortcuts="Shift+F10" aria-expanded={!fold[kind]} onClick={() => toggle({ ...fold, [kind]: !fold[kind] })}>
          <h5>{name}</h5>
          <Icon i={fold[kind] ? ChevronRight : ChevronDown} size={13} />
        </button>
        <Btn label={'添加' + name + '或分组'} aria-haspopup="menu" i={Plus} size={16} onClick={e => (kind === 'project' ? folders : platformFolders).menu(e)}/>
      </div>
    )
  }
  return (
    <>
      {popup && <SectionMenu popup={popup} close={() => show(null)}
        create={() => edit({ kind: popup.kind })} manage={() => manage(popup.kind)} />}
      {groups.map(([name, I, color], i) =>
        item('group', i, name, I, data.accounts.filter((a) => matches(a, i)).length, undefined, color),
      )}
      {head('项目', 'project')}
      {item('projects', 0, '所有项目', Library, data.projects.length)}
      {!fold.project && grouped && <GroupTree actions={folders} side render={list=>list.map(p=>item('project',p.id,p.name,Folder,p.links.length,undefined,undefined,p))}/>}
      {!fold.project && !grouped &&
        visible.map((p) =>
          item(
            'project',
            p.id,
            p.name,
            Folder,
            p.links.length,
            undefined,
            undefined,
            p,
          ),
        )}
      {!fold.project && !grouped &&
        (visible.length < data.projects.length || (allProjects && data.projects.length > 6)) && (
          <button
            className="projectFold"
            onClick={() => expandProjects(!allProjects)}
            aria-expanded={allProjects}
          >
            <Icon i={allProjects ? ChevronUp : ChevronDown} size={14} />
            {allProjects
              ? '收起项目'
              : '展开其余 ' + (data.projects.length - visible.length) + ' 个项目'}
          </button>
        )}
      {head('平台', 'platform')}
      {item('platforms', 0, '所有平台', Layers3, data.platforms.length)}
      {!fold.platform && !!data.platformGroups.length && (
        <GroupTree actions={platformFolders} side render={list =>
          list.map(p => item('platform', p.id, p.name, Layers3, p.account_count, p))} />
      )}
      {!fold.platform && !data.platformGroups.length &&
        data.platforms.map((p) => item('platform', p.id, p.name, Layers3, p.account_count, p))}
    </>
  )
}
export const initial = { status: '', source: '', project: '', platform: '', sort: '', expiry: '' }
export type Filters = typeof initial
export function Filter({
  data,
  filters,
  page,
  apply,
  close,
}: {
  data: Data
  filters: Filters
  page: Page
  apply: (f: Filters) => void
  close: () => void
}) {
  const [values, set] = useState(filters)
  function field(key: keyof Filters, label: string, pairs: [string, string][], placeholder = '全部') {
    return (
      <label>
        {label}
        <select value={values[key]} onChange={(e) => set({ ...values, [key]: e.target.value })}>
          <option value="">{placeholder}</option>
          {pairs.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <Modal
      title="筛选与排序"
      close={close}
      actions={
        <>
          <Btn onClick={() => set(initial)}>重置</Btn>
          <span className="spacer" />
          <Btn onClick={close}>取消</Btn>
          <Btn cls="primary" onClick={() => apply(values)}>
            应用
          </Btn>
        </>
      }
    >
      <div className="formgrid">
        {page !== 'platform' &&
          field(
            'platform',
            '平台',
            data.platforms.map((p) => [String(p.id), p.name]),
          )}
        {page !== 'project' &&
          field('project', '关联项目', [
            ['none', '未关联项目'],
            ...data.projects.map((p): [string, string] => [String(p.id), p.name]),
          ])}
        {field(
          'status',
          '状态',
          data.statuses.map((s) => [s, s]),
        )}
        {field(
          'source',
          '来源',
          data.sources.map((s) => [s, s]),
        )}
        {field('expiry', '到期时间', [
          ['soon', '七天内到期'],
          ['expired', '已过期'],
          ['normal', '七天后到期'],
          ['none', '未设置'],
        ])}
        {field(
          'sort',
          '显示方式',
          [
            ['platform', '按平台分组'],
            ['manual', '手动排序（不分组）'],
            ['recent', '最近更新'],
            ['expiry', '到期日优先'],
            ['account', '账号名称'],
          ],
          '默认分类',
        )}
      </div>
    </Modal>
  )
}
