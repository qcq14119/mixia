import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { request } from '../api'
import { useToast } from '../Toast'
import { Btn } from './ui'
import './sortList.css'

type Drag = {
  from: number
  to: number
  pointer: number
  start: number
  x: number
  timer?: number
  y: number
  top: number
  active: boolean
}
export function moveId(order: number[], from: number, to: number) {
  const next = order.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export function saveOrder(
  kind: 'projects' | 'platforms' | 'accounts',
  previous: number[],
  order: number[],
) {
  return request('/' + kind + '/reorder', { method: 'POST', body: { previous, order } })
}
export function SortList<T extends { id: number; name: string }>({
  items,
  kind,
  disabled,
  changed,
  children,
}: {
  items: T[]
  kind: 'projects' | 'platforms'
  disabled: boolean
  changed: () => Promise<void>
  children: (item: T) => ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag>()
  const frame = useRef(0)
  const [busy, wait] = useState(false)
  const toast = useToast()
  const order = items.map((i) => i.id)
  const signature = order.join()
  const suppressClick = useRef(false)
  const locked = busy || disabled || items.length < 2
  function clear() {
    cancelAnimationFrame(frame.current)
    clearTimeout(drag.current?.timer)
    drag.current = undefined
    const el = scroller.current
    if (!el) return
    el.classList.remove('moving')
    for (const row of Array.from(el.children) as HTMLElement[]) {
      row.classList.remove('lift')
      row.style.removeProperty('transform')
    }
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && drag.current) {
        e.preventDefault()
        e.stopPropagation()
        clear()
      }
    }
    const el = scroller.current
    function touchMove(e: TouchEvent) {
      if (drag.current?.active && e.cancelable) e.preventDefault()
    }
    el?.addEventListener('touchmove', touchMove, { passive: false })
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', clear)
    return () => {
      clear()
      el?.removeEventListener('touchmove', touchMove)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', clear)
    }
  }, [signature, disabled])
  async function move(from: number, to: number, keyboard = false) {
    if (locked || from === to || to < 0 || to >= items.length) return
    wait(true)
    try {
      await saveOrder(kind, order, moveId(order, from, to))
      await changed()
      requestAnimationFrame(() => {
        const row = scroller.current?.children[to]
        row?.scrollIntoView({ block: 'nearest' })
        if (keyboard && row instanceof HTMLElement) row.focus()
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '保存顺序失败')
      await changed()
    } finally {
      clear()
      wait(false)
    }
  }
  function update() {
    const el = scroller.current,
      d = drag.current
    if (!el || !d?.active) return
    const rows = Array.from(el.children) as HTMLElement[]
    const bounds = el.getBoundingClientRect()
    const edge = Math.min(40, bounds.height / 5)
    const speed = Math.max(
      -14,
      Math.min(
        14,
        (d.y < bounds.top + edge ? d.y - bounds.top - edge : Math.max(0, d.y - bounds.bottom + edge)) *
          0.32,
      ),
    )
    if (speed && Math.abs(d.y - d.start) > 4) el.scrollTop += speed
    const row = rows[d.from]
    const dy = Math.min(
      rows[rows.length - 1].offsetTop - row.offsetTop,
      Math.max(-row.offsetTop, d.y - d.start + el.scrollTop - d.top),
    )
    const y = row.offsetTop + row.offsetHeight / 2 + dy
    const distance = (r: HTMLElement) => Math.abs(y - r.offsetTop - r.offsetHeight / 2)
    d.to = rows.reduce((n, r, i) => (distance(r) < distance(rows[n]) ? i : n), 0)
    rows.forEach((r, i) => {
      const shift =
        i === d.from
          ? dy
          : i > d.from && i <= d.to
            ? -row.offsetHeight
            : i < d.from && i >= d.to
              ? row.offsetHeight
              : 0
      r.style.transform = 'translateY(' + shift + 'px)'
    })
    frame.current = requestAnimationFrame(update)
  }
  function lift(d: Drag) {
    const el = scroller.current
    if (!el || d !== drag.current) return
    if (el.scrollTop !== d.top) return clear()
    suppressClick.current = true
    d.active = true
    el.classList.add('moving')
    el.children[d.from].classList.add('lift')
    update()
  }
  function start(e: PointerEvent<HTMLDivElement>, from: number) {
    if (drag.current || !e.isPrimary || e.button !== 0) return
    suppressClick.current = false
    if (locked) return
    const target = e.target as Element
    if (target.closest('button:not(.projectSortName), .sortPlatform')) return
    // Capture on the name button itself so an ordinary click can still open the editor.
    const owner = target.closest('.projectSortName') ?? e.currentTarget
    owner.setPointerCapture(e.pointerId)
    const d: Drag = {
      from,
      to: from,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: e.clientY,
      top: scroller.current!.scrollTop,
      active: false,
    }
    drag.current = d
    d.timer = window.setTimeout(() => lift(d), 320)
  }
  function track(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    d.y = e.clientY
    if (d.active) return
    // A swipe before the hold threshold belongs to the scroll container.
    if (Math.hypot(d.y - d.start, e.clientX - d.x) > 7) {
      suppressClick.current = true
      clear()
    }
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (d?.pointer !== e.pointerId) return
    if (!d.active) return clear()
    cancelAnimationFrame(frame.current)
    d.y = e.clientY
    update()
    cancelAnimationFrame(frame.current)
    drag.current = undefined
    if (d.from === d.to) clear()
    else void move(d.from, d.to)
  }
  return (
    <div ref={scroller} aria-busy={busy} className="scroll platformRows sortList">
      {items.map((item, i) => (
        <div
          className="platformRow"
          key={item.id}
          tabIndex={!locked ? 0 : undefined}
          role="group"
          aria-label={item.name}
          aria-keyshortcuts={!locked ? 'ArrowUp ArrowDown' : undefined}
          onClickCapture={(e) => {
            if (suppressClick.current && e.detail) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
          onPointerDown={(e) => start(e, i)}
          onPointerMove={track}
          onPointerUp={finish}
          onPointerCancel={(e) => {
            if (drag.current?.pointer === e.pointerId) clear()
          }}
          onLostPointerCapture={(e) => {
            if (drag.current?.pointer === e.pointerId) clear()
          }}
          onContextMenu={(e) => {
            if (drag.current?.active) e.preventDefault()
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!drag.current) void move(i, i + (e.key === 'ArrowUp' ? -1 : 1), true)
            }
          }}
        >
          <div className="sortPlatform">
            <Btn
              label={'上移' + item.name}
              i={ChevronUp}
              size={14}
              disabled={locked || i === 0}
              onClick={() => move(i, i - 1)}
            />
            <Btn
              label={'下移' + item.name}
              i={ChevronDown}
              size={14}
              disabled={locked || i === items.length - 1}
              onClick={() => move(i, i + 1)}
            />
          </div>
          {children(item)}
        </div>
      ))}
    </div>
  )
}
