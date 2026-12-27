import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { Copy, FolderOpen, X } from 'lucide-react'
import { desktop } from '../api'
import { useToast } from '../Toast'
import type { Project } from '../types'
import { copyText } from '../utils'
import { Btn, directoryPath, Icon, triggerDirectoryOpen } from './ui'
import './projectDirectory.css'

const nativePicker = desktop && '__mixiaFolderPicker' in window

// Only a single user-initiated request can update this control. Discard late
// replies after closing an editor, changing rows or locking the vault.
function usePicker(onPick: (path: string) => void, fallback?: () => void) {
  const toast = useToast()
  const pending = useRef<AbortController>()
  useEffect(() => () => pending.current?.abort(), [])
  return () => {
    pending.current?.abort()
    const request = crypto.randomUUID().replace(/-/g, '')
    const controller = new AbortController()
    pending.current = controller
    window.addEventListener('mixia-folder-' + request, (event) => {
      const data = (event as CustomEvent<string>).detail
      if (data === '') return
      try {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        const path = directoryPath(new TextDecoder().decode(bytes))
        if (!path) {
          fallback?.()
          return toast.error('请选择本机磁盘上的文件夹')
        }
        onPick(path)
      } catch {
        fallback?.()
        toast.error('无法选择目录，请手动输入路径')
      }
    }, { once: true, signal: controller.signal })
    window.open('/#choose-directory-' + request, '_blank', 'noopener,noreferrer')
  }
}

export function AddressInput({ change, className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  change: (path: string) => void
}) {
  const pick = usePicker(change)
  return (
    <div className={className + ' pathInput'}>
      <input {...props} onChange={(e) => change(e.target.value)} />
      {nativePicker && <Btn i={FolderOpen} size={16} label="选择服务目录" onClick={pick} />}
    </div>
  )
}

export function ProjectName({ name, rename, path, change, focus }: {
  name: string
  rename: (name: string) => void
  path: string
  change: (path: string) => void
  focus: boolean
}) {
  const [typing, setTyping] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const show = typing || !!path
  function suggest(value: string) {
    if (name.trim()) return
    const base = directoryPath(value).split(/[\\/]/).pop()
    if (base && base !== '~' && base.length <= 80) rename(base)
  }
  const pick = usePicker((value) => {
    change(value)
    suggest(value)
    setTyping(false)
  }, typePath)
  function typePath() {
    setTyping(true)
    requestAnimationFrame(() => input.current?.focus())
  }
  return (
    <div className="projectLocation">
      <div className="projectNameLine">
        <label className="single">
          项目名称
          <input data-focus={focus ? '' : undefined} value={name} placeholder="如 山岚笔记"
            maxLength={80} onChange={(e) => rename(e.target.value)} />
        </label>
        <Btn cls="outline pickRoot" i={FolderOpen} onClick={nativePicker ? pick : typePath}>
          {nativePicker ? (path ? '更换目录' : '选择项目目录') : (show ? '编辑目录' : '填写项目目录')}
        </Btn>
      </div>
      {show && (
        <div className="rootPathLine">
          <Icon i={FolderOpen} size={16} />
          <label htmlFor="project-directory">项目目录</label>
          <input id="project-directory" ref={input} maxLength={4096} title={path}
            placeholder="输入本地目录的完整路径" value={path}
            onFocus={() => setTyping(true)}
            onChange={(e) => change(e.target.value)}
            onBlur={(e) => suggest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !name.trim() && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }} />
          <Btn i={X} label="解除目录关联" size={15} onClick={() => { change(''); setTyping(false) }} />
        </div>
      )}
    </div>
  )
}

export function ProjectDirectory({ project }: { project: Project }) {
  const [busy, wait] = useState(false)
  const toast = useToast()
  const path = project.directory
  if (!path) return null
  return (
    <div className="rootPathLine projectRoot">
      <button type="button" className="openRoot" title={path} aria-label="打开项目目录"
        disabled={busy} onClick={async () => {
          wait(true)
          try { await triggerDirectoryOpen(project, 'project', path, toast) }
          finally { wait(false) }
        }}>
        <Icon i={FolderOpen} size={16} />
        <b>项目目录</b>
        <span className="truncate" dir="auto">{path}</span>
      </button>
      <Btn i={Copy} label="复制目录路径" size={15} onClick={async () => {
        if (await copyText(path)) toast.success('已复制目录路径')
        else toast.error('复制失败，请手动复制')
      }} />
    </div>
  )
}
