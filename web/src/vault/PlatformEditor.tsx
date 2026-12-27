import { FolderSelect, usePlatformFolders } from './ProjectGroups'
import { AvatarPicker, useAvatar } from './AvatarPicker'
import { DescriptionField } from './Description'
import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { api } from '../api'
import type { Platform } from '../types'
import { useToast } from '../Toast'
import { Brand, Btn, Modal, webAddress } from './ui'
import { matchName, platformAvatar, suggestions } from './platforms'

type Props = { groupId?: number; entry?: Platform; close: () => void; saved: (id: number) => void }
export function PlatformEditor({ entry, groupId, close, saved }: Props) {
  const { groups } = usePlatformFolders()
  const [folder, setFolder] = useState(entry?.group_id ?? groupId ?? 0)
  const toast = useToast()
  const [description, describe] = useState(entry?.description ?? '')
  const [name, setName] = useState(entry?.name ?? '')
  // undefined 跟随名称联想。空字符串表示用户主动清空，或原有记录没有网址。
  const [manual, setManual] = useState<string | undefined>(entry ? (entry.url ?? '') : undefined)
  const avatar = useAvatar(entry ? platformAvatar(entry) : 'auto')
  const { icon, reading, picking } = avatar
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const match = matchName(name)
  const address = manual ?? match?.url ?? ''
  const url = webAddress(address)
  const options = entry && entry.name === name ? [] : suggestions(name)
  function rename(value: string) {
    setName(value)
    warn('')
  }
  function update(value?: string) {
    setManual(value)
    warn('')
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
          ...(description !== (entry.description ?? '') && { description }),
          ...(folder !== (entry.group_id ?? 0) && { group_id: folder || null, previous_group_id: entry.group_id }),
          avatar: icon,
        })
      else id = (await api.createPlatform(name.trim(), icon, url || null, description, folder || null)).platform.id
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
        <AvatarPicker state={avatar} name={name} url={url} busy={busy} warn={warn} />
        <label className="single" htmlFor="platform-name">
          平台名称
        </label>
        <input
          id="platform-name"
          data-focus=""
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
        <FolderSelect groups={groups} value={folder} onChange={setFolder} />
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
        <small>该平台的账号共用此网址。省略协议时使用 HTTPS。</small>
        <DescriptionField kind="平台" value={description} change={describe} />
      </form>
    </Modal>
  )
}
