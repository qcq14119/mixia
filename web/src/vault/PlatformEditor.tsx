import './platformForm.css'
import { useState } from 'react'
import { Check, ChevronDown, Globe2, X } from 'lucide-react'
import { platformColor } from '../utils'
import { api } from '../api'
import type { Platform } from '../types'
import { useToast } from '../Toast'
import { Brand, Btn, Icon, Modal, webAddress } from './ui'
import { presets, matchName, readIcon, writeIcon, suggestions, resolveBrand } from './platforms'

type Props = { entry?: Platform; close: () => void; saved: (id: number) => void }
export function PlatformEditor({ entry, close, saved }: Props) {
  const toast = useToast()
  const [name, setName] = useState(entry?.name ?? '')
  // undefined 跟随名称联想。空字符串表示用户主动清空，或原有记录没有网址。
  const [manual, setManual] = useState<string | undefined>(entry ? (entry.url ?? '') : undefined)
  const [color, tint] = useState(entry?.color ?? null)
  const [icon, choose] = useState(() => (entry ? readIcon(entry.id) : ''))
  const [picking, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const match = matchName(name)
  const address = manual ?? match?.url ?? ''
  const url = webAddress(address)
  const brand = resolveBrand(name, url, icon)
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
    toggle(false)
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) return warn('请填写平台名称')
    if (address.trim() && !url) return warn('请检查网址，仅支持不含登录凭证的 HTTP 或 HTTPS 地址')
    wait(true)
    try {
      let id = entry?.id
      if (entry) await api.updatePlatform(entry.id, { name: name.trim(), color, url: url || null })
      else id = (await api.createPlatform(name.trim(), color, url || null)).platform.id
      if (id === undefined) throw new Error('未获取到平台编号')
      try {
        if (icon !== readIcon(id)) writeIcon(id, icon)
        toast.success(entry ? '平台已保存' : '平台已创建')
      } catch {
        toast.info('平台已保存，当前浏览器无法保存图标偏好')
      }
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
        if (!busy) {
          if (picking) toggle(false)
          else close()
        }
      }}
      actions={
        <>
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn form="platform-form" type="submit" cls="primary" i={Check} disabled={busy}>
            保存平台
          </Btn>
        </>
      }
    >
      <form id="platform-form" onSubmit={submit} autoComplete="off" className="platformForm">
        <label className="single" htmlFor="platform-name">
          平台名称
        </label>
        <div className="platformName">
          <button
            type="button"
            className="pickBrand"
            aria-label="选择平台图标"
            aria-expanded={picking}
            title={'选择平台图标 · ' + (brand?.name || '首字')}
            onClick={() => toggle(!picking)}
          >
            {name.trim() || brand ? (
              <Brand p={{ name: name.trim(), color, url }} override={icon} size={32} />
            ) : (
              <Icon i={Globe2} size={20} />
            )}
            <Icon i={ChevronDown} size={13} />
          </button>
          <input
            id="platform-name"
            data-focus=""
            value={name}
            placeholder="如 GitHub、Google、Outlook"
            maxLength={80}
            onChange={(e) => rename(e.target.value)}
          />
        </div>
        {picking ? (
          <div className="iconChoices">
            <div className="between">
              <div className="inline">
                <Btn active={!icon} onClick={() => selectIcon('')}>
                  自动匹配
                </Btn>
                <Btn active={icon === 'initial'} onClick={() => selectIcon('initial')}>
                  名称首字
                </Btn>
              </div>
              <Btn label="收起图标" i={X} onClick={() => toggle(false)} />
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
                    aria-pressed={icon === p.name}
                    onClick={() => selectIcon(p.name)}
                  >
                    <Brand p={p} size={30} />
                  </button>
                ))}
            </div>
            <div className="between">
              <label className="inline">
                平台颜色
                <input
                  type="color"
                  value={platformColor(name, color || brand?.color)}
                  onChange={(e) => tint(e.target.value)}
                />
              </label>
              <Btn disabled={!color} onClick={() => tint(null)}>
                恢复默认色
              </Btn>
            </div>
            <small>自选图标仅保存在当前浏览器。</small>
          </div>
        ) : (
          !!options.length && (
            <div className="suggestions" aria-label="常用平台">
              {options.map((p) => (
                <button key={p.name} type="button" onClick={() => rename(p.name)}>
                  <Brand size={16} p={p} />
                  {p.name}
                </button>
              ))}
            </div>
          )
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
