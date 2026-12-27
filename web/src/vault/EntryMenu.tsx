import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight, Copy, Folder, FolderOpen, KeyRound, Link2, Pencil, Plus, Upload, UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { useToast } from '../Toast'
import { desktop } from '../api'
import { copyText } from '../utils'
import { ProjectAvatar } from './ProjectAvatar'
import type { Entry } from './Directory'
import { Brand, Icon, triggerDirectoryOpen, webAddress } from './ui'
import './entryMenu.css'

type Action = 'edit' | 'view' | 'add' | 'import' | 'link' | 'accounts' | 'move'
type Run = (entry: Entry, action: Action) => void
type Popup = { entry: Entry; anchor: HTMLElement; x: number; y: number }

export function useEntryMenu(run: Run, grouped = false, platformGrouped = false) {
  const [popup, show] = useState<Popup | null>(null)
  function menuFor(entry?: Entry) {
    if (!entry) return {}
    return {
      'aria-keyshortcuts': 'Shift+F10',
      'data-menu-active': popup?.entry === entry || undefined,
      onContextMenu(e: MouseEvent<HTMLElement>) {
        if (!desktop && (e.target as Element).closest('a')) return
        e.preventDefault()
        show({ entry, anchor: e.currentTarget, x: e.clientX, y: e.clientY })
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
        if (!desktop && (e.target as Element).closest('a')) return
        e.preventDefault()
        const anchor = e.target as HTMLElement
        const rect = anchor.getBoundingClientRect()
        show({ entry, anchor, x: rect.left + 24, y: rect.bottom })
      },
    }
  }
  const host = popup?.anchor.closest('dialog')
  const menu = popup && <PopupMenu grouped={'links' in popup.entry ? grouped : platformGrouped} popup={popup} run={run} close={() => show(null)} />
  return { menuFor, menu: host ? createPortal(menu, host) : menu }
}
export type EntryBindings = ReturnType<typeof useEntryMenu>['menuFor']

function PopupMenu({ popup, run, close, grouped }: { grouped:boolean; popup: Popup; run: Run; close: () => void }) {
  const { entry } = popup
  const {ref,keys,dismiss}=useMenuPosition(popup,close)
  const toast = useToast()
  const project = 'links' in entry
  const url = project ? '' : webAddress(entry.url)

  const directory = project && entry.directory

  function action(icon: LucideIcon, label: string, cmd: Action) {
    return (
      <button role="menuitem" type="button" tabIndex={-1} onClick={() => {
        dismiss()
        run(entry, cmd)
      }}>
        <Icon i={icon} size={16} />{label}
      </button>
    )
  }

  return (
    <div ref={ref} className="entryMenu" role="menu" aria-label={entry.name + '操作'}
      onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      <div className="entryMenuTitle">
        {project ? <ProjectAvatar project={entry} size={16} /> : <Brand p={entry} size={16} />}
        <strong className="truncate">{entry.name}</strong>
      </div>
      {action(Pencil, '编辑', 'edit')}
      {grouped && action(FolderOpen,'移动到分组','move')}
      {directory && (
        <>
          <button role="menuitem" type="button" tabIndex={-1} onClick={() => {
            dismiss()
            void triggerDirectoryOpen(entry, 'project', directory, toast)
          }}>
            <Icon i={FolderOpen} size={16} />打开项目目录
          </button>
          <button role="menuitem" type="button" tabIndex={-1} onClick={async () => {
            dismiss()
            if (await copyText(directory)) toast.success('已复制目录路径')
            else toast.error('复制失败，请手动复制')
          }}>
            <Icon i={Copy} size={16} />复制目录路径
          </button>
          <hr />
        </>
      )}
      {project ? action(Folder, '服务目录', 'view') : action(KeyRound, '查看账号', 'view')}
      <hr />
      {action(Plus, project ? '新增服务' : '新增账号', 'add')}
      {project ? (
        <>
          {action(Link2, '关联已有账号', 'link')}
          {action(UsersRound, '查看关联账号', 'accounts')}
        </>
      ) : action(Upload, '导入账号', 'import')}
      {url && (
        <>
          <hr />
          <a role="menuitem" tabIndex={-1} href={url} target="_blank" rel="noopener noreferrer"
            referrerPolicy="no-referrer" onClick={dismiss}>
            <Icon i={ArrowUpRight} size={16} />打开网址
          </a>
          <button role="menuitem" type="button" tabIndex={-1} onClick={async () => {
            dismiss()
            if (await copyText(url)) toast.success('已复制平台网址')
            else toast.error('复制失败，请手动复制')
          }}>
            <Icon i={Copy} size={16} />复制网址
          </button>
        </>
      )}
    </div>
  )
}

export function useMenuPosition(popup:Pick<Popup,'anchor'|'x'|'y'>, close:()=>void){
  const {anchor,x,y}=popup
  const ref = useRef<HTMLDivElement>(null)
  function dismiss() {
    close()
    const owner = anchor.matches('button') ? anchor : anchor.querySelector('button')
    owner?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    const el = ref.current!
    // Use the top layer even when the navigation lives inside a narrow-screen dialog.
    if (typeof el.showPopover === 'function') {
      el.setAttribute('popover', 'manual')
      el.showPopover()
    }
    const gap = 8
    const left = x + el.offsetWidth + gap <= window.innerWidth ? x : x - el.offsetWidth
    el.style.left = Math.max(gap, Math.min(left, window.innerWidth - el.offsetWidth - gap)) + 'px'
    el.style.top = Math.max(gap, Math.min(y + 5, window.innerHeight - el.offsetHeight - gap)) + 'px'
    el.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    // A browser may deliver an earlier scroll event after bringing the target into view.
    const origin = anchor.getBoundingClientRect()
    function scrolled() {
      const rect = anchor.getBoundingClientRect()
      if (rect.top !== origin.top || rect.left !== origin.left) close()
    }
    function outside(e: Event) {
      if (!el.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('scroll', scrolled, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      if (el.hasAttribute('popover') && el.matches(':popover-open')) el.hidePopover()
    }
  }, [popup])

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Tab') return close()
    if (!['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return dismiss()
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const current = items.indexOf(e.target as HTMLElement)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
      : (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }

  return {ref,keys,dismiss}
}
