import { useRef, useState } from 'react'
import { Camera, ChevronDown, ImagePlus, RotateCcw, X } from 'lucide-react'
import { makeAvatar } from './avatar'
import { Brand, Btn, Icon } from './ui'
import { presets, resolveBrand } from './platforms'
import { ProjectAvatar, projectGlyph, projectIcons } from './ProjectAvatar'
import './platformForm.css'

export function useAvatar(initial = 'auto') {
  const [icon, choose] = useState(initial)
  const [picking, toggle] = useState(false)
  const [reading, setReading] = useState(false)
  return { icon, choose, picking, toggle, reading, setReading }
}

export function AvatarPicker({ state, name, url, slot, busy, warn }: {
  state: ReturnType<typeof useAvatar>
  name: string
  url?: string
  slot?: number
  busy: boolean
  warn: (message: string) => void
}) {
  const { icon, choose, picking, toggle, reading, setReading } = state
  const project = slot !== undefined
  const kind = project ? '项目' : '平台'
  const file = useRef<HTMLInputElement>(null)
  const custom = icon.startsWith('data:image/png;base64,')
  const glyph = project ? projectGlyph(slot, icon) : undefined
  const brand = custom || glyph ? undefined : resolveBrand(name, url, icon)
  function caption() {
    if (reading) return '处理中…'
    if (custom) return '自定义图片'
    if (glyph) return (icon === 'auto' ? '默认 · ' : '') + glyph[1]
    return (icon === 'auto' ? '自动匹配 · ' : '') + (brand?.name || '名称首字')
  }
  function selectIcon(value: string) {
    choose(value)
    warn('')
    toggle(false)
  }
  async function upload(image?: File) {
    if (!image || reading || busy) return
    setReading(true)
    warn('')
    try {
      selectIcon(await makeAvatar(image))
    } catch (error) {
      toggle(false)
      warn(error instanceof Error ? error.message : '头像处理失败')
    } finally {
      setReading(false)
    }
  }
  return (
    <div className="avatarPicker">
      <div
        className="avatarBlock"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void upload(e.dataTransfer.files[0])
        }}
      >
        <button
          className="avatarPreview"
          type="button"
          aria-label={'更换' + kind + '头像'}
          title="上传头像"
          onClick={() => file.current?.click()}
          disabled={reading || busy}
        >
          {project ? (
            <ProjectAvatar project={{ name, avatar: icon, icon_slot: slot }} size={62} />
          ) : (
            <Brand p={{ name: name.trim(), url }} override={icon} size={62} />
          )}
          <span>
            <Icon i={Camera} size={13} />
          </span>
        </button>
        <div className="avatarControls">
          <div className="avatarCaption">
            <b>{kind}头像</b>
            <small aria-live="polite">{caption()}</small>
          </div>
          <div className="avatarButtons">
            <Btn
              i={ImagePlus}
              size={15}
              onClick={() => file.current?.click()}
              disabled={reading || busy}
            >
              {custom ? '更换图片' : '上传图片'}
            </Btn>
            <Btn
              aria-expanded={picking}
              active={picking}
              onClick={() => toggle(!picking)}
              disabled={reading || busy}
            >
              内置头像
              <Icon i={ChevronDown} size={13} />
            </Btn>
            {icon !== 'auto' && (
              <Btn
                i={RotateCcw}
                size={13}
                onClick={() => selectIcon('auto')}
                disabled={reading || busy}
              >
                恢复默认
              </Btn>
            )}
          </div>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          aria-label="选择头像文件"
          accept=".png,.jpg,.jpeg,.webp,.ico"
          onChange={(e) => {
            void upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      <small className="avatarHelp">可拖入 PNG、JPG、WebP 或 ICO 图片，最大 5 MB。</small>
      {picking && (
        <div className="iconChoices">
          <div className="between">
            <div className="inline">
              <Btn active={icon === 'auto'} disabled={reading || busy} onClick={() => selectIcon('auto')}>
                {project ? '默认图标' : '自动匹配'}
              </Btn>
              <Btn
                active={icon === 'initial'}
                disabled={reading || busy}
                onClick={() => selectIcon('initial')}
              >
                名称首字
              </Btn>
            </div>
            <Btn label="收起头像" i={X} onClick={() => toggle(false)} />
          </div>
          <div className="iconGrid">
            {project && (
              <div className="projectGlyphGrid">
                {projectIcons.map(([id, label, Glyph]) => (
                  <button
                    type="button"
                    key={id}
                    title={label}
                    aria-label={'使用' + label + '图标'}
                    aria-pressed={icon === 'icon:' + id}
                    disabled={reading || busy}
                    onClick={() => selectIcon('icon:' + id)}
                  >
                    <Icon i={Glyph} size={21} />
                  </button>
                ))}
              </div>
            )}
            {presets
              .filter((p) => p.name !== 'Outlook 工作版')
              .map((p) => (
                <button
                  type="button"
                  key={p.name}
                  title={p.name}
                  aria-label={'使用' + p.name + '图标'}
                  aria-pressed={icon === 'preset:' + p.name}
                  disabled={reading || busy}
                  onClick={() => selectIcon('preset:' + p.name)}
                >
                  <Brand p={p} size={30} />
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
