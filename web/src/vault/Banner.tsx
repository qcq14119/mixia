import React, { useState, useEffect, useRef } from 'react'
import { ImagePlus, Check, RotateCcw, Upload } from 'lucide-react'
import { useToast } from '../Toast'
import { Btn, Modal } from './ui'
type Cover = { file: File; y: number } | null
function Landscape({ index }: { index: number }) {
  const id = 'E'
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
        <circle
          cx={id === 'E' ? 527 + index * 15 : 570 + index * 22}
          cy="90"
          r="30"
          fill="var(--accent)"
          opacity=".82"
        />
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
          transform={id === 'E' ? 'translate(-35 19)' : undefined}
          d="M380 62q7 -4 13 2q5 -9 14 -8M414 40q8 -5 13 2q5 -8 13 -7M468 59q4 -4 9 1q4 -6 10 -6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </g>
    </svg>
  )
}
const covers = new Map<string, Cover>()
function accessCover(key: string, data?: Cover) {
  return new Promise<Cover>((resolve, reject) => {
    const request = indexedDB.open('account-manager-covers-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('covers')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('covers', data === undefined ? 'readonly' : 'readwrite'),
        store = tx.objectStore('covers')
      const op = data === undefined ? store.get(key) : data ? store.put(data, key) : store.delete(key)
      tx.oncomplete = () => {
        db.close()
        resolve(op.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
function Art({ config, index = 0 }: { config?: Cover; index?: number }) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!config?.file) {
      set('')
      return
    }
    const url = URL.createObjectURL(config.file)
    set(url)
    return () => URL.revokeObjectURL(url)
  }, [config?.file])
  return src && config?.file ? (
    <img alt="" className="coverArt" src={src} style={{ objectPosition: 'center ' + config.y + '%' }} />
  ) : (
    <Landscape index={index % 3} />
  )
}
export function Banner({
  scope,
  title,
  category,
  summary,
  index,
}: {
  scope: string
  title: string
  category: string
  summary: string
  index: number
}) {
  const [editor, edit] = useState(false)
  const [cover, show] = useState(covers.get(scope))
  useEffect(() => {
    let valid = true
    if (!covers.has(scope))
      accessCover(scope)
        .then((c) => {
          if (valid && !covers.has(scope)) show(c)
        })
        .catch(() => {})
    return () => {
      valid = false
    }
  }, [scope])
  return (
    <>
      <div className="scene folioHero">
        <Art config={cover} index={index} />
        <div className="heroText">
          <small>{category}</small>
          <h1>{title}</h1>
          <p>{summary}</p>
        </div>
        <Btn cls="coverButton" label="更换封面" i={ImagePlus} size={15} onClick={() => edit(true)}>
          <span>更换封面</span>
        </Btn>
      </div>
      {editor && (
        <CoverEditor scope={scope} cover={cover} show={show} title={title} close={() => edit(false)} />
      )}
    </>
  )
}
export function CoverEditor({
  scope,
  cover,
  show,
  title,
  close,
}: {
  scope: string
  cover?: Cover
  show: (c: Cover) => void
  title: string
  close: () => void
}) {
  const { show: toast } = useToast(),
    input = useRef<HTMLInputElement>(null)
  const [draft, set] = useState(cover),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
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
      set({ file, y: 50 })
    } catch {
      warn('图片无法读取，请换一张图片')
    } finally {
      URL.revokeObjectURL(url)
      wait(false)
    }
  }
  async function save() {
    covers.set(scope, draft || null)
    show(draft || null)
    close()
    let persisted = true
    try {
      await accessCover(scope, draft || null)
    } catch {
      persisted = false
    }
    toast(
      persisted ? (draft ? '封面已保存在本机' : '已恢复默认封面') : '浏览器存储不可用，仅本次有效',
      persisted ? 'success' : 'error',
    )
  }
  return (
    <Modal
      title="更换封面"
      close={close}
      actions={
        <>
          <Btn onClick={close}>取消</Btn>
          <Btn i={Check} cls="primary" onClick={save} disabled={busy}>
            应用封面
          </Btn>
        </>
      }
    >
      <div className="scene folioHero artPreview">
        <Art config={draft} />
        <div className="heroText">
          <small>封面预览</small>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="between artButtons">
        <Btn cls="outline" i={Upload} onClick={() => input.current?.click()} disabled={busy}>
          选择本地图片
        </Btn>
        <Btn
          i={RotateCcw}
          onClick={() => {
            set(null)
            warn('')
          }}
          disabled={busy || !draft}
        >
          恢复默认
        </Btn>
      </div>
      <input
        hidden
        type="file"
        ref={input}
        onChange={pick}
        accept="image/png,image/jpeg,image/webp,image/avif"
      />
      {draft && (
        <label className="single crop">
          上下位置 · {draft.y}%
          <input
            type="range"
            min="0"
            max="100"
            value={draft.y}
            onChange={(e) => set({ ...draft, y: +e.target.value })}
          />
        </label>
      )}
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}
      <small>
        仅更改当前页面。图片保存在本机浏览器，不会上传，请勿使用敏感图片。建议使用 8 MB 以内的横图。
      </small>
    </Modal>
  )
}
