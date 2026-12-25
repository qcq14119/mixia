import { useCallback, useEffect, useRef, useState, useMemo, useDeferredValue } from 'react'
import {
  CalendarClock,
  KeyRound,
  Link2,
  LockKeyhole,
  Settings,
  Settings2,
  Ellipsis,
  PanelLeft,
  Search,
  X,
  SlidersHorizontal,
  ListChecks,
  Plus,
  FolderOpen,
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
import { ProjectDeadline } from './ProjectExpiry'
import { Banner } from './Banner'
import { SettingsPanel } from './SettingsPanel'
import { useUpdateNotice } from './updates'

type Panel =
  | 'link-account'
  | 'service'
  | 'nav'
  | 'menu'
  | 'settings'
  | 'cover'
  | 'manager'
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
  return [x.name, ...linksFor(x).flatMap((l) => [l.label, ...(l.urlLabels ?? []), ...serviceAddresses(l)])]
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
      const [{ accounts }, { projects }, { platforms }, { statuses }, { sources }] = await Promise.all([
        api.listAccounts({}),
        api.listProjects(),
        api.listPlatforms(),
        api.getStatuses(),
        api.getSources(),
      ])
      if (n === sequence.current) {
        setData({ accounts, projects, platforms, statuses, sources })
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
  const [mode, multi] = useState(false),
    [selection, choose] = useState<number[]>([]),
    [dest, setDest] = useState('')
  const [pending, busy] = useState(false),
    [failure, warn] = useState('')
  const search = useRef<HTMLInputElement>(null),
    scroll = useRef<HTMLDivElement>(null)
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
  const title = directory ? '所有' + noun : pr?.name || pl?.name || groups[group][0]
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
  const items: Entry[] = directory
    ? (page === 'projects' ? projects : platforms).filter((x) => searchable(x).includes(text))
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
    if (filters.sort === 'expiry')
      result.sort((a, b) => (a.expires_at ?? Infinity) - (b.expires_at ?? Infinity))
    if (filters.sort === 'account')
      result.sort((a, b) => (a.account || '').localeCompare(b.account || '', 'zh-CN'))
    return result
  }, [accounts, pl, pr, terms, pls, group, directory, text, filters])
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
        search.current?.select()
      }
      if (e.key === 'Escape') {
        if (mode) clearSelection()
        else query('')
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [panel, mode])
  function edit(t: Target) {
    setTarget(t)
    open('address')
  }
  function add(item: Account | null = null) {
    setEditing(item)
    open('edit')
  }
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
      toast.success(message)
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
      <section key={pid ?? name} className={page === 'projects' ? 'bookIndex' : ''}>
        {page !== 'projects' && (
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
            {list.map((x, i) =>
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
                  entry={x}
                  query={text}
                  key={x.id}
                  index={i}
                  count={'url' in x ? x.account_count : counts.get(x.id) || 0}
                  open={() => browse(kind, x.id)}
                  edit={edit}
                />
              ),
            )}
          </div>
        )}
      </section>
    )
  }
  const filteredExceptSort = Object.entries(filters).some(([key, v]) => key !== 'sort' && v)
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
    if (page === 'projects') return renderGroup('项目目录', Folder, items)
    if (!directory && filters.sort === 'platform' && !pl) {
      const map = new Map<number, Account[]>()
      for (const a of rows) {
        const list = map.get(a.platform_id) ?? []
        list.push(a)
        map.set(a.platform_id, list)
      }
      return platforms.map((p) => renderGroup(p.name, Layers3, map.get(p.id) || [], p.id))
    }
    if (!directory && (pl || filters.sort))
      return renderGroup(pl ? '关联账号' : '排序结果', Layers3, rows)
    return sections.map(([name, I], index) =>
      renderGroup(
        name,
        I,
        directory
          ? items.filter((x) => sectionIndex(x.name) === index)
          : rows.filter((a) => sectionIndex(pls.get(a.platform_id)!.name) === index),
      ),
    )
  }
  const nav = <Navigation data={data} id={id} page={page} edit={edit} browse={browse} />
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
    <>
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
                    ref={search}
                    type="search"
                    value={q}
                    aria-label={serviceView ? '搜索服务' : directory ? '搜索' + noun : '搜索账号'}
                    placeholder={
                      serviceView
                        ? '搜索服务、地址、部署位置或账号'
                        : directory
                          ? '搜索' + noun + (page === 'projects' ? '、网址或路径' : '或网址')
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
                  ) : (
                    <kbd>Ctrl K</kbd>
                  )}
                </div>
                <div className="toolset">
                  {serviceView && pr ? (
                    <>
                      <Btn
                        i={Settings2}
                        label="编辑项目"
                        onClick={() => edit({ kind: 'project', entry: pr })}
                      />
                      <Btn i={Plus} cls="primary" onClick={() => servicePanel()}>
                        新增服务
                      </Btn>
                    </>
                  ) : directory ? (
                    <>
                      {page === 'platforms' && (
                        <Btn label="管理平台" i={Settings2} onClick={() => open('manager')} />
                      )}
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
                <Btn i={Settings2} onClick={() => open('manager')}>
                  管理平台
                </Btn>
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
              filters={filters}
              data={data}
              close={close}
              apply={(f) => {
                apply(f)
                choose([])
                close()
              }}
            />
          )}
          {panel === 'manager' && (
            <PlatformManager platforms={platforms} onClose={close} onChanged={load} />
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
                      mutate(() => (a ? api.deleteAccount(a.id) : api.bulkDelete(ids)), '已删除账号')
                    }
                  >
                    确认删除
                  </Btn>
                </>
              }
            >
              <p>
                {pr ? (
                  '此操作会永久删除平台账号。若只想解除项目关联，请返回列表，在多选中点击「解除关联」。'
                ) : (
                  <>确定删除{a ? '此账号' : '所选的 ' + ids.length + ' 个账号'}？删除后无法恢复。</>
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
          {panel === 'import' && <ImportDialog {...formProps} onImported={load} />}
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
    </>
  )
}
