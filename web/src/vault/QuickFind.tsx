import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Copy, FolderOpen, KeyRound, MoreHorizontal, Pencil, Search, X } from 'lucide-react'
import type { Account, Project, Platform, Service } from '../types'
import { useToast } from '../Toast'
import { copyText } from '../utils'
import { api } from '../api'
import type { Data } from './Browse'
import { Brand, Btn, Icon, Modal, Visit, serviceAddresses, triggerDirectoryOpen } from './ui'
import { ProjectAvatar } from './ProjectAvatar'
import './quickFind.css'

const kinds = ['全部', '项目', '服务', '平台', '账号'] as const
type Hit = { title: string; note: string; text: string } & (
  | { kind: '项目'; p: Project }
  | { kind: '服务'; p: Project; s: Service }
  | { kind: '平台'; platform: Platform }
  | { kind: '账号'; platform: Platform; a: Account }
)

export function fieldText(p: Project) {
  return (p.fields ?? [])
    .filter((f) => f.type !== 'secret')
    .map((f) => f.name + ' ' + f.value)
    .join(' ')
}
function matchingAddress(s: Service, q: string) {
  return Math.max(
    0,
    serviceAddresses(s).findIndex((url, i) =>
      q.split(/\s+/).some((word) => [url, s.urlLabels?.[i]].join(' ').toLowerCase().includes(word)),
    ),
  )
}
function description(entry: Hit, q: string) {
  if (entry.kind === '服务') {
    const i = matchingAddress(entry.s, q)
    return [entry.p.name, entry.s.urlLabels?.[i], serviceAddresses(entry.s)[i]].filter(Boolean).join(' · ')
  }
  if (q && entry.kind === '项目') {
    const field = entry.p.fields?.find(
      (f) => f.type !== 'secret' && (f.name + ' ' + f.value).toLowerCase().includes(q),
    )
    if (field) return field.name + ' · ' + field.value
    if (entry.p.directory?.toLowerCase().includes(q)) return entry.p.directory
  }
  return entry.note
}
function indexData({ projects, platforms, accounts, groups, platformGroups }: Data) {
  const platformFolders = new Map(platformGroups.map(g=>[g.id,g.name]))
  const folders = new Map(groups.map(g=>[g.id,g.name]))
  const items: Hit[] = []
  for (const p of projects) {
    items.push({
      kind: '项目',
      p,
      title: p.name,
      note: p.description || p.directory || p.links.length + ' 个服务',
      text: [p.directory, p.description, fieldText(p), folders.get(p.group_id ?? 0)].join(' '),
    })
  }
  for (const p of projects)
    for (const s of p.links) {
      items.push({
        kind: '服务',
        p,
        s,
        title: s.label,
        note: p.name + ' · ' + s.url,
        text: [s.account, s.note, s.location, s.kind, ...serviceAddresses(s), ...(s.urlLabels || [])].join(
          ' ',
        ),
      })
    }
  const platformsById = new Map(platforms.map((p) => [p.id, p]))
  for (const platform of platforms) {
    items.push({
      kind: '平台',
      platform,
      title: platform.name,
      note: platform.description || platform.url || platform.account_count + ' 个账号',
      text: [platform.url, platform.description, platformFolders.get(platform.group_id ?? 0)].join(' '),
    })
  }
  for (const a of accounts) {
    const platform = platformsById.get(a.platform_id)
    if (platform)
      items.push({
        kind: '账号',
        platform,
        a,
        title: a.account || platform.name,
        note: [platform.name, a.purpose, a.note].filter(Boolean).join(' · '),
        text: [a.status, a.phone, a.source, a.recovery_email].join(' '),
      })
  }
  return items
}

export function QuickFind({
  data,
  close,
  select,
}: {
  data: Data
  close: () => void
  select: (entry: Hit, editing?: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [kind, filter] = useState<(typeof kinds)[number]>('全部')
  const [index, focus] = useState(0)
  const toast = useToast()
  const entries = useMemo(() => indexData(data), [data])
  const q = query.trim().toLowerCase()
  const results = useMemo(() => {
    const words = q.split(/\s+/)
    return entries
      .flatMap((entry) => {
        if (kind !== '全部' && entry.kind !== kind) return []
        const name = entry.title.toLowerCase()
        const text = [name, entry.note, entry.text].join(' ').toLowerCase()
        if (!words.every((w) => text.includes(w))) return []
        return [{ entry, rank: name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3 }]
      })
      .sort((a, b) => a.rank - b.rank)
      .map((r) => r.entry)
  }, [entries, q, kind])
  const current = results[index]
  useLayoutEffect(() => {
    body.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, q, kind])
  async function copy(v: string | Promise<string>) {
    try {
      if (await copyText(await v)) toast.success('已复制')
      else toast.error('无法写入剪贴板')
    } catch {
      toast.error('读取失败，请刷新后重试')
    }
  }
  const login = current?.kind === '账号' ? current.a : current?.kind === '服务' ? current.s : null
  const project = current?.kind === '项目' ? current.p : null
  const service = current?.kind === '服务' ? current.s : null
  const addr = service ? matchingAddress(service, q) : 0
  return (
    <Modal title="全局搜索" close={close}>
      <div className="quickFind">
        <div className="quickQuery">
          <Icon i={Search} size={21} />
          <input
            ref={input}
            data-focus
            value={query}
            placeholder="搜索项目、服务、平台或账号"
            aria-label="全局搜索"
            autoComplete="off"
            role="combobox"
            aria-expanded="true"
            aria-controls="quick-list"
            aria-activedescendant={current ? 'hit-' + index : undefined}
            onChange={(e) => {
              setQuery(e.target.value)
              focus(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                focus((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
              }
              if (e.key === 'Enter' && current) {
                e.preventDefault()
                select(current)
              }
            }}
          />
          <Btn i={X} label="关闭全局搜索" onClick={close} />
        </div>
        <div className="quickKinds">
          {kinds.map((k) => (
            <button
              key={k}
              aria-pressed={k === kind}
              onClick={() => {
                filter(k)
                focus(0)
                input.current?.focus()
              }}
            >
              {k}
            </button>
          ))}
          <small>{results.length} 项</small>
        </div>
        <div id="quick-list" className="scroll quickList" role="listbox" aria-label="搜索结果" ref={body}>
          {results.map((entry, i) => (
            <div key={i} className="quickRow" data-active={index === i}>
              <button
                tabIndex={-1}
                id={'hit-' + i}
                role="option"
                aria-selected={index === i}
                onClick={() => select(entry)}
              >
                {'platform' in entry ? (
                  <Brand p={entry.platform} size={32} />
                ) : (
                  <ProjectAvatar project={entry.p} size={32} />
                )}
                <span>
                  <b className="truncate">{entry.title}</b>
                  <small className="truncate">{description(entry, q)}</small>
                </span>
                <small>{entry.kind}</small>
              </button>
              <Btn
                i={MoreHorizontal}
                label={'选择操作 · ' + entry.title}
                onClick={() => {
                  focus(i)
                  input.current?.focus()
                }}
              />
            </div>
          ))}
          {!results.length && <p>没有匹配项，试试名称、说明或地址</p>}
        </div>
        <div className="quickBar">
          <small>↑ ↓ 选择　↵ 打开</small>
          {current && (
            <Btn i={Pencil} onClick={() => select(current, true)}>
              编辑
            </Btn>
          )}
          {project?.directory && (
            <Btn
              i={FolderOpen}
              onClick={() => triggerDirectoryOpen(project, 'project', project.directory!, toast)}
            >
              打开目录
            </Btn>
          )}
          {current?.kind === '平台' && current.platform.url && (
            <Visit label="打开网址" url={current.platform.url} />
          )}
          {current?.kind === '服务' && service && (
            <Visit
              label={service.urlLabels?.[addr] || '打开地址'}
              url={serviceAddresses(service)[addr]}
              index={service.index}
              addrIndex={addr}
              project={current.p}
            />
          )}
          {login?.account && (
            <Btn i={Copy} onClick={() => copy(login.account!)}>
              复制账号
            </Btn>
          )}
          {current?.kind === '账号' && current.a.password && (
            <Btn i={KeyRound} onClick={() => copy(current.a.password!)}>
              复制密码
            </Btn>
          )}
          {current?.kind === '服务' && current.s.has_password && (
            <Btn
              i={KeyRound}
              onClick={() => copy(api.servicePassword(current.p, current.s.index).then((r) => r.password))}
            >
              复制密码
            </Btn>
          )}
        </div>
      </div>
    </Modal>
  )
}
