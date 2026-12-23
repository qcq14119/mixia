import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ImagePlus, Check, Upload } from 'lucide-react'
import { useToast } from '../Toast'
import { Btn, Icon, Modal } from './ui'
import { CropArea } from './CropArea'
import { fitCrop, type Size } from './coverGeometry'
import { accessCover, type Cover } from './coverStore'
import './coverEditor.css'

function Landscape() {
  const artworkId = React.useId().replace(/:/g, '')
  return (
    <svg
      className="landscape"
      aria-hidden="true"
      viewBox="0 0 800 230"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <linearGradient id={artworkId + 'mist'}>
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".46" stopColor="white" />
        </linearGradient>
        <mask id={artworkId + 'fade'}>
          <path fill={'url(#' + artworkId + 'mist)'} d="M0 0h800v230H0z" />
        </mask>
      </defs>
      <g mask={'url(#' + artworkId + 'fade)'}>
        <circle cx="527" cy="90" r="30" fill="var(--accent)" opacity=".82" />
        <path
          d="M0 201L188 117 210 122 277 73 302 95 345 66 441 126 549 86 591 122 739 39 802 68V245H0"
          fill="currentColor"
          opacity=".19"
        />
        <path
          d="M120 245L266 130 330 154 396 103 431 116 520 151 626 98 657 112 770 66 803 84V245"
          fill="currentColor"
          opacity=".34"
        />
        <path d="M0 230Q296 100 487 161T822 98V232" fill="currentColor" opacity=".52" />
        <path d="M262 231Q386 200 488 199T654 145 808 117V233" fill="currentColor" opacity=".78" />
        <g fill="none" stroke="var(--surface)" strokeWidth=".85" opacity=".36">
          {Array.from({ length: 14 }, (_, n) => (
            <path
              key={n}
              d={
                'M270 ' +
                (240 + n * 3) +
                'C500 ' +
                (163 + n * 4) +
                ' 580 ' +
                (242 + n * 6) +
                ' 698 ' +
                (136 + n * 8) +
                ' Q746 ' +
                (99 + n * 6) +
                ' 820 ' +
                (128 + n * 8)
              }
            />
          ))}
        </g>
        {Array.from({ length: 35 }, (_, i) => {
          let x = 477 + i * 10,
            y = 198 - (Math.sin((i - 12) / 11) + 1) * 38,
            h = 16 + ((i * 17) % 23)
          return (
            <path
              key={i}
              transform={'translate(' + x + ',' + y + ') scale(' + h / 32 + ')'}
              d="M0 -32L-5 -16H-2L-8 -7H-4L-10 0H10L4 -7H8L2 -16H5Z"
              fill="currentColor"
            />
          )
        })}
        <path d="M400 240Q573 180 650 153T820 104V240" fill="currentColor" />
        <path
          transform="translate(-35 19)"
          d="M380 62q7 -4 13 2q5 -9 14 -8M414 40q8 -5 13 2q5 -8 13 -7M468 59q4 -4 9 1q4 -6 10 -6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </g>
    </svg>
  )
}

function usePhoto(file?: File) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!file) {
      set('')
      return
    }
    const url = URL.createObjectURL(file)
    set(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return src
}

function Art({ config }: { config?: Cover }) {
  const src = usePhoto(config?.file)
  if (!src || !config) return <Landscape />
  if (config.crop && config.image) {
    const { x, y, width, height } = config.crop
    return (
      <svg
        className="coverArt"
        aria-hidden="true"
        viewBox={[x, y, width, height].join(' ')}
        preserveAspectRatio="xMidYMid slice"
      >
        <image href={src} width={config.image.width} height={config.image.height} />
      </svg>
    )
  }
  // Older covers stored only the vertical object position.
  return (
    <img
      alt=""
      className="coverArt"
      src={src}
      style={{ objectPosition: 'center ' + config.y + '%' }}
    />
  )
}

type Heading = { title: string; category: string; summary: string }

function HeaderContent({ cover, heading }: { cover?: Cover; heading: Heading }) {
  return (
    <>
      <Art config={cover} />
      <div className="heroText">
        <small>{heading.category}</small>
        <h1>{heading.title}</h1>
        <p>{heading.summary}</p>
      </div>
    </>
  )
}

function useBox(element: HTMLElement | null) {
  const [box, set] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!element) return
    function measure() {
      if (element) set({ width: element.clientWidth, height: element.clientHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return box
}

export function Banner(heading: Heading) {
  const [editor, edit] = useState(false)
  const hero = useRef<HTMLDivElement>(null)
  const [cover, show] = useState<Cover>()
  const updates = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    let active = true
    async function refresh() {
      const saved = await accessCover().catch(() => null)
      if (active) show(saved)
    }
    if (typeof BroadcastChannel !== 'undefined') {
      updates.current = new BroadcastChannel('mixia-cover')
      updates.current.onmessage = refresh
    }
    void refresh()
    return () => {
      active = false
      updates.current?.close()
      updates.current = null
    }
  }, [])
  return (
    <>
      <div className="scene folioHero" ref={hero}>
        <HeaderContent cover={cover} heading={heading} />
        <Btn
          cls="coverButton"
          label="更换封面"
          i={ImagePlus}
          size={15}
          onClick={() => edit(true)}
          disabled={cover === undefined}
        >
          <span>更换封面</span>
        </Btn>
      </div>
      {editor && (
        <CoverEditor
          hero={hero.current}
          cover={cover}
          show={(next, saved) => {
            show(next)
            if (saved) updates.current?.postMessage('changed')
          }}
          heading={heading}
          close={() => edit(false)}
        />
      )}
    </>
  )
}

// Scale the actual header layout, including the gradient over the title.
function Preview({ cover, heading, size }: { cover: Cover; heading: Heading; size: Size }) {
  const [element, ref] = useState<HTMLDivElement | null>(null)
  const box = useBox(element)
  const scale = Math.min(1, box.width / (size.width + 2))
  return (
    <div
      ref={ref}
      className="cropPreview"
      style={{ height: (size.height + 2) * scale }}
      aria-hidden="true"
    >
      <div
        className="scene folioHero"
        style={{
          width: size.width + 2,
          height: size.height + 2,
          transform: 'scale(' + scale + ')',
        }}
      >
        <HeaderContent cover={cover} heading={heading} />
        <span className="btn coverButton">
          <Icon i={ImagePlus} size={15} />
          <span>更换封面</span>
        </span>
      </div>
    </div>
  )
}

function CoverEditor({
  cover,
  show,
  heading,
  hero,
  close,
}: {
  cover?: Cover
  show: (c: Cover, saved: boolean) => void
  heading: Heading
  hero: HTMLDivElement | null
  close: () => void
}) {
  const { show: toast } = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [draft, set] = useState<Cover>(cover ?? null)
  const [error, warn] = useState('')
  const [reading, wait] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = reading || saving
  const [over, highlight] = useState(false)
  const size = useBox(hero)
  const src = usePhoto(draft?.file)
  const ratio = size.width / size.height
  const image = draft?.image
  const crop = image && ratio ? fitCrop(image, ratio, draft?.crop, draft?.y) : undefined
  const preview = draft && { ...draft, crop: draft.crop ?? crop }
  const browse = () => input.current?.click()

  useEffect(() => {
    if (!src || image) return
    const img = new Image()
    img.onload = () =>
      set((old) => old && { ...old, image: { width: img.naturalWidth, height: img.naturalHeight } })
    img.onerror = () => warn('无法读取原封面，请重新选择图片')
    img.src = src
    return () => {
      img.onload = img.onerror = null
    }
  }, [src, image])

  async function pick(file?: File) {
    if (!file || busy) return
    warn('')
    if (
      !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    )
      return warn('请选择 8 MB 以内的 JPG、PNG、WebP 或 AVIF 图片')
    wait(true)
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      set({ file, y: 50, image: { width: img.naturalWidth, height: img.naturalHeight } })
    } catch {
      warn('图片无法读取，请换一张图片')
    } finally {
      URL.revokeObjectURL(url)
      wait(false)
    }
  }

  async function save() {
    if (busy) return
    setSaving(true)
    const next = preview
    let saved = false
    try {
      await accessCover(next)
      saved = true
      toast(next ? '已应用到所有页面' : '所有页面已恢复默认封面', 'success')
    } catch {
      toast('本机存储不可用，仅本次有效', 'error')
    }
    show(next, saved)
    close()
  }

  return (
    <Modal
      title={draft ? '裁剪封面' : '更换封面'}
      wide
      close={() => !saving && close()}
      actions={
        <>
          {draft && (
            <Btn
              cls="cropDefault"
              disabled={busy}
              onClick={() => {
                set(null)
                warn('')
              }}
            >
              恢复默认
            </Btn>
          )}
          <Btn onClick={close} disabled={saving}>取消</Btn>
          <Btn i={Check} cls="primary" onClick={save} disabled={busy || (draft ? !crop : !cover)}>
            {saving ? '保存中…' : '应用封面'}
          </Btn>
        </>
      }
    >
      <input
        hidden
        type="file"
        ref={input}
        onChange={(e) => {
          void pick(e.target.files?.[0])
          e.target.value = ''
        }}
        accept="image/png,image/jpeg,image/webp,image/avif"
      />
      <div
        className={'coverEditor' + (over ? ' dragOver' : '')}
        aria-busy={busy}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          highlight(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
            highlight(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          highlight(false)
          void pick(e.dataTransfer.files[0])
        }}
      >
        {draft ? (
          <>
            <div className="between cropHint">
              <span>拖动选区，拉动边角调整大小</span>
              <Btn cls="pickAgain" i={Upload} size={15} onClick={browse} disabled={busy}>
                {reading ? '读取中…' : '换图'}
              </Btn>
            </div>
            {src && crop && image && (
              <CropArea
                src={src}
                image={image}
                crop={crop}
                change={(rect) => set({ ...draft, crop: rect })}
              />
            )}
            <div className="between cropCaption">
              <strong>封面预览</strong>
              <small>所有页面共用 · 仅保存在本机</small>
            </div>
          </>
        ) : null}
        {size.width > 0 && <Preview cover={preview} heading={heading} size={size} />}
        {!draft && (
          <button className="coverPicker" type="button" onClick={browse} disabled={busy}>
            <Icon i={ImagePlus} size={19} />
            <span className="coverPickLabel">
              <strong>{reading ? '读取中…' : '选择本地图片'}</strong>
              <small>或拖入此处</small>
            </span>
            <small className="coverFormats">JPG、PNG、WebP、AVIF · 8 MB 以内</small>
          </button>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        {!draft && <small>所有页面共用此封面。原图仅保存在本机，请勿使用敏感图片。</small>}
      </div>
    </Modal>
  )
}
