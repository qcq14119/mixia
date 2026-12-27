import { useEffect, useRef, type PointerEvent as ReactPointer, type MouseEvent } from 'react'
import type { Project, ProjectGroup } from '../types'

export type Drop =
  | { kind: 'group'; id: number; target: number }
  | { kind: 'entry'; id: number; target: number; anchor?: number; after?: boolean }

// Shared by the sidebar and the grouped directories. The list stays in
// place during a drag so collapsed and empty folders remain valid drop targets.
export function useGroupDrag(
  groups: ProjectGroup[],
  entries: Pick<Project, 'id' | 'name'>[],
  disabled: boolean,
  drop: (d: Drop) => void,
) {
  const cancel = useRef<() => void>()
  const block = useRef(false)
  useEffect(() => () => cancel.current?.(), [groups, entries, disabled])
  function start(e: ReactPointer<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || cancel.current) return
    block.current = false
    if (disabled) return
    const root = e.currentTarget
    const el = e.target as Element
    const owner = el.closest<HTMLElement>('button,.platformRow')
    if (
      !owner?.matches('.folderTitle,.navitem,.folioOpen,.projectSortName,.platformRow') ||
      el.closest('.sortPlatform')
    )
      return
    const source = owner.closest<HTMLElement>('[data-project],[data-platform],[data-folder]')
    if (!source) return
    const grouping = source.hasAttribute('data-folder')
    const id = Number(grouping ? source.dataset.folder : source.dataset.project ?? source.dataset.platform)
    if (!id || (grouping && groups.length < 2)) return
    const entry = (grouping ? groups : entries).find((g) => g.id === id)
    const viewport = root.closest<HTMLElement>('.sideScroll,.folioScroll,.groupedManager,.modalContent')
    if (!entry || !viewport) return
    const controller = new AbortController()
    const opts = { capture: true, signal: controller.signal }
    const top = viewport.scrollTop
    let x = e.clientX,
      y = e.clientY,
      frame = 0,
      active = false
    let marker: HTMLElement | null = null
    let destination: Drop | undefined
    const ghost = document.createElement('span')
    ghost.className = 'folderGhost'
    ghost.textContent = entry.name
    function reset() {
      marker?.removeAttribute('data-drop')
      marker = null
      destination = undefined
    }
    function draw() {
      const bounds = viewport!.getBoundingClientRect()
      if (!source!.isConnected) return stop()
      if (Math.abs(y - e.clientY) > 5) {
        const speed = y < bounds.top + 36 ? y - bounds.top - 36 : Math.max(0, y - bounds.bottom + 36)
        if (speed) viewport!.scrollTop += Math.min(13, Math.max(-13, speed * 0.35))
      }
      ghost.style.left = Math.min(x + 12, window.innerWidth - ghost.offsetWidth - 10) + 'px'
      ghost.style.top = Math.min(y + 12, window.innerHeight - 46) + 'px'
      reset()
      if (y < bounds.top || y > bounds.bottom) return
      const hit = document.elementFromPoint(x, y)
      if (!hit || !root.contains(hit)) return
      const bucket = hit.closest<HTMLElement>('[data-bucket]')
      if (!bucket) return
      const target = Number(bucket.dataset.bucket)
      if (grouping) {
        if (!target || id === target) return
        const before = groups.findIndex((g) => g.id === id) > groups.findIndex((g) => g.id === target)
        marker = bucket
        marker.dataset.drop = before ? 'before' : 'after'
        destination = { kind: 'group', id, target }
      } else {
        const row = hit.closest<HTMLElement>('[data-project],[data-platform]')
        if (row === source) return
        if (row) {
          const box = row.getBoundingClientRect()
          const after = y > box.top + box.height / 2
          marker = row
          marker.dataset.drop = after ? 'after' : 'before'
          destination = { kind: 'entry', id, target, anchor: Number(row.dataset.project ?? row.dataset.platform), after }
        } else {
          marker = bucket.querySelector<HTMLElement>('.folderHead')
          if (marker) marker.dataset.drop = 'inside'
          destination = { kind: 'entry', id, target }
        }
      }
    }
    function animate() {
      draw()
      if (active) frame = requestAnimationFrame(animate)
    }
    function stop() {
      clearTimeout(timer)
      controller.abort()
      cancelAnimationFrame(frame)
      reset()
      active = false
      ghost.remove()
      root.classList.remove('groupDragging', 'projectDragging')
      source?.classList.remove('dragSource')
      cancel.current = undefined
    }
    cancel.current = stop
    const timer = window.setTimeout(() => {
      if (!owner.isConnected || viewport.scrollTop !== top) return stop()
      try {
        owner.setPointerCapture(e.pointerId)
      } catch {
        return stop()
      }
      active = true
      block.current = true
      root.classList.add(grouping ? 'groupDragging' : 'projectDragging')
      source.classList.add('dragSource')
      root.append(ghost)
      animate()
    }, 320)
    window.addEventListener(
      'pointermove',
      (ev) => {
        if (ev.pointerId !== e.pointerId) return
        x = ev.clientX
        y = ev.clientY
        if (!active && Math.hypot(x - e.clientX, y - e.clientY) > 7) {
          block.current = true
          stop()
        }
      },
      opts,
    )
    window.addEventListener(
      'pointerup',
      (ev) => {
        if (ev.pointerId !== e.pointerId) return
        if (active) {
          x = ev.clientX
          y = ev.clientY
          draw()
        }
        const d = destination
        stop()
        if (d) drop(d)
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
    window.addEventListener('blur', stop, { signal: controller.signal })
    owner.addEventListener('lostpointercapture', stop, opts)
    root.addEventListener(
      'touchmove',
      (ev) => {
        if (active && ev.cancelable) ev.preventDefault()
      },
      { ...opts, passive: false },
    )
  }
  return {
    onPointerDown: start,
    onClickCapture: (e: MouseEvent) => {
      if (block.current && e.detail) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    onContextMenuCapture: (e: MouseEvent) => {
      if (cancel.current && block.current) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
  }
}
