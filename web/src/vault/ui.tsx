import React, { useRef, useLayoutEffect } from 'react'
import { Globe2, ArrowUpRight, X, type LucideIcon, type LucideProps } from 'lucide-react'
import type { Platform } from '../types'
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
export function webAddress(value?: string | null) {
  const text = value?.trim()
  if (
    !text ||
    (/^[a-z][a-z0-9+.-]*:(?![0-9])/i.test(text) && !/^https?:\/\//i.test(text)) ||
    /[\s\\]/.test(text)
  )
    return ''
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}
export function Visit({
  url,
  label,
  icon = false,
  small = false,
}: {
  url?: string | null
  label: string
  icon?: boolean
  small?: boolean
}) {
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
