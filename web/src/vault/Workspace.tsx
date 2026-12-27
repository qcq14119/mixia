import { useCallback, useEffect, useRef, useState, useMemo, useDeferredValue } from 'react'
import {
  CalendarClock,
  KeyRound,
  Link2,
  LockKeyhole,
  Settings,
  Settings2,
  Ellipsis,
  PanelLeft, Command,
  Search,
  X,
  SlidersHorizontal,
  ListChecks,
  Plus,
  FolderOpen, FolderPlus,
  Layers3,
  Folder,
  Trash2,
  Download,
  Upload,
  ImagePlus,
  Sun,
  Moon,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react'
import { api, desktop } from '../api'
import { useToast } from '../Toast'
import { ProjectAccounts } from './ProjectAccounts'
import { ServiceList, ServicePanel } from './Services'
import type { Account, Service } from '../types'
import { getExpiryState } from '../utils'
import AccountForm from '../components/AccountForm'
import ImportDialog from '../components/ImportDialog'
import ExportDialog from '../components/ExportDialog'
import PlatformManager from '../components/PlatformManager'
import { Btn, Icon, Modal, cn, serviceAddresses } from './ui'
import { useAccountSort } from './useAccountSort'
import { useEntryMenu } from './EntryMenu'
import { Description } from './Description'
import { PlatformEditor } from './PlatformEditor'
import { ProjectEditor, Sites, linksFor, DirectoryRow, type Target, type Entry } from './Directory'
import { Row, Detail } from './Account'
import {
  Navigation,
  groups,
  sections,
  sectionIndex,
  initial,
  matches,
  Filter,
  type Page,
  type Data,
} from './Browse'
import { TrashPanel, useUndo } from './TrashPanel'
import {FolderContents,GroupTree,ProjectGroups,PlatformGroups,useEntryGroups} from './ProjectGroups'
import { ProjectManager } from './ProjectManager'
import { QuickFind, fieldText } from './QuickFind'
import { ProjectFields } from './ProjectFields'
import { ProjectDirectory } from './ProjectDirectory'
import { ProjectDeadline } from './ProjectExpiry'
import { Banner } from './Banner'
import { SettingsPanel } from './SettingsPanel'
import { useUpdateNotice } from './updates'

type Panel =
  | 'find'
  | 'link-account'
  | 'service'
  | 'nav'
  | 'menu'
  | 'settings'
  | 'cover'
  | 'manager'
  | 'projects-manager'
  | 'trash'
  | 'filter'
  | 'address'
  | 'assign'
  | 'edit'
  | 'export'
  | 'import'
  | 'delete'
  | 'detail'
  | null
const collapseKey = 'account-manager:group-collapsed'
function loadFolds(): number[] {
  try {
    const ids = JSON.parse(localStorage.getItem(collapseKey) || '[]')
    if (Array.isArray(ids)) return ids
  } catch {}
  return []
}
function searchable(x: Entry) {
  return [x.name, 'links' in x ? [x.directory,fieldText(x)].join(' ') : '', ...linksFor(x).flatMap((l) => [l.label, ...(l.urlLabels ?? []), ...serviceAddresses(l)])]
    .join(' ')
    .toLowerCase()
}
export default function Workspace({
  lock,
  passwordChanged,
}: {
  lock: () => void
  passwordChanged: () => void
}) {
  const toast = useToast()
  const [data, setData] = useState<Data>({
    accounts: [],
    groups: [],
    platformGroups: [],
    projects: [],
    platforms: [],
    statuses: [],
    sources: [],
  })
  const [phase, state] = useState<'loading' | 'error' | 'ready'>('loading')
  const sequence = useRef(0)
  const load = useCallback(async () => {
    const n = ++sequence.current
    try {
      const [{ accounts }, { projects,groups:folders }, { platforms, groups:platformGroups }, { statuses }, { sources }] = await Promise.all([
        api.listAccounts({}),
        api.listProjects(),
        api.listPlatforms(),
        api.getStatuses(),
        api.getSources(),
      ])
      if (n === sequence.current) {
        setData({ accounts, projects, groups:folders, platforms, platformGroups, statuses, sources })
        state('ready')
      }
    } catch {
      if (n === sequence.current) state('error')
    }
  }, [])
  useEffect(() => {
    void load()
    return () => {
      sequence.current++
    }
  }, [load])
  const notice=useUndo(load)
  const [linked, linkView] = useState(false)
  const [service, setService] = useState<{ item?: Service; editing: boolean }>({ editing: false })
  const [page, route] = useState<Page>('group'),
    [id, select] = useState(0)
  const [newPlatform, setNewPlatform] = useState<{ created?: (id: number) => void } | null>(null)
  const [panel, open] = useState<Panel>(null),
    [target, setTarget] = useState<Target>({ kind: 'project' })
  const updates = useUpdateNotice()
  const hasUpdate = !!updates?.version
  const [dark, theme] = useState(() => {
    try {
      return localStorage.getItem('am:theme') === 'dark'
    } catch {
      return false
    }
  })
  const [editing, setEditing] = useState<Account | null>(null),
    [detailId, detail] = useState<number | null>(null)
  const [q, query] = useState(''),
    [filters, apply] = useState(initial),
    [folded, fold] = useState(loadFolds)
  const [flat, rememberFlat] = useState(() => {
    try { return localStorage.getItem('am:flat-accounts') === '1' } catch { return false }
  })
  const allAccounts = page === 'group' && id === 0
  const ungrouped = allAccounts && flat && !filters.sort
  const [mode, multi] = useState(false),
    [selection, choose] = useState<number[]>([]),
    [dest, setDest] = useState('')
  const [pending, busy] = useState(false),
    [failure, warn] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const { accounts, platforms, projects } = data
  const { pls, prs, counts, terms } = useMemo(() => {
    const pls = new Map(platforms.map((p) => [p.id, p])),
      prs = new Map(projects.map((p) => [p.id, p]))
    const counts = new Map<number, number>()
    const sites = new Map(platforms.map((p) => [p.id, searchable(p)])),
      books = new Map(projects.map((p) => [p.id, searchable(p)]))
    const terms = new Map<number, string>()
    for (const a of accounts) {
      for (const pid of a.project_ids) counts.set(pid, (counts.get(pid) || 0) + 1)
      terms.set(
        a.id,
        [
          a.account,
          a.recovery_email,
          a.phone,
          a.purpose,
          a.note,
          a.status,
          a.source,
          sites.get(a.platform_id),
          ...a.project_ids.map((pid) => books.get(pid)),
        ]
          .join(' ')
          .toLowerCase(),
      )
    }
    return { pls, prs, counts, terms }
  }, [data])
  const pl = page === 'platform' ? pls.get(id) : undefined,
    pr = page === 'project' ? prs.get(id) : undefined
  const serviceView = !!pr && !linked
  const group = page === 'group' ? id : 0
  const directory = page === 'platforms' || page === 'projects',
    kind = page === 'platforms' ? 'platform' : 'project'
  const noun = page === 'platforms' ? '平台' : '项目'
  const directoryGroups = page === 'platforms' ? data.platformGroups : data.groups
  const folder = directory ? directoryGroups.find(g => g.id === id) : undefined
  const title = directory ? folder?.name ?? '所有' + noun : pr?.name || pl?.name || groups[group][0]
  const category = pr
    ? '项目档案'
    : pl
      ? '平台档案'
      : page === 'platforms'
        ? '平台目录'
        : directory
          ? '项目档案'
          : '账号资料库'
  const filtered = Object.values(filters).some(Boolean)
  const text = useDeferredValue(q.trim().toLowerCase())
  const filteredExceptSort = Object.entries(filters).some(([key, v]) => key !== 'sort' && v)
  // Description matches are navigation results, not accounts eligible for bulk actions.
  const globalSearch = page === 'group' && !group && !mode && !filteredExceptSort && !!text
  const described = (entry: Entry) => !!entry.description?.toLowerCase().includes(text)
  const matchedProjects = globalSearch ? projects.filter(described) : []
  const matchedPlatforms = globalSearch ? platforms.filter(described) : []
  const matchesDescription = matchedProjects.length + matchedPlatforms.length
  const items: Entry[] = directory
    ? (page === 'projects' ? projects : platforms).filter((x) =>
        (!folder || x.group_id === folder.id) &&
        (searchable(x).includes(text) || described(x) ||
          (!folder && directoryGroups.some(g => g.id === x.group_id && g.name.toLowerCase().includes(text)))))
    : []
  const rows = useMemo(() => {
    if (directory) return []
    const result = accounts.filter((a) => {
      if (!pls.has(a.platform_id) || !matches(a, group)) return false
      if ((pl && pl.id !== a.platform_id) || (pr && !a.project_ids.includes(pr.id))) return false
      if (
        (filters.platform && +filters.platform !== a.platform_id) ||
        (filters.project &&
          (filters.project === 'none'
            ? a.project_ids.length > 0
            : !a.project_ids.includes(Number(filters.project))))
      )
        return false
      if (
        (filters.status && filters.status !== a.status) ||
        (filters.source && filters.source !== a.source)
      )
        return false
      if (filters.expiry && filters.expiry !== (getExpiryState(a.expires_at)?.state || 'none'))
        return false
      return !text || terms.get(a.id)?.includes(text)
    })
    if (filters.sort === 'recent')
      result.sort((a, b) => b.updated_at - a.updated_at || b.id - a.id)
    if (filters.sort === 'expiry')
      result.sort((a, b) => (a.expires_at ?? Infinity) - (b.expires_at ?? Infinity))
    if (filters.sort === 'account')
      result.sort((a, b) => (a.account || '').localeCompare(b.account || '', 'zh-CN'))
    return result
  }, [accounts, pl, pr, terms, pls, group, directory, text, filters])
  const showAccountOrder = useCallback((previous: Account[], order: number[]) => {
    const byId = new Map(previous.map(a => [a.id, a]))
    setData(current => current.accounts === previous
      ? { ...current, accounts: order.map(id => byId.get(id)!) }
      : current)
  }, [])
  useAccountSort(scroll, accounts,
    !mode && !panel && !directory && !serviceView && !q && !text && !filteredExceptSort &&
    ['', 'platform', 'manual'].includes(filters.sort), showAccountOrder, load)
  const selected = new Set(selection),
    ids = rows.filter((a) => selected.has(a.id)).map((a) => a.id)
  const a = accounts.find((a) => a.id === detailId)
  const summary = directory
    ? items.length +
      ' 个' +
      noun +
      '　·　' +
      items.reduce((n, x) => n + linksFor(x).length, 0) +
      (page === 'projects' ? ' 个服务' : ' 个网址')
    : pr
      ? pr.links.length +
        ' 个服务' +
        (counts.get(pr.id) ? '　·　' + counts.get(pr.id) + ' 个关联账号' : '')
      : pl
        ? rows.length + ' 个账号'
        : matchesDescription
          ? rows.length + ' 个匹配账号　·　' + matchesDescription + ' 条匹配说明'
          : rows.length + ' 个账号　·　' + new Set(rows.map((a) => a.platform_id)).size + ' 个平台'
  function servicePanel(item?: Service, editing = false) {
    setService({ item, editing })
    open('service')
  }
  function switchProjectTab(value: boolean) {
    linkView(value)
    query('')
    apply(initial)
    clearSelection()
  }
  function clearSelection() {
    multi(false)
    choose([])
  }
  function close() {
    open(null)
    warn('')
    detail(null)
    setService({ editing: false })
    setEditing(null)
    setNewPlatform(null)
    setTarget({ kind: 'project' })
  }
  function browse(p: Page, n = 0) {
    close()
    linkView(false)
    route(p)
    select(n)
    clearSelection()
    query('')
    apply(initial)
  }
  useEffect(() => {
    if (phase === 'ready' && ((page === 'platform' && !pl) || (page === 'project' && !pr))) {
      route(page === 'platform' ? 'platforms' : 'projects')
      select(0)
      clearSelection()
      query('')
      apply(initial)
    }
  }, [phase, page, pl, pr])
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
  }, [page, id, filters, text])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (panel || document.querySelector('dialog[open]')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open('find')
      }
      if (e.key === 'Escape') {
        if (mode) clearSelection()
        else query('')
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [panel, mode])
  useEffect(()=>{
    if(phase==='ready' && directory && id && !folder) select(0)
  },[phase,directory,id,folder])
  function edit(t: Target) {
    setTarget(directory && t.kind===kind && !t.entry?{...t,groupId:t.groupId??folder?.id}:t)
    open('address')
  }
  function add(item: Account | null = null) {
    setEditing(item)
    open('edit')
  }
  const projectFolders = useEntryGroups({
    kind: 'project', groups: data.groups, entries: projects, current: page === 'projects' ? folder : undefined, load,
    open: n => browse('projects', n), create: n => edit({ kind: 'project', groupId: n })
  })
  const platformFolders = useEntryGroups({
    kind: 'platform', groups: data.platformGroups, entries: platforms, current: page === 'platforms' ? folder : undefined, load,
    open: n => browse('platforms', n), create: n => edit({ kind: 'platform', groupId: n })
  })
  const folderActions = page === 'platforms' ? platformFolders.actions : projectFolders.actions
  const { menuFor, menu } = useEntryMenu((entry, action) => {
    const kind = 'links' in entry ? 'project' : 'platform'
    if (action === 'move') return (kind === 'project' ? projectFolders : platformFolders).actions.edit({ type: 'move', entry })
    if (action === 'edit') return edit({ kind, entry })
    browse(kind, entry.id)
    if (action === 'add') {
      if (kind === 'project') servicePanel(undefined, true)
      else add()
    } else if (action === 'import') open('import')
    else if (action === 'accounts' || action === 'link') {
      linkView(true)
      if (action === 'link') open('link-account')
    }
  },data.groups.length>0,data.platformGroups.length>0)
  function toggleGroup(n: number) {
    const next = folded.includes(n) ? folded.filter((x) => x !== n) : [...folded, n]
    fold(next)
    try {
      localStorage.setItem(collapseKey, JSON.stringify(next))
    } catch {}
  }
  async function mutate(fn: () => Promise<unknown>, message: string, stay = false) {
    if (pending) return
    busy(true)
    warn('')
    try {
      await fn()
      if (!stay) {
        clearSelection()
        close()
      }
      if(message) toast.success(message)
      await load()
    } catch (e) {
      const msg = e instanceof Error ? e.message : '操作失败'
      warn(msg)
      toast.error(msg)
    } finally {
      busy(false)
    }
  }
  function openAccount(item: Account) {
    if (mode) choose(selected.has(item.id) ? ids.filter((x) => x !== item.id) : [...ids, item.id])
    else {
      detail(item.id)
      open('detail')
    }
  }
  function renderGroup(name: string, I: LucideIcon, list: (Account | Entry)[], pid?: number) {
    if (!list.length) return null
    const canFold = pid !== undefined && !mode && !filteredExceptSort && !text
    const collapsed = canFold && folded.includes(pid)
    const heading = (
      <>
        <Icon i={I} />
        {name}
        <small>{list.length}</small>
      </>
    )
    return (
      <section key={pid ?? name} className={directory ? 'bookIndex' : ''}>
        {!directory && (
          <h3>
            {canFold ? (
              <button onClick={() => toggleGroup(pid)} aria-expanded={!collapsed} className="inline">
                {heading}
                <Icon i={collapsed ? ChevronRight : ChevronDown} size={14} />
              </button>
            ) : (
              heading
            )}
          </h3>
        )}
        {!collapsed && (
          <div className="folioGroup">
            {list.map((x) =>
              'platform_id' in x ? (
                <Row
                  key={x.id}
                  a={x}
                  pl={pls.get(x.platform_id)!}
                  pr={prs.get(x.project_ids[0])}
                  open={() => openAccount(x)}
                  mode={mode}
                  selected={selected.has(x.id)}
                  hideProject={!!pr}
                />
              ) : (
                <DirectoryRow
                  menuFor={menuFor}
                  entry={x}
                  query={text}
                  key={x.id}
                  count={'url' in x ? x.account_count : counts.get(x.id) || 0}
                  open={() => browse('links' in x ? 'project' : 'platform', x.id)}
                  edit={edit}
                />
              ),
            )}
          </div>
        )}
      </section>
    )
  }
  function content() {
    if (phase !== 'ready')
      return (
        <div className="empty" role="status">
          {phase === 'error' ? (
            <Btn i={RefreshCw} onClick={() => load()}>
              加载失败，点击重试
            </Btn>
          ) : (
            '正在加载…'
          )}
        </div>
      )
    if (pr && !rows.length && !q && !filtered) {
      return (
        <div className="empty">
          <Icon i={KeyRound} size={30} />
          <h3>还没有关联账号</h3>
          <p>同一个平台账号可以关联多个项目，登录信息只需维护一份。</p>
          <div className="linkOptions">
            <Btn i={Link2} cls="primary" onClick={() => open('link-account')}>
              关联已有账号
            </Btn>
            <Btn i={Plus} cls="outline" onClick={() => add()}>
              新增平台账号
            </Btn>
          </div>
        </div>
      )
    }
    if (matchesDescription && !rows.length) return null
    if(directory && directoryGroups.length && !folder && (items.length || !text))
      return <GroupTree<Entry> actions={folderActions} query={text} matching={new Set(items.map(x=>x.id))} render={(list,name)=>renderGroup(name,Folder,list)}/>
    if (!(directory ? items : rows).length) {
      const reset = q || filtered
      return (
        <div className="empty">
          <Icon i={reset ? Search : FolderOpen} size={30} />
          <h3>
            {reset
              ? '没有匹配的结果'
              : directory
                ? '还没有' + noun
                : group
                  ? '暂无符合条件的账号'
                  : pl || pr
                    ? '还没有关联账号'
                    : '还没有账号'}
          </h3>
          <Btn
            cls="outline"
            onClick={() =>
              reset
                ? (query(''), apply(initial))
                : directory
                  ? edit({ kind })
                  : group
                    ? browse('group')
                    : add()
            }
          >
            {reset ? '清空条件' : directory ? '新建' + noun : group ? '所有账号' : '新增账号'}
          </Btn>
        </div>
      )
    }
    if (folder) return <FolderContents actions={folderActions} id={folder.id} disabled={!!text}>{renderGroup(folder.name,Folder,items)}</FolderContents>
    if (directory) return renderGroup(noun+'目录', page==='projects'?Folder:Layers3, items)
    if (!directory && filters.sort === 'platform' && !pl) {
      const map = new Map<number, Account[]>()
      for (const a of rows) {
        const list = map.get(a.platform_id) ?? []
        list.push(a)
        map.set(a.platform_id, list)
      }
      return platforms.map((p) => renderGroup(p.name, Layers3, map.get(p.id) || [], p.id))
    }
    if (ungrouped || filters.sort === 'manual')
      return renderGroup(pl || pr ? '关联账号' : '账号列表', Layers3, rows)
    if (!directory && (pl || filters.sort))
      return renderGroup(pl ? '关联账号' : '排序结果', Layers3, rows)
    return sections.map(([name, I], index) =>
      renderGroup(
        name,
        I,
        rows.filter((a) => sectionIndex(pls.get(a.platform_id)!.name) === index),
      ),
    )
  }
  const nav = (
    <Navigation menuFor={menuFor} data={data} id={id} page={page} edit={edit} browse={browse}
      manage={(kind) => open(kind === 'project' ? 'projects-manager' : 'manager')} />
  )
  const more = (
    <div className="sideFoot">
      <Btn i={Settings2} onClick={() => open('manager')}>
        管理平台
      </Btn>
      <Btn label="更多操作" i={Ellipsis} onClick={() => open('menu')} />
    </div>
  )
  const onNewPlatform = (created: (id: number) => void) => setNewPlatform({ created })
  const formProps = {
    onNewPlatform,
    platforms,
    projects,
    defaultProjectId: pr?.id ?? null,
    defaultPlatformId: pl?.id ?? null,
    statuses: data.statuses,
    sources: data.sources,
    onSourcesChanged: load,
    onStatusesChanged: load,
    onClose: close,
  }
  const legacy = panel === 'edit' || panel === 'export' || panel === 'import'
  const back = () => {
    if (a) {
      warn('')
      open('detail')
    } else close()
  }
  const scoped = !directory && !!(group || pr || q || filtered)
  return (
    <ProjectGroups.Provider value={projectFolders.actions}>
    <PlatformGroups.Provider value={platformFolders.actions}>
      <div className="vault h-full" {...(legacy && !newPlatform ? { inert: '' } : {})}>
        <div className={cn('app E', dark && 'dark')}>
          <div className="native fusion">
            <aside className="side">
              <div className="between sideTop">
                <button
                  type="button"
                  className="heading"
                  aria-label="密匣设置"
                  aria-haspopup="dialog"
                  title={hasUpdate ? '有新版本，打开设置查看' : '打开设置'}
                  aria-description={hasUpdate ? '有新版本可用' : undefined}
                  onClick={() => open('settings')}
                >
                  <span className="settingsAvatar">
                    <img src="/dt.ico" width="34" height="34" alt="" draggable={false} />
                    {hasUpdate && <span className="updateDot" />}
                  </span>
                  <strong>密匣</strong>
                </button>
                <Btn label="锁定" i={LockKeyhole} onClick={lock} />
              </div>
              <div className="sideScroll">{nav}</div>
              {more}
            </aside>
            <section className="folio">
              <div className="folioTop">
                <Btn i={PanelLeft} cls="navToggle" label="分类导航" onClick={() => open('nav')} />
                <div className="searchbox">
                  <Icon i={Search} size={16} />
                  <input
                    type="search"
                    value={q}
                    aria-label={serviceView ? '搜索服务' : directory ? '搜索' + noun : '搜索账号'}
                    placeholder={
                      serviceView
                        ? '搜索服务、地址、部署位置或账号'
                        : directory
                          ? '搜索' + noun + (!folder && directoryGroups.length ? '、分组' : '') + '、说明或地址'
                          : page === 'group' && !group && !mode && !filteredExceptSort
                            ? '搜索账号、平台、项目、说明或地址'
                            : '搜索账号、平台、项目或地址'
                    }
                    onChange={(e) => {
                      query(e.target.value)
                      choose([])
                    }}
                  />
                  {q ? (
                    <Btn
                      label="清空搜索"
                      i={X}
                      onClick={() => {
                        query('')
                        choose([])
                      }}
                    />
                  ) : null}
                  <button className="findLauncher" title="全局搜索 (Ctrl + K)" aria-label="全局搜索" onClick={() => open('find')}>
                    <kbd>Ctrl K</kbd><Icon i={Command} size={17} />
                  </button>
                </div>
                <div className="toolset">
                  {serviceView && pr ? (
                    <>
                      <Btn
                        i={Settings2}
                        label="编辑项目"
                        title="编辑"
                        onClick={() => edit({ kind: 'project', entry: pr })}
                      />
                      <Btn i={Plus} cls="primary" onClick={() => servicePanel()}>
                        新增服务
                      </Btn>
                    </>
                  ) : directory ? (
                    <>
                      <Btn label={folder?'分组操作':'新建分组'} i={folder?Ellipsis:FolderPlus} onClick={e=>folder?folderActions.menu(e,folder):folderActions.edit({type:'edit'})}/>
                      <Btn label={'管理'+noun} i={Settings2} onClick={() => open(page==='platforms'?'manager':'projects-manager')} />
                      <Btn cls="primary" i={Plus} onClick={() => edit({ kind })}>
                        新建{noun}
                      </Btn>
                    </>
                  ) : (
                    <>
                      <Btn
                        label="筛选与排序"
                        i={SlidersHorizontal}
                        active={filtered}
                        onClick={() => open('filter')}
                      />
                      <Btn
                        label="多选"
                        i={ListChecks}
                        active={mode}
                        onClick={() => {
                          multi(!mode)
                          choose([])
                        }}
                      />
                      <Btn label="更多操作" i={Ellipsis} onClick={() => open('menu')} />
                      <Btn
                        i={Upload}
                        label="导入账号"
                        cls="importAccounts"
                        onClick={() => open('import')}
                      >
                        <span>导入账号</span>
                      </Btn>
                      {pr ? (
                        <Btn
                          label="关联已有账号"
                          cls="primary new"
                          i={Link2}
                          onClick={() => open('link-account')}
                        >
                          <span>关联已有账号</span>
                        </Btn>
                      ) : (
                        <Btn label="新增账号" cls="primary new" i={Plus} onClick={() => add()}>
                          <span>新增账号</span>
                        </Btn>
                      )}
                    </>
                  )}
                </div>
              </div>
              {mode && (
                <div className="batch">
                  <Btn onClick={() => choose(ids.length === rows.length ? [] : rows.map((x) => x.id))}>
                    {ids.length && ids.length === rows.length ? '取消全选' : '全选'}
                  </Btn>
                  <span>已选 {ids.length}</span>
                  <span className="spacer" />
                  <Btn
                    i={Folder}
                    disabled={!ids.length}
                    onClick={() => {
                      setDest('')
                      open('assign')
                    }}
                  >
                    关联项目
                  </Btn>
                  <Btn i={Download} disabled={!ids.length} onClick={() => open('export')}>
                    导出
                  </Btn>
                  {pr ? (
                    <Btn
                      disabled={!ids.length || pending}
                      onClick={() =>
                        mutate(
                          () => api.assignProject(ids, pr.id, 'remove'),
                          '已解除当前项目关联，平台账号已保留',
                        )
                      }
                    >
                      解除关联
                    </Btn>
                  ) : (
                    <Btn i={Trash2} cls="danger" disabled={!ids.length} onClick={() => open('delete')}>
                      删除
                    </Btn>
                  )}
                  <Btn i={X} label="退出多选" onClick={clearSelection} />
                </div>
              )}
              <div className="scroll folioScroll" ref={scroll}>
                <div className="paper">
                  <Banner
                    title={title}
                    category={category}
                    summary={summary}
                    editing={panel === 'cover'}
                    onEdit={() => open('cover')}
                    close={close}
                  />
                  {pr?.directory && <ProjectDirectory project={pr} key={`directory-${pr.id}`} />}
                  {pr?.description && (
                    <Description
                      key={`description-${pr.id}`}
                      value={pr.description}
                      edit={() => edit({ kind: 'project', entry: pr, focusDescription: true })}
                    />
                  )}
                  {pr && <ProjectFields project={pr} key={`fields-${pr.id}-${pr.revision}`} />}
                  {pr && (
                    <div className="serviceTabs">
                      <button aria-pressed={!linked} onClick={() => switchProjectTab(false)}>
                        服务目录 <small>{pr.links.length}</small>
                      </button>
                      <button aria-pressed={linked} onClick={() => switchProjectTab(true)}>
                        关联平台账号 {counts.get(pr.id) ? <small>{counts.get(pr.id)}</small> : null}
                      </button>
                      <button
                        className="projectTerm"
                        title="设置项目有效期"
                        onClick={() => edit({ kind: 'project', entry: pr })}
                      >
                        {pr.expires_at ? (
                          <ProjectDeadline value={pr.expires_at} />
                        ) : (
                          <>
                            <Icon i={CalendarClock} size={15} />
                            设置有效期
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {pl && <Sites entry={pl} edit={edit} />}
                  {filtered && (
                    <button
                      className="hint"
                      onClick={() => {
                        apply(initial)
                        choose([])
                      }}
                    >
                      清除筛选与排序
                      <Icon i={X} size={14} />
                    </button>
                  )}
                  {phase === 'ready' && matchesDescription > 0 && (
                    <>
                      {renderGroup('平台说明', Layers3, matchedPlatforms)}
                      {renderGroup('项目说明', Folder, matchedProjects)}
                    </>
                  )}
                  {serviceView && pr ? (
                    <ServiceList
                      project={pr}
                      query={text}
                      open={servicePanel}
                      clear={() => query('')}
                      add={() => servicePanel()}
                    />
                  ) : (
                    content()
                  )}
                </div>
              </div>
            </section>
          </div>

          {menu}
          {projectFolders.ui}
          {platformFolders.ui}
          {!panel && notice}
          {panel === 'find' && <QuickFind data={data} close={close} select={(entry,editing) => {
            if (editing) {
              if (entry.kind === '账号') return add(entry.a)
              if (entry.kind === '平台') return edit({kind:'platform',entry:entry.platform})
              if (entry.kind === '项目') return edit({kind:'project',entry:entry.p})
            }
            if (entry.kind === '账号') {
              clearSelection()
              detail(entry.a.id)
              open('detail')
            } else if (entry.kind === '平台') browse('platform', entry.platform.id)
            else {
              browse('project', entry.p.id)
              if (entry.kind === '服务') servicePanel(entry.s,editing)
            }
          }} />}
          {panel === 'service' && pr && (
            <ServicePanel
              project={pr}
              item={service.item}
              editing={service.editing}
              close={close}
              changed={() => {
                close()
                query('')
                void load()
              }}
            />
          )}
          {panel === 'link-account' && pr && (
            <ProjectAccounts
              project={pr}
              projects={prs}
              create={() => add()}
              accounts={accounts}
              platforms={pls}
              busy={pending}
              close={close}
              submit={(selectedIds) =>
                mutate(async () => {
                  await api.assignProject(selectedIds, pr.id)
                  query('')
                  apply(initial)
                }, '已关联平台账号')
              }
            />
          )}
          {panel === 'nav' && (
            <Modal
              title="分类导航"
              close={close}
              actions={
                <>
                  <Btn i={LockKeyhole} onClick={lock}>
                    锁定
                  </Btn>
                  <span className="spacer" />
                  {more}
                </>
              }
            >
              {nav}
            </Modal>
          )}
          {panel === 'menu' && (
            <Modal small title="更多操作" close={close}>
              <div className="menu">
                {pr && (
                  <Btn i={Plus} onClick={() => add()}>
                    新增平台账号
                  </Btn>
                )}
                <Btn i={Upload} onClick={() => open('import')}>
                  批量导入账号
                </Btn>
                <Btn i={Download} disabled={!directory && !rows.length} onClick={() => open('export')}>
                  导出账号
                </Btn>
                <Btn i={Folder} onClick={() => open('projects-manager')}>管理项目</Btn>
                <Btn i={Settings2} onClick={() => open('manager')}>
                  管理平台
                </Btn>
                <Btn i={Trash2} onClick={()=>open('trash')}>回收站</Btn>
                {desktop && (
                  <Btn
                    i={FolderOpen}
                    onClick={() => {
                      window.open('/#open-data-directory', '_blank', 'noopener,noreferrer')
                      close()
                    }}
                  >
                    打开数据目录
                  </Btn>
                )}
                <Btn
                  i={RefreshCw}
                  onClick={() => {
                    close()
                    void load()
                  }}
                >
                  刷新数据
                </Btn>
                <Btn i={ImagePlus} onClick={() => open('cover')}>
                  更换封面
                </Btn>
                <Btn
                  i={dark ? Sun : Moon}
                  onClick={() => {
                    theme(!dark)
                    try {
                      localStorage.setItem('am:theme', dark ? 'light' : 'dark')
                    } catch {
                      toast.info('当前浏览器无法记住外观偏好')
                    }
                    close()
                  }}
                >
                  {dark ? '浅色' : '深色'}模式
                </Btn>
                <Btn i={Settings} onClick={() => open('settings')}>
                  设置
                  {hasUpdate && <span className="updateDot" role="img" aria-label="有新版本可用" />}
                </Btn>
                <Btn i={LockKeyhole} onClick={lock}>
                  锁定密匣
                </Btn>
              </div>
            </Modal>
          )}
          {panel === 'settings' && <SettingsPanel close={close} changed={passwordChanged} updates={updates} />}
          {panel === 'filter' && (
            <Filter
              page={page}
              filters={ungrouped ? { ...filters, sort: 'manual' } : filters}
              data={data}
              close={close}
              apply={(f) => {
                if (allAccounts && (!f.sort || f.sort === 'manual')) {
                  const next = f.sort === 'manual'
                  rememberFlat(next)
                  try { localStorage.setItem('am:flat-accounts', next ? '1' : '0') } catch { /* Session only */ }
                  apply({ ...f, sort: '' })
                } else apply(f)
                choose([])
                close()
              }}
            />
          )}
          {panel==='projects-manager' && <ProjectManager projects={projects} close={close} changed={load} edit={entry=>edit({kind:'project',entry})}/>}
          {panel==='trash' && <TrashPanel projects={projects} platforms={platforms} close={close} changed={load}/>}
          {panel === 'manager' && (
            <PlatformManager notice={notice} platforms={platforms} onClose={close} onChanged={load} />
          )}
          {newPlatform && (
            <PlatformEditor
              close={() => setNewPlatform(null)}
              saved={(id) => {
                newPlatform.created?.(id)
                setNewPlatform(null)
                void load()
              }}
            />
          )}
          {panel === 'address' && target.kind === 'platform' && (
            <PlatformEditor
              groupId={target.groupId}
              entry={target.entry && 'url' in target.entry ? target.entry : undefined}
              close={back}
              saved={() => {
                back()
                void load()
              }}
            />
          )}
          {panel === 'address' && target.kind === 'project' && (
            <ProjectEditor
              groups={data.groups}
              groupId={target.groupId}
              newIconSlot={Math.min(4, projects.reduce((last,p)=>Math.max(last,p.icon_slot),-1) + 1)}
              focusDescription={target.focusDescription}
              entry={target.entry && 'links' in target.entry ? target.entry : undefined}
              close={back}
              changed={(removed) => {
                if (removed && pr?.id === target.entry?.id) browse('projects')
                else back()
                void load()
              }}
            />
          )}
          {panel === 'detail' && a && pls.has(a.platform_id) && (
            <Detail
              key={a.id}
              a={a}
              projects={projects.filter((p) => a.project_ids.includes(p.id))}
              visitProject={(id) => browse('project', id)}
              pl={pls.get(a.platform_id)!}
              close={close}
              edit={() => add(a)}
              remove={() => open('delete')}
              address={edit}
              favorite={() =>
                mutate(() => api.favorite(a.id, !a.favorite), a.favorite ? '已取消收藏' : '已收藏', true)
              }
            />
          )}
          {panel === 'delete' && (
            <Modal
              small
              title="删除账号"
              close={back}
              actions={
                <>
                  <Btn disabled={pending} onClick={back}>
                    取消
                  </Btn>
                  <Btn
                    cls="destructive"
                    disabled={pending || (!a && !ids.length)}
                    onClick={() =>
                      mutate(() => (a ? api.deleteAccount(a.id) : api.bulkDelete(ids)), '')
                    }
                  >
                    移入回收站
                  </Btn>
                </>
              }
            >
              <p>
                {pr ? (
                  '账号将移入回收站，30 天内可以恢复。若只想解除项目关联，请返回列表，在多选中点击「解除关联」。'
                ) : (
                  <>确定删除{a ? '此账号' : '所选的 ' + ids.length + ' 个账号'}？移入回收站后保留 30 天。</>
                )}
              </p>
              {failure && <p className="bad">{failure}</p>}
            </Modal>
          )}
          {panel === 'assign' && (
            <Modal
              title="关联项目"
              close={close}
              actions={
                <>
                  <Btn onClick={close} disabled={pending}>
                    取消
                  </Btn>
                  <Btn
                    cls="primary"
                    disabled={pending || !dest || !ids.length}
                    onClick={() =>
                      mutate(
                        () =>
                          api.assignProject(ids, Number(dest) || null, dest === '0' ? 'replace' : 'add'),
                        dest === '0' ? '已解除所有项目关联' : '已添加项目关联',
                      )
                    }
                  >
                    确认
                  </Btn>
                </>
              }
            >
              <label className="single">
                为所选 {ids.length} 个账号添加关联，保留其他项目
                <select value={dest} onChange={(e) => setDest(e.target.value)}>
                  <option value="">请选择项目</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  {!pr && <option value="0">解除所有项目关联</option>}
                </select>
              </label>
              {dest === '0' && <p className="bad">将解除所选账号与全部项目的关联，账号本身会保留。</p>}
              {failure && <p className="bad">{failure}</p>}
            </Modal>
          )}
        </div>
      </div>
      {legacy && (
        <div
          role="dialog"
          aria-modal="true"
          className={cn('legacy', dark && 'night')}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
              if (panel === 'edit')
                e.currentTarget.querySelector<HTMLButtonElement>('.accountSheet button')?.click()
              else close()
            }
          }}
          ref={(el) => {
            if (el && !el.contains(document.activeElement))
              el.querySelector<HTMLElement>('button')?.focus()
          }}
        >
          {panel === 'edit' && <AccountForm {...formProps} account={editing} onSaved={load} />}
          {panel === 'import' && <ImportDialog accounts={accounts} {...formProps} onImported={load} />}
          {panel === 'export' && (
            <ExportDialog
              selectionLabel={!ids.length && scoped ? '当前列表' : '当前所选'}
              selectedIds={ids.length ? ids : scoped ? rows.map((a) => a.id) : []}
              platformId={pl?.id ?? null}
              platformName={pl?.name ?? null}
              onClose={close}
            />
          )}
        </div>
      )}
    </PlatformGroups.Provider>
    </ProjectGroups.Provider>
  )
}
