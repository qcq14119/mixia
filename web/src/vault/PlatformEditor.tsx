import './platformForm.css'
import { useRef, useState } from 'react'
import { Camera, Check, ChevronDown, ImagePlus, RotateCcw, X } from 'lucide-react'
import { makeAvatar } from './avatar'
import { api } from '../api'
import type { Platform } from '../types'
import { useToast } from '../Toast'
import { Brand, Btn, Icon, Modal, webAddress } from './ui'
import { presets, matchName, platformAvatar, suggestions, resolveBrand } from './platforms'

type Props = { entry?: Platform; showIcons?: boolean; close: () => void; saved: (id: number) => void }
export function PlatformEditor({ entry, close, saved, showIcons = false }: Props) {
  const toast = useToast()
  const [name, setName] = useState(entry?.name ?? '')
  // undefined 跟随名称联想。空字符串表示用户主动清空，或原有记录没有网址。
  const [manual, setManual] = useState<string | undefined>(entry ? (entry.url ?? '') : undefined)
  const [icon, choose] = useState(() => (entry ? platformAvatar(entry) : 'auto'))
  const [picking, toggle] = useState(showIcons)
  const [reading, setReading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const custom = icon.startsWith('data:image/png;base64,')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const match = matchName(name)
  const address = manual ?? match?.url ?? ''
  const url = webAddress(address)
  const brand = custom ? undefined : resolveBrand(name, url, icon)
  const options = entry && entry.name === name ? [] : suggestions(name)
  function rename(value: string) {
    setName(value)
    warn('')
  }
  function update(value?: string) {
    setManual(value)
    warn('')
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
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || reading) return
    if (!name.trim()) return warn('请填写平台名称')
    if (address.trim() && !url) return warn('请检查网址，仅支持不含登录凭证的 HTTP 或 HTTPS 地址')
    wait(true)
    try {
      let id = entry?.id
      if (entry)
        await api.updatePlatform(entry.id, {
          ...(name.trim() !== entry.name && { name: name.trim() }),
          ...(url !== (entry.url ?? '') && { url: url || null }),
          avatar: icon,
        })
      else id = (await api.createPlatform(name.trim(), icon, url || null)).platform.id
      if (id === undefined) throw new Error('未获取到平台编号')
      toast.success(entry ? '平台已保存' : '平台已创建')
      saved(id)
    } catch (e) {
      warn(e instanceof Error ? e.message : '保存失败')
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={entry ? '编辑平台' : '新建平台'}
      close={() => {
        if (!busy) close()
      }}
      actions={
        <>
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn form="platform-form" type="submit" cls="primary" i={Check} disabled={busy || reading}>
            保存平台
          </Btn>
        </>
      }
    >
      <form id="platform-form" onSubmit={submit} autoComplete="off" className="platformForm">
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
            aria-label="更换平台头像"
            title="上传头像"
            onClick={() => file.current?.click()}
            disabled={reading || busy}
          >
            <Brand p={{ name: name.trim(), url }} override={icon} size={62} />
            <span>
              <Icon i={Camera} size={13} />
            </span>
          </button>
          <div className="avatarControls">
            <div className="avatarCaption">
              <b>平台头像</b>
              <small aria-live="polite">
                {reading
                  ? '处理中…'
                  : custom
                    ? '自定义图片'
                    : icon === 'auto'
                      ? '自动匹配 · ' + (brand?.name || '名称首字')
                      : brand?.name || '名称首字'}
              </small>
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
                <Btn active={icon === 'auto'} disabled={reading} onClick={() => selectIcon('auto')}>
                  自动匹配
                </Btn>
                <Btn
                  active={icon === 'initial'}
                  disabled={reading}
                  onClick={() => selectIcon('initial')}
                >
                  名称首字
                </Btn>
              </div>
              <Btn label="收起头像" i={X} onClick={() => toggle(false)} />
            </div>
            <div className="iconGrid">
              {presets
                .filter((p) => p.name !== 'Outlook 工作版')
                .map((p) => (
                  <button
                    type="button"
                    key={p.name}
                    title={p.name}
                    aria-label={'使用' + p.name + '图标'}
                    aria-pressed={icon === 'preset:' + p.name}
                    disabled={reading}
                    onClick={() => selectIcon('preset:' + p.name)}
                  >
                    <Brand p={p} size={30} />
                  </button>
                ))}
            </div>
          </div>
        )}
        <label className="single" htmlFor="platform-name">
          平台名称
        </label>
        <input
          id="platform-name"
          data-focus={showIcons ? undefined : ''}
          value={name}
          placeholder="如 GitHub、Google、Outlook"
          maxLength={80}
          onChange={(e) => rename(e.target.value)}
        />
        {!!options.length && !picking && (
          <div className="suggestions" aria-label="常用平台">
            {options.map((p) => (
              <button key={p.name} type="button" onClick={() => rename(p.name)}>
                <Brand size={16} p={p} />
                {p.name}
              </button>
            ))}
          </div>
        )}
        <div className="between urlHeading">
          <label htmlFor="platform-url">平台网址</label>
          {match && manual === undefined && <small role="status">已自动填入，可修改</small>}
          {match && manual !== undefined && match.url !== url && (
            <button type="button" className="useSuggested" onClick={() => update()} title={match.url}>
              使用推荐网址
            </button>
          )}
        </div>
        <div className="platformAddress">
          <input
            id="platform-url"
            inputMode="url"
            placeholder="https://example.com"
            maxLength={4096}
            value={address}
            onChange={(e) => update(e.target.value)}
          />
          {address && <Btn i={X} label="清空平台网址" size={15} onClick={() => update('')} />}
        </div>
        {match && manual !== undefined && match.url !== url && (
          <small className="suggestedAddress">推荐网址　{match.url}</small>
        )}
        {error && (
          <div className="bad" role="alert">
            {error}
          </div>
        )}
        <small>网址选填，所属账号共用。省略协议时使用 HTTPS。</small>
      </form>
    </Modal>
  )
}
