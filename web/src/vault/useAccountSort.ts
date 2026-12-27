import { useEffect, useRef, type RefObject } from 'react'
import { moveId, saveOrder } from './SortList'
import { useToast } from '../Toast'
import type { Account } from '../types'
import './accountSort.css'

// Keep hidden accounts in their existing slots when sorting a subset.
function reorderVisible(accounts: Account[], group: HTMLElement[], from: number, to: number) {
  const ids = group.map((row) => Number(row.dataset.item))
  const visible = new Set(ids)
  const moved = moveId(ids, from, to)
  let i = 0
  return accounts.map((a) => (visible.has(a.id) ? moved[i++] : a.id))
}

export function useAccountSort(
  scroll: RefObject<HTMLDivElement>,
  accounts: Account[],
  enabled: boolean,
  preview: (previous: Account[], order: number[]) => void,
  refresh: () => Promise<void>,
) {
  const toast = useToast()
  const saving = useRef(false)
  const suppressClick = useRef(false)
  useEffect(() => {
    const viewport = scroll.current
    if (!viewport || !enabled) return
    const root = viewport
    const events = new AbortController()
    const { signal } = events
    let cancel: (() => void) | undefined
    async function save(rows: HTMLElement[], from: number, to: number) {
      if (saving.current || from === to || to < 0 || to >= rows.length) return
      saving.current = true
      try {
        const order = reorderVisible(accounts, rows, from, to)
        preview(accounts, order)
        await saveOrder(
          'accounts',
          accounts.map((a) => a.id),
          order,
        )
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '保存账号顺序失败')
      } finally {
        await refresh()
        saving.current = false
      }
    }
    function locate(target: EventTarget | null) {
      if (!(target instanceof Element) || saving.current || cancel) return
      const button = target.closest<HTMLButtonElement>('.folioRow[data-item] > .folioOpen')
      const row = button?.parentElement,
        group = row?.parentElement
      if (!button || !row || !group || group.children.length < 2) return
      const rows = Array.from(group.children) as HTMLElement[]
      return { button, row, group, rows, from: rows.indexOf(row) }
    }
    root.addEventListener(
      'click',
      (e) => {
        if (suppressClick.current && e.detail) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
      { capture: true, signal },
    )
    root.addEventListener(
      'keydown',
      (e) => {
        if (!e.altKey || !['ArrowDown', 'ArrowUp'].includes(e.key)) return
        const item = locate(e.target)
        if (!item) return
        e.preventDefault()
        void save(item.rows, item.from, item.from + (e.key === 'ArrowUp' ? -1 : 1))
      },
      { signal },
    )
    root.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary || e.button !== 0 || cancel) return
        suppressClick.current = false
        const item = locate(e.target)
        if (!item) return
        const { row, button, group, rows, from } = item
        let to = from,
          y = e.clientY,
          active = false,
          frame = 0
        const initialScroll = root.scrollTop
        const gesture = new AbortController()
        const opts = { capture: true, signal: gesture.signal }
        let origin = 0,
          height = 0,
          last = 0
        let centers: number[] = []
        function draw() {
          if (!row.isConnected) {
            stop()
            return
          }
          const bounds = root.getBoundingClientRect()
          const edge = Math.min(55, bounds.height / 5)
          const speed =
            y < bounds.top + edge ? y - bounds.top - edge : Math.max(0, y - bounds.bottom + edge)
          const area = group.getBoundingClientRect()
          if (speed < 0 && area.top < bounds.top)
            root.scrollTop += Math.max(-16, speed * 0.32, area.top - bounds.top)
          if (speed > 0 && area.bottom > bounds.bottom)
            root.scrollTop += Math.min(16, speed * 0.32, area.bottom - bounds.bottom)
          const offset = Math.min(
            last,
            Math.max(0, origin + y - e.clientY + root.scrollTop - initialScroll),
          )
          let next = from
          while (next > 0 && offset < centers[next - 1]) next--
          while (next + 1 < rows.length && offset + height > centers[next + 1]) next++
          row.style.transform = 'translateY(' + (offset - origin) + 'px)'
          if (next !== to) {
            to = next
            rows.forEach((r, i) => {
              if (i !== from)
                r.style.transform =
                  'translateY(' + (i >= to && i < from ? height : i > from && i <= to ? -height : 0) + 'px)'
            })
          }
        }
        function animate() {
          draw()
          if (active) frame = requestAnimationFrame(animate)
        }
        function stop() {
          clearTimeout(timer)
          gesture.abort()
          cancel = undefined
          if (!active) return
          active = false
          cancelAnimationFrame(frame)
          if (button.hasPointerCapture(e.pointerId)) button.releasePointerCapture(e.pointerId)
          group.classList.remove('accountMoving')
          row.classList.remove('accountLift')
          for (const r of rows) r.style.removeProperty('transform')
        }
        cancel = stop
        const timer = window.setTimeout(() => {
          if (!row.isConnected || root.scrollTop !== initialScroll || !root.contains(row)) return stop()
          try {
            button.setPointerCapture(e.pointerId)
          } catch {
            return stop()
          }
          active = true
          suppressClick.current = true
          group.classList.add('accountMoving')
          row.classList.add('accountLift')
          origin = row.offsetTop
          height = row.offsetHeight
          last = group.clientHeight - height
          centers = rows.map((r) => r.offsetTop + r.offsetHeight / 2)
          animate()
        }, 320)
        window.addEventListener(
          'pointermove',
          (ev) => {
            if (ev.pointerId !== e.pointerId) return
            y = ev.clientY
            if (!active && Math.hypot(y - e.clientY, ev.clientX - e.clientX) > 7) stop()
          },
          opts,
        )
        window.addEventListener(
          'pointerup',
          (ev) => {
            if (ev.pointerId !== e.pointerId) return
            if (active) {
              y = ev.clientY
              draw()
              if (active) void save(rows, from, to)
            }
            stop()
          },
          opts,
        )
        window.addEventListener(
          'pointercancel',
          (ev) => {
            if (ev.pointerId === e.pointerId) stop()
          },
          opts,
        )
        button.addEventListener('lostpointercapture', stop, opts)
        window.addEventListener('blur', stop, { signal: gesture.signal })
        window.addEventListener('resize', stop, opts)
        window.addEventListener(
          'keydown',
          (ev) => {
            if (ev.key === 'Escape') {
              ev.preventDefault()
              ev.stopImmediatePropagation()
              stop()
            }
          },
          opts,
        )
        root.addEventListener(
          'contextmenu',
          (ev) => {
            if (active) ev.preventDefault()
          },
          opts,
        )
        root.addEventListener(
          'touchmove',
          (ev) => {
            if (active && ev.cancelable) ev.preventDefault()
          },
          { ...opts, passive: false },
        )
      },
      { signal },
    )
    return () => {
      cancel?.()
      events.abort()
    }
  }, [scroll, accounts, enabled, preview, refresh, toast])
}
