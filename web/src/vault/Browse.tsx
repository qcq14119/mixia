import { useState } from 'react'
import type { Account, Platform, Project } from '../types'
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
  FolderOpen,
  Plus,
  Box,
  Code2,
  Cloud,
  type LucideIcon,
} from 'lucide-react'
import { Btn, Brand, Icon, Modal, cn } from './ui'
import { getExpiryState, formatDate, formatExpiryCountdown } from '../utils'
import { projectIcon, type Target } from './Directory'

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
  projects: Project[]
  statuses: string[]
  sources: string[]
}
export function Navigation({
  data,
  page,
  id,
  browse,
  edit,
}: {
  data: Data
  page: Page
  id: number
  browse: (page: Page, id?: number) => void
  edit: (t: Target) => void
}) {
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
    expiresAt?: number | null,
  ) {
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
        className={cn('navitem', active && 'selected')}
        aria-current={active ? 'page' : undefined}
        title={deadline ? name + ' · ' + deadline : name}
        onClick={() => browse(kind, n)}
      >
        {pl ? <Brand p={pl} size={18} /> : <Icon i={I} style={{ color }} />}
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
      <div className="between groupHead">
        <button aria-expanded={!fold[kind]} onClick={() => toggle({ ...fold, [kind]: !fold[kind] })}>
          <h5>{name}</h5>
          <Icon i={fold[kind] ? ChevronRight : ChevronDown} size={13} />
        </button>
        <Btn label={'新建' + name} i={Plus} size={16} onClick={() => edit({ kind })} />
      </div>
    )
  }
  return (
    <>
      {groups.map(([name, I, color], i) =>
        item('group', i, name, I, data.accounts.filter((a) => matches(a, i)).length, undefined, color),
      )}
      {head('项目', 'project')}
      {item('projects', 0, '所有项目', Library, data.projects.length)}
      {!fold.project &&
        visible.map((p) =>
          item(
            'project',
            p.id,
            p.name,
            page === 'project' && p.id === id ? FolderOpen : projectIcon(data.projects.indexOf(p)),
            p.links.length,
            undefined,
            undefined,
            p.expires_at,
          ),
        )}
      {!fold.project &&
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
      {!fold.platform &&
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
