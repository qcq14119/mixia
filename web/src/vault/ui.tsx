import React, { useRef, useLayoutEffect, useState } from 'react'
import { Globe2, FolderOpen, ArrowUpRight, X, type LucideIcon, type LucideProps } from 'lucide-react'
import { api } from '../api'
import { useToast } from '../Toast'
import type { Platform, Project } from '../types'
import { copyText } from '../utils'
import { platformAvatar, resolveBrand } from './platforms'
export const cn = (...s: unknown[]) => s.filter(Boolean).join(' ')
export function Icon({ i: I, size = 17, ...props }: LucideProps & { i: LucideIcon }) {
  return <I aria-hidden="true" size={size} strokeWidth={1.8} {...props} />
}
export function Btn({
  i,
  label,
  children,
  onClick,
  active,
  cls = '',
  size,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  i?: LucideIcon
  label?: string
  active?: boolean
  cls?: string
  size?: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('btn', !children && 'icon', active && 'active', cls)}
      title={label}
      aria-label={label}
      {...rest}
    >
      {i && <Icon i={i} size={size} />}
      {children}
    </button>
  )
}

type BrandProps = {
  p: Pick<Platform, 'name'> & Partial<Pick<Platform, 'avatar' | 'id' | 'url'>>
  size?: number
  override?: string
}
export function Brand({ p, size = 38, override }: BrandProps) {
  const choice = override ?? platformAvatar(p)
  const image = choice.startsWith('data:image/png;base64,')
  const preset = image ? undefined : resolveBrand(p.name, p.url, choice)
  const name = preset?.name,
    ico = preset?.icon
  return (
    <span
      aria-hidden="true"
      data-brand={name}
      className={'brand ' + (size < 27 ? 'bare' : '')}
      style={
        {
          '--scale': size + 'px',
          '--color': preset?.color || '#42659b',
        } as React.CSSProperties
      }
    >
      {image ? (
        <img src={choice} alt="" draggable={false} />
      ) : name?.startsWith('Outlook') ? (
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="6" y="2" width="16" height="19" rx="2" fill="#0364B8" />
          <path fill="#28A8EA" d="M7 6H22V16H7z" />
          <path fill="#50D9FF" d="M16 6h6v5h-6z" />
          <path fill="#0078D4" d="M6 10l8.5 5L24 10v10q0 2-2 2H8q-2 0-2-2z" />
          <path fill="#1497E2" d="M7 22l10-8 7 6q0 2-2 2z" />
          <path fill="#0059AC" d="M6 11l17 10.7-1 .3H8q-2 0-2-2z" />
          <rect y="5.5" width="13.5" height="13.5" rx="1.7" fill="#0867C5" />
          <ellipse cx="6.75" cy="12.25" rx="3" ry="3.6" stroke="white" strokeWidth="1.8" />
        </svg>
      ) : name === 'Microsoft' ? (
        <svg viewBox="0 0 24 24">
          <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
          <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
          <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
          <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
        </svg>
      ) : name === 'Google' ? (
        <svg viewBox="0 0 24 24">
          <path
            fill="#4285f4"
            d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4c-.3 1.5-1.2 2.8-2.5 3.6l3.9 3C22 19 23.5 16 23.5 12.3Z"
          />
          <path
            fill="#34a853"
            d="M12 24c3.2 0 5.9-1.1 7.8-2.9l-3.9-3a7 7 0 0 1-10.5-3.6l-4 3A12 12 0 0 0 12 24Z"
          />
          <path fill="#fbbc05" d="M5.4 14.5a7.2 7.2 0 0 1 0-5l-4-3a12 12 0 0 0 0 11Z" />
          <path
            fill="#ea4335"
            d="M12 4.7c1.8 0 3.3.6 4.6 1.8L20 3.2A11.6 11.6 0 0 0 12 0 12 12 0 0 0 1.4 6.5l4 3A7 7 0 0 1 12 4.7Z"
          />
        </svg>
      ) : name === 'Figma' ? (
        <svg viewBox="0 0 24 24">
          <path fill="#f24e1e" d="M12 0H8a4 4 0 0 0 0 8h4Z" />
          <path fill="#ff7262" d="M12 0h4a4 4 0 0 1 0 8h-4Z" />
          <path fill="#a259ff" d="M12 8H8a4 4 0 0 0 0 8h4Z" />
          <circle fill="#1abcfe" cx="16" cy="12" r="4" />
          <path fill="#0acf83" d="M12 16H8a4 4 0 1 0 4 4Z" />
        </svg>
      ) : ico ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={ico.path} />
        </svg>
      ) : (
        <b>{Array.from(p.name.trim())[0]?.toUpperCase() || '?'}</b>
      )}
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
  drawer,
  wide,
  small,
  actions,
}: {
  title: string
  close: () => void
  drawer?: boolean
  wide?: boolean
  small?: boolean
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  const d = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    let el = d.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-focus]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={d}
      className={cn(drawer && 'drawer', wide && 'wide', small && 'small')}
      onCancel={(e) => {
        // File inputs also bubble a cancel event when their picker is dismissed.
        if (e.target !== e.currentTarget) return
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === d.current!) {
          let b = d.current!.getBoundingClientRect()
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            close()
        }
      }}
      aria-label={title}
    >
      <div className="between modalTop">
        <h3>{title}</h3>
        <Btn i={X} label="关闭" onClick={close} />
      </div>
      <div className="scroll modalContent">{children}</div>
      {actions && <footer className="modalActions">{actions}</footer>}
    </dialog>
  )
}
function unwrapQuotes(raw: string): string {
  const t = raw.trim()
  if (
    t.length >= 2 &&
    ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
  ) {
    return t.slice(1, -1).trim()
  }
  return t
}

export function directoryPath(value?: string | null): string {
  if (!value) return ''
  let text = unwrapQuotes(value)
  if (!text || text.length > 4096 || /[\u0000-\u001f\u007f]/.test(text)) return ''

  if (/^file:\/\//i.test(text)) {
    try {
      const u = new URL(text)
      if (u.protocol !== 'file:' || (u.hostname && u.hostname.toLowerCase() !== 'localhost'))
        return ''
      const decoded = decodeURIComponent(u.pathname)
      if (/[\u0000-\u001f\u007f]/.test(decoded)) return ''
      text = /^\/[a-zA-Z]:(?:\/|$)/.test(decoded) ? decoded.slice(1) : decoded
    } catch {
      return ''
    }
  }

  if (/^[a-zA-Z]:[\\/]/.test(text)) {
    const drive = text[0].toUpperCase() + ':'
    const rest = text.slice(2)
    if (/[<>:"|?*]/.test(rest)) return ''
    const parts: string[] = []
    for (const seg of rest.split(/[\\/]+/)) {
      if (!seg || seg === '.') continue
      if (seg === '..') {
        parts.pop()
        continue
      }
      if (/[. ]$/.test(seg)) return ''
      parts.push(seg)
    }
    return parts.length ? `${drive}\\${parts.join('\\')}` : `${drive}\\`
  }

  if (/^\/(?!\/)/.test(text) || /^~(?:\/|$)/.test(text)) {
    if (text.includes('\\')) return ''
    const home = text.startsWith('~')
    const rest = text.slice(1)
    const parts: string[] = []
    for (const seg of rest.split(/\/+/)) {
      if (!seg || seg === '.') continue
      if (seg === '..') {
        if (home && !parts.length) return ''
        parts.pop()
        continue
      }
      parts.push(seg)
    }
    if (home) return parts.length ? `~/${parts.join('/')}` : '~'
    return parts.length ? `/${parts.join('/')}` : '/'
  }

  return ''
}

export function isDirectoryPath(value?: string | null): boolean {
  return !!directoryPath(value)
}

export function webAddress(value?: string | null) {
  const text = value?.trim()
  if (
    !text ||
    /^[/.~\\]/.test(text) ||
    (/^[a-z][a-z0-9+.-]*:(?![0-9])/i.test(text) && !/^https?:\/\//i.test(text)) ||
    /[\s\\]/.test(text)
  )
    return ''
  const explicit = /^https?:\/\//i.test(text)
  try {
    const url = new URL(explicit ? text : 'https://' + text)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}

export function projectAddress(value?: string | null): string {
  return directoryPath(value) || webAddress(value)
}

export function serviceAddresses(s: { url: string; urls?: string[] }): string[] {
  return s.urls?.length ? s.urls : [s.url]
}

// Preserve the familiar service title for single links. Multiple destinations need
// distinct captions, even when two deployments share a hostname.
export function addressCaption(service: Project['links'][number], index: number) {
  const urls = serviceAddresses(service)
  const custom = service.urlLabels?.[index]
  if (custom) return custom
  if (urls.length === 1) return service.label
  const captions = urls.map((value) => {
    const dir = directoryPath(value)
    if (dir) return dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dir
    const url = webAddress(value)
    return url ? new URL(url).host : value
  })
  const caption = captions[index]
  return captions.indexOf(caption) === captions.lastIndexOf(caption)
    ? caption
    : caption + ' · ' + (index + 1)
}

export function displayAddress(value: string): string {
  const dir = directoryPath(value)
  if (dir) return dir
  return value.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

export async function triggerDirectoryOpen(
  project: Project | undefined,
  index: number | 'project' | undefined,
  path: string,
  toast: ReturnType<typeof useToast>,
  addrIndex = 0,
) {
  if (!project || index === undefined) {
    if (await copyText(path)) toast.success('已复制目录路径')
    else toast.info('目录路径：' + path)
    return
  }
  try {
    const res = index === 'project'
      ? await api.openProjectDirectory(project)
      : await api.openServiceDirectory(project, index, addrIndex)
    if (res.opened) {
      toast.success('已请求打开本地目录')
      return
    }
    if (res.reason === 'not_directory') {
      toast.error('该路径不是文件夹，请检查路径设置')
      return
    }
    const target = res.path || path
    const copied = await copyText(target)
    if (res.reason === 'not_found') {
      if (copied) toast.info('未在本机找到该目录，已复制路径')
      else toast.error('未在本机找到该目录：' + target)
    } else if (copied) {
      toast.success('当前环境无法直接打开目录，已复制路径')
    } else {
      toast.info('目录路径：' + target)
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '打开目录失败')
  }
}

export function Visit({
  url,
  label,
  project,
  index,
  addrIndex = 0,
  icon = false,
  small = false,
}: {
  url?: string | null
  label: string
  project?: Project
  index?: number
  addrIndex?: number
  icon?: boolean
  small?: boolean
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const dir = directoryPath(url)
  if (dir) {
    const base = dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dir
    return (
      <button
        type="button"
        disabled={busy}
        className={cn('visit', icon && 'justIcon', small && 'subtleLink')}
        title={label + ' · ' + dir}
        aria-label={'打开目录 ' + (label || dir)}
        onClick={async () => {
          if (busy) return
          setBusy(true)
          try {
            await triggerDirectoryOpen(project, index, dir, toast, addrIndex)
          } finally {
            setBusy(false)
          }
        }}
      >
        {!icon && (
          <>
            {small && <Icon i={FolderOpen} size={15} />}
            <span className="truncate">{small ? base : label}</span>
          </>
        )}
        <Icon i={FolderOpen} size={icon ? 17 : 14} />
      </button>
    )
  }
  const href = webAddress(url)
  if (!href) return null
  const host = new URL(href).host.replace(/^www\./, '')
  return (
    <a
      className={cn('visit', icon && 'justIcon', small && 'subtleLink')}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      title={label + ' · ' + href}
      aria-label={'打开' + label + '（新标签页）'}
    >
      {!icon && (
        <>
          {small && <Icon i={Globe2} size={15} />}
          <span className="truncate">{small ? host : label}</span>
        </>
      )}
      <Icon i={ArrowUpRight} size={icon ? 17 : 14} />
    </a>
  )
}
