import { createContext, useContext, useState, useRef, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUp,
  ArrowDown,
  ChevronUp,
  ChevronRight,
  ChevronDown,
  Check,
  Ellipsis,
  Folder,
  FolderPlus,
  Plus,
  Pencil,
  Trash2,
  FolderOpen,
  type LucideIcon,
} from 'lucide-react'
import { request } from '../api'
import type { Platform, Project, ProjectGroup } from '../types'
import { useToast } from '../Toast'
import { Btn, Icon, Modal, cn } from './ui'
import { useMenuPosition } from './EntryMenu'
import { projectIcons } from './ProjectAvatar'
import { moveId } from './SortList'
import { useGroupDrag, type Drop } from './useGroupDrag'
import './projectGroups.css'

const icons = projectIcons.filter(([id]) =>
  ['folder', 'code', 'server', 'cloud', 'database', 'globe', 'box', 'rocket'].includes(id),
)
const glyph = (group?: ProjectGroup) => icons.find(([id]) => group?.icon === id)?.[2] ?? Folder
type Popup = { group?: ProjectGroup; anchor: HTMLElement; x: number; y: number }
type Entry = Project | Platform
type Kind = 'project' | 'platform'
type Dialog =
  | { type: 'edit'; group?: ProjectGroup }
  | { type: 'delete'; group: ProjectGroup }
  | { type: 'move'; entry: Entry }
type Options<T extends Entry> = {
  kind: Kind
  groups: ProjectGroup[]
  entries: T[]
  current?: ProjectGroup
  open: (id: number) => void
  create: (id?: number) => void
  load: () => Promise<void>
}
function moveEntry(kind: Kind, p: Entry, target: number, anchor?: number, after?: boolean) {
  return request('/' + kind + 's/' + p.id + '/group', {
    method: 'PUT',
    body: { group_id: target || null, previous: p.group_id ?? null, anchor, after },
  })
}
function useFolds(key: string) {
  const [collapsed, set] = useState<number[]>(() => {
    try {
      const a = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(a)) return a
    } catch {}
    return []
  })
  function toggle(id: number) {
    const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
    set(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {}
  }
  return { collapsed, toggle }
}
export function useEntryGroups<T extends Entry>(opts: Options<T>) {
  const { kind, groups, entries, load } = opts
  const noun = kind === 'project' ? '项目' : '平台'
  const base = '/' + kind + 's/groups'
  const [popup, show] = useState<Popup | null>(null)
  const [dialog, edit] = useState<Dialog | null>(null)
  const side = useFolds('am:' + kind + '-folds'),
    index = useFolds('am:' + kind + '-index-folds')
  const toast = useToast()
  const saving = useRef(false)
  function menu(e: MouseEvent<HTMLElement>, group?: ProjectGroup) {
    e.preventDefault()
    const anchor = e.currentTarget,
      box = anchor.getBoundingClientRect()
    const pointer = e.type === 'contextmenu' && e.clientX > 0
    show({ group, anchor, x: pointer ? e.clientX : box.left, y: pointer ? e.clientY : box.bottom })
  }
  async function drop(d: Drop) {
    if (saving.current) return
    saving.current = true
    try {
      if (d.kind === 'group') {
        const previous = groups.map((g) => g.id)
        const from = previous.indexOf(d.id),
          to = previous.indexOf(d.target)
        if (from === to || Math.min(from, to) < 0) return
        await request(base + '/reorder', {
          method: 'POST',
          body: { previous, order: moveId(previous, from, to) },
        })
      } else {
        const p = entries.find((p) => p.id === d.id)
        if (!p) return
        await moveEntry(kind, p, d.target, d.anchor, d.after)
        if (d.target !== (p.group_id ?? 0))
          toast.success('已移至「' + (groups.find((g) => g.id === d.target)?.name ?? '未分组') + '」')
      }
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '移动失败')
      await load()
    } finally {
      saving.current = false
    }
  }
  const actions = { ...opts, noun, menu, edit, drop, side, index }
  const panel = popup && <GroupMenu actions={actions} popup={popup} close={() => show(null)} />
  const host = popup?.anchor.closest('dialog')
  const ui = (
    <>
      {host ? createPortal(panel, host) : panel}
      {dialog && (
        <GroupDialog
          kind={kind}
          noun={noun}
          groups={groups}
          dialog={dialog}
          close={() => edit(null)}
          saved={async () => {
            edit(null)
            await load()
          }}
        />
      )}
    </>
  )
  return { actions, ui }
}
type Actions<T extends Entry = Entry> = ReturnType<typeof useEntryGroups<T>>['actions']
export const ProjectGroups = createContext<Actions<Project> | null>(null)
export const PlatformGroups = createContext<Actions<Platform> | null>(null)
export function useFolders() {
  return useContext(ProjectGroups)!
}
export function usePlatformFolders() {
  return useContext(PlatformGroups)!
}

function GroupMenu({ actions, popup, close }: { actions: Actions; popup: Popup; close: () => void }) {
  const { ref, keys, dismiss } = useMenuPosition(popup, close)
  const { group: g } = popup
  const { noun, groups, create, edit, drop } = actions
  const i = groups.findIndex((x) => x.id === g?.id)
  function action(icon: LucideIcon, text: string, run: () => void) {
    return (
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          dismiss()
          run()
        }}
      >
        <Icon i={icon} size={16} />
        {text}
      </button>
    )
  }
  return (
    <div
      ref={ref}
      className="entryMenu projectGroupMenu"
      role="menu"
      aria-label={g ? g.name + '操作' : '添加' + noun + '或分组'}
      onKeyDown={keys}
      onContextMenu={(e) => e.preventDefault()}
    >
      {g && (
        <div className="entryMenuTitle">
          <Icon i={glyph(g)} size={16} />
          <strong className="truncate">{g.name}</strong>
        </div>
      )}
      {action(Plus, (g ? '在此分组中新建' : '新建') + noun, () => create(g?.id))}
      {g ? (
        <>
          {action(Pencil, '编辑分组', () => edit({ type: 'edit', group: g }))}
          {i > 0 &&
            action(ArrowUp, '上移分组', () => drop({ kind: 'group', id: g.id, target: groups[i - 1].id }))}
          {i >= 0 &&
            i < groups.length - 1 &&
            action(ArrowDown, '下移分组', () =>
              drop({ kind: 'group', id: g.id, target: groups[i + 1].id }),
            )}
          <hr />
          {action(Trash2, '删除分组', () => edit({ type: 'delete', group: g }))}
        </>
      ) : (
        action(FolderPlus, '新建分组', () => edit({ type: 'edit' }))
      )}
    </div>
  )
}

function GroupDialog({
  kind,
  noun,
  groups,
  dialog,
  close,
  saved,
}: {
  kind: Kind
  noun: string
  groups: ProjectGroup[]
  dialog: Dialog
  close: () => void
  saved: () => Promise<void>
}) {
  const base = '/' + kind + 's/groups'
  const g = dialog.type === 'move' ? undefined : dialog.group
  const p = dialog.type === 'move' ? dialog.entry : undefined
  const [name, rename] = useState(g?.name ?? '')
  const [icon, select] = useState(g?.icon ?? 'folder')
  const [target, setTarget] = useState(p?.group_id ?? 0)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const remove = dialog.type === 'delete'
  const title = p ? '移动到分组' : remove ? '删除分组' : g ? '编辑分组' : '新建分组'
  const toast = useToast()
  async function submit() {
    if (busy) return
    wait(true)
    warn('')
    try {
      if (p) await moveEntry(kind, p, target)
      else
        await request(base + (g ? '/' + g.id : ''), {
          method: remove ? 'DELETE' : g ? 'PUT' : 'POST',
          body: remove ? undefined : { name: name.trim(), icon },
        })
      await saved()
      toast.success(p ? '已移动' + noun : remove ? '已删除分组，' + noun + '已保留' : '分组已保存')
    } catch (e) {
      warn(e instanceof Error ? e.message : '保存失败')
      wait(false)
    }
  }
  return (
    <Modal
      small
      title={title}
      close={() => {
        if (!busy) close()
      }}
      actions={
        <>
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn
            type="submit"
            form="groupForm"
            cls={remove ? 'danger' : 'primary'}
            i={remove ? Trash2 : Check}
            disabled={busy || (p ? target === (p.group_id ?? 0) : !remove && !name.trim())}
          >
            {remove ? '删除分组' : p ? '确认移动' : '保存分组'}
          </Btn>
        </>
      }
    >
      <form
        id="groupForm"
        className="groupForm"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {remove ? (
          <p>删除「{g?.name}」后，组内{noun}将移到「未分组」。{kind === 'project' ? '项目、服务和关联账号' : '平台和账号'}都会保留。</p>
        ) : p ? (
          <>
            <p>将「{p.name}」移至</p>
            <div className="groupOptions">
              {[...groups, { id: 0, name: '未分组', icon: 'folder' }].map((x) => (
                <button
                  type="button"
                  key={x.id}
                  aria-pressed={target === x.id}
                  onClick={() => setTarget(x.id)}
                >
                  <Icon i={x.id ? glyph(x) : FolderOpen} />
                  <span className="truncate">{x.name}</span>
                  {target === x.id && <Icon i={Check} />}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label>
              分组名称
              <input
                data-focus=""
                autoComplete="off"
                value={name}
                maxLength={40}
                placeholder={kind === 'platform' ? '如 开发工具、邮箱' : '如 个人开发、云服务器'}
                onChange={(e) => {
                  rename(e.target.value)
                  warn('')
                }}
              />
            </label>
            <div>
              分组图标
              <div className="groupIcons">
                {icons.map(([id, label, I]) => (
                  <Btn key={id} i={I} label={label} aria-pressed={icon === id} onClick={() => select(id)} />
                ))}
              </div>
            </div>
          </>
        )}
        {error && (
          <small role="alert" className="bad">
            {error}
          </small>
        )}
      </form>
    </Modal>
  )
}

export function FolderSelect({ groups, value, onChange }: {
  groups: ProjectGroup[]
  value: number
  onChange: (value: number) => void
}) {
  if (!groups.length) return null
  return (
    <label className="single folderSelect">
      所属分组
      <select value={value} onChange={e => onChange(Number(e.target.value))}>
        <option value={0}>未分组</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  )
}

export function FolderContents({
  actions,
  id,
  disabled,
  children,
}: {
  actions: Actions
  id: number
  disabled: boolean
  children: ReactNode
}) {
  const { groups, entries, drop } = actions
  const drag = useGroupDrag(groups, entries, disabled, drop)
  return (
    <div className="projectTree" {...drag}>
      <div data-bucket={id}>{children}</div>
    </div>
  )
}

export function GroupTree<T extends Entry>({
  actions,
  side = false,
  manage = false,
  query = '',
  matching,
  render,
}: {
  actions: Actions<T>
  side?: boolean
  manage?: boolean
  query?: string
  matching?: Set<number>
  render: (entries: T[], name: string) => ReactNode
}) {
  const { kind, noun, groups, entries, current, open, create, menu, drop } = actions
  const manager = useFolds('am:' + kind + '-manager-folds')
  const { collapsed, toggle } = side ? actions.side : manage ? manager : actions.index
  const drag = useGroupDrag(groups, entries, !!query, drop)
  const buckets = new Map<number, T[]>()
  for (const p of entries) {
    const id = p.group_id ?? 0
    const list = buckets.get(id) ?? []
    list.push(p)
    buckets.set(id, list)
  }
  function section(g?: ProjectGroup) {
    const id = g?.id ?? 0
    const name = g?.name ?? '未分组'
    const list = (buckets.get(id) ?? []).filter((p) => !query || matching?.has(p.id))
    if (!list.length && query) return null
    const folded = !query && collapsed.includes(id)
    const active = side && current?.id === id
    const empty = !g && !list.length
    const chevron = (
      <button
        type="button"
        className="groupToggle"
        aria-label={(folded ? '展开' : '折叠') + name}
        aria-expanded={!folded}
        disabled={!!query}
        onClick={() => toggle(id)}
      >
        <Icon i={folded ? ChevronRight : ChevronDown} size={14} />
      </button>
    )
    return (
      <div key={id} className={cn('groupBucket', empty && 'dropOnly')} data-bucket={id}>
        <div
          className={cn('folderHead', active && 'selected')}
          data-folder={id}
          onContextMenu={g ? (e) => menu(e, g) : undefined}
        >
          {side && chevron}
          <button
            type="button"
            className="folderTitle"
            aria-current={active ? 'page' : undefined}
            title={name}
            onClick={() => (side && g ? open(g.id) : !query && toggle(id))}
          >
            <Icon i={glyph(g)} size={side ? 16 : 18} />
            <span className="truncate">{name}</span>
            <small>{list.length}</small>
          </button>
          {!side && !query && chevron}
          {g && (
            <Btn
              cls="folderMore"
              i={Ellipsis}
              size={16}
              label={name + '分组操作'}
              onClick={(e) => menu(e, g)}
            />
          )}
        </div>
        {!folded &&
          (list.length ? (
            render(list, name)
          ) : !side && g ? (
            <button className="groupEmpty" onClick={() => create(id)}>
              <Icon i={Plus} size={15} />
              在此分组中新建{noun}
            </button>
          ) : null)}
      </div>
    )
  }
  return (
    <div className={cn('projectTree', side ? 'sideTree' : manage ? 'managerTree' : 'indexTree')} {...drag}>
      {groups.map((g) => section(g))}
      {section()}
    </div>
  )
}

export function GroupedManager<T extends Entry>({
  actions, items, query, render
}: {
  actions: Actions<T>
  items: T[]
  query: string
  render: (item: T, move: ReactNode) => ReactNode
}) {
  return (
    <div className="scroll platformRows groupedManager">
      <GroupTree
        actions={actions}
        manage
        query={query}
        matching={new Set(items.map(p => p.id))}
        render={list => list.map((p, i) => {
          function shift(down: boolean) {
            const anchor = list[i + (down ? 1 : -1)]
            if (!query && anchor) void actions.drop({
              kind: 'entry', id: p.id, target: p.group_id ?? 0, anchor: anchor.id, after: down
            })
          }
          const move = <Btn
            label={'移动' + p.name + '到分组'}
            i={FolderPlus}
            size={16}
            onClick={() => actions.edit({ type: 'move', entry: p })}
          />
          return (
            <div className="platformRow" key={p.id}
              role="group"
              aria-label={p.name}
              tabIndex={query ? undefined : 0}
              aria-keyshortcuts={query ? undefined : 'ArrowUp ArrowDown'}
              onKeyDown={e => {
                if (e.target !== e.currentTarget || query) return
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault()
                  shift(e.key === 'ArrowDown')
                }
              }}
              data-project={actions.kind === 'project' ? p.id : undefined}
              data-platform={actions.kind === 'platform' ? p.id : undefined}>
              <div className="sortPlatform">
                <Btn label={'上移' + p.name} i={ChevronUp} size={14}
                  disabled={!!query || !i} onClick={() => shift(false)} />
                <Btn label={'下移' + p.name} i={ChevronDown} size={14}
                  disabled={!!query || i === list.length - 1} onClick={() => shift(true)} />
              </div>
              {render(p, move)}
            </div>
          )
        })}
      />
    </div>
  )
}
