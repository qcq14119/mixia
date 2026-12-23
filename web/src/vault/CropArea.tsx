import { useRef, type PointerEvent } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { Btn } from './ui'
import {
  fitCrop,
  maxZoom,
  moveCrop,
  resizeCrop,
  zoomCrop,
  type Handle,
  type Rect,
  type Size,
} from './coverGeometry'

type Drag = { id: number; x: number; y: number; start: Rect; handle?: Handle }
const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

export function CropArea({
  src,
  image,
  crop,
  change,
}: {
  src: string
  image: Size
  crop: Rect
  change: (crop: Rect) => void
}) {
  const drag = useRef<Drag | null>(null)
  const full = fitCrop(image, crop.width / crop.height)
  const zoom = full.width / crop.width
  const scale = (value: number) => change(zoomCrop(image, crop, value))
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || drag.current) return
    const target = e.target as HTMLElement
    const handle = target.dataset.handle as Handle | undefined
    const stage = e.currentTarget
    stage.focus({ preventScroll: true })
    stage.setPointerCapture(e.pointerId)
    const box = stage.getBoundingClientRect()
    let start = crop
    if (target === stage) {
      const x = ((e.clientX - box.left) * image.width) / box.width
      const y = ((e.clientY - box.top) * image.height) / box.height
      start = moveCrop(image, crop, x - crop.x - crop.width / 2, y - crop.y - crop.height / 2)
      change(start)
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start, handle }
  }
  function update(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const dx = ((e.clientX - d.x) * image.width) / box.width
    const dy = ((e.clientY - d.y) * image.height) / box.height
    change(
      d.handle ? resizeCrop(image, d.start, d.handle, dx, dy) : moveCrop(image, d.start, dx, dy),
    )
  }
  return (
    <>
      <div className="cropMat">
        <div
          className="cropSource"
          role="group"
          tabIndex={0}
          aria-label="封面选区，方向键移动，加减键缩放"
          style={{
            aspectRatio: image.width / image.height,
            width: 'min(100%, calc(var(--crop-height) * ' + image.width / image.height + '))',
          }}
          onPointerDown={begin}
          onPointerMove={update}
          onLostPointerCapture={(e) => {
            if (e.pointerId === drag.current?.id) drag.current = null
          }}
          onKeyDown={(e) => {
            const step = Math.max(1, Math.round(crop.width / 150)) * (e.shiftKey ? 5 : 1)
            switch (e.key) {
              case 'ArrowLeft':
                change(moveCrop(image, crop, -step, 0))
                break
              case 'ArrowRight':
                change(moveCrop(image, crop, step, 0))
                break
              case 'ArrowUp':
                change(moveCrop(image, crop, 0, -step))
                break
              case 'ArrowDown':
                change(moveCrop(image, crop, 0, step))
                break
              case '+':
              case '=':
                scale(zoom + 0.1)
                break
              case '-':
                scale(zoom - 0.1)
                break
              default:
                return
            }
            e.preventDefault()
          }}
        >
          <img alt="" src={src} draggable={false} />
          <div
            className="cropBox"
            style={{
              left: (crop.x / image.width) * 100 + '%',
              top: (crop.y / image.height) * 100 + '%',
              width: (crop.width / image.width) * 100 + '%',
              height: (crop.height / image.height) * 100 + '%',
            }}
          >
            <span className="cropGrid" />
            {handles.map((handle) => (
              <span key={handle} data-handle={handle} className={'cropHandle ' + handle} />
            ))}
          </div>
        </div>
      </div>
      <div className="cropTools">
        <Btn
          i={Minus}
          size={16}
          label="缩小"
          disabled={zoom <= 1.001}
          onClick={() => scale(zoom - 0.1)}
        />
        <input
          aria-label="封面缩放"
          type="range"
          min={100}
          max={Math.max(maxZoom * 100, Math.round(zoom * 100))}
          value={Math.round(zoom * 100)}
          onChange={(e) => scale(+e.target.value / 100)}
        />
        <Btn
          i={Plus}
          size={16}
          label="放大"
          disabled={zoom >= maxZoom - 0.001}
          onClick={() => scale(zoom + 0.1)}
        />
        <output>{Math.round(zoom * 100)}%</output>
        <Btn i={RotateCcw} size={15} onClick={() => change(full)}>
          重置
        </Btn>
      </div>
    </>
  )
}
