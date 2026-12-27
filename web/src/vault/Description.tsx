import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Pencil, StickyNote } from 'lucide-react'
import { Btn, Icon } from './ui'
import type { Platform, Project } from '../types'
import './description.css'

export function DescriptionField({ kind, value, change, focus }: {
  focus?: boolean
  kind: '平台' | '项目'
  value: string
  change: (text: string) => void
}) {
  return (
    <label className="single descriptionField">
      <span className="between">
        <span>{kind}说明</span>
        <small>{value.length} / 2000</small>
      </span>
      <textarea
        rows={3}
        data-focus={focus ? '' : undefined}
        maxLength={2000}
        aria-label={kind + '说明'}
        value={value}
        onChange={(e) => change(e.target.value)}
        placeholder={kind === '平台' ? '记录平台用途，例如管理域名解析和邮件转发' : '记录项目用途、部署环境或维护提醒'}
      />
    </label>
  )
}

export function Summary({ entry, query }: { entry: Platform | Project; query: string }) {
  const text = entry.description
  if (!text) return null
  const at = query ? text.toLowerCase().indexOf(query) : -1
  const line = at < 0 ? text.split('\n', 1)[0] : text.slice(0, at).split('\n').pop() || ''
  return (
    <span className="descriptionSummary" title={text}>
      {at < 0 ? line : (
        <>
          {line.length > 8 ? '…' + Array.from(line).slice(-8).join('').replace(/^[，、。；\s]+/, '') : line}
          <mark>{text.slice(at, at + query.length)}</mark>
          {text.slice(at + query.length).split('\n', 1)[0]}
        </>
      )}
    </span>
  )
}

export function Description({ value, edit }: { value: string; edit?: () => void }) {
  const textId = useId()
  const body = useRef<HTMLSpanElement>(null)
  const [long, setLong] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    const el = body.current!
    const measure = () => {
      const overflow = el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 2 + 1
      setLong(overflow)
      if (!overflow) setExpanded(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [value, long])
  const label = expanded ? '收起说明' : '展开说明'
  const content = (
    <>
      <Icon i={StickyNote} size={16} />
      <span id={textId} className="descriptionText" ref={body}>{value}</span>
    </>
  )
  return (
    <div className="descriptionRow">
      {long ? (
        <button
          className="descriptionBody"
          type="button"
          aria-expanded={expanded}
          aria-label={label}
          aria-describedby={textId}
          title={label}
          onClick={(e) => {
            const selection = window.getSelection()
            if (e.detail && selection && !selection.isCollapsed && body.current?.contains(selection.anchorNode)
              && body.current.contains(e.target as Node)) return
            setExpanded(!expanded)
          }}
        >
          {content}
          <span className="descriptionToggle"><Icon i={ChevronDown} size={16} strokeWidth={2.2} /></span>
        </button>
      ) : (
        <div className="descriptionBody">{content}</div>
      )}
      {edit && <Btn i={Pencil} size={15} label="编辑项目说明" title="编辑" onClick={edit} />}
    </div>
  )
}
