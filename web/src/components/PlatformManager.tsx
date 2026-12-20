import { useState } from 'react'
import { Camera, ChevronDown, ChevronUp, Globe2, Plus, Search, Trash2, X } from 'lucide-react'
import { api } from '../api'
import type { Platform } from '../types'
import { Brand, Btn, Icon, Modal } from '../vault/ui'
import { PlatformEditor } from '../vault/PlatformEditor'
import { useToast } from '../Toast'

interface Props {
  platforms: Platform[]
  onClose: () => void
  onChanged: () => Promise<void>
}

export default function PlatformManager({ platforms, onClose, onChanged }: Props) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [editor, edit] = useState<{ entry?: Platform; showIcons?: boolean } | null>(null)
  const [deleting, setDeleting] = useState<Platform | null>(null)
  const [delMode, setDelMode] = useState<'migrate' | 'cascade'>('migrate')
  const [migrateTo, setMigrateTo] = useState<number | null>(null)
  const [error, warn] = useState('')
  const term = query.trim().toLowerCase()
  const list = platforms.filter((p) => [p.name, p.url].join(' ').toLowerCase().includes(term))
  async function rename(p: Platform, input: HTMLInputElement) {
    const name = input.value.trim()
    input.value = name || p.name
    if (!name || name === p.name) return
    try {
      await api.updatePlatform(p.id, { name })
      await onChanged()
    } catch (e) {
      input.value = p.name
      toast.error(e instanceof Error ? e.message : '改名失败')
    }
  }
  async function move(index: number, dir: -1 | 1) {
    if (term || busy) return
    const ids = platforms.map((p) => p.id)
    const target = index + dir
    if (target < 0 || target >= ids.length) return
    const current = ids[index]
    ids[index] = ids[target]
    ids[target] = current
    setBusy(true)
    try {
      await api.reorderPlatforms(ids)
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '调序失败')
    } finally {
      setBusy(false)
    }
  }
  function startDelete(p: Platform) {
    const other = platforms.find((x) => x.id !== p.id)
    setDeleting(p)
    setDelMode(p.account_count && other ? 'migrate' : 'cascade')
    setMigrateTo(other?.id ?? null)
    warn('')
  }
  async function confirmDelete() {
    if (!deleting || busy) return
    setBusy(true)
    try {
      if (!deleting.account_count) await api.deletePlatform(deleting.id)
      else if (delMode === 'migrate') {
        if (!migrateTo) return warn('请选择迁移目标平台')
        await api.deletePlatform(deleting.id, 'migrate', migrateTo)
      } else await api.deletePlatform(deleting.id, 'cascade')
      setDeleting(null)
      await onChanged()
      toast.success('平台已删除')
    } catch (e) {
      warn(e instanceof Error ? e.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Modal
        title="管理平台"
        close={() => {
          if (!busy) onClose()
        }}
      >
        <div className="managePlatforms">
          <div className="between managementTop">
            <div className="searchbox">
              <Icon i={Search} size={16} />
              <input
                type="search"
                placeholder="搜索平台或网址"
                aria-label="搜索平台或网址"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && <Btn i={X} label="清空搜索" onClick={() => setQuery('')} />}
            </div>
            <Btn i={Plus} cls="primary" onClick={() => edit({})}>
              新建平台
            </Btn>
          </div>
          <div className="scroll platformRows">
            {list.map((p, i) => (
              <div key={p.id} className="platformRow">
                <div className="sortPlatform">
                  <Btn
                    label={'上移' + p.name}
                    i={ChevronUp}
                    size={14}
                    disabled={busy || !!term || i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <Btn
                    label={'下移' + p.name}
                    i={ChevronDown}
                    size={14}
                    disabled={busy || !!term || i === list.length - 1}
                    onClick={() => move(i, 1)}
                  />
                </div>
                <button
                  type="button"
                  className="changeAvatar"
                  title={'更换' + p.name + '头像'}
                  aria-label={'更换' + p.name + '头像'}
                  onClick={() => edit({ entry: p, showIcons: true })}
                >
                  <Brand p={p} size={36} />
                  <span>
                    <Icon i={Camera} size={16} />
                  </span>
                </button>
                <input
                  className="platformRename"
                  aria-label={'重命名' + p.name}
                  key={p.name}
                  defaultValue={p.name}
                  maxLength={80}
                  onBlur={(e) => void rename(p, e.currentTarget)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Escape' && e.currentTarget.value !== p.name) {
                      e.preventDefault()
                      e.currentTarget.value = p.name
                      e.currentTarget.blur()
                    }
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
                <small>{p.account_count} 个账号</small>
                <Btn
                  label={'编辑' + p.name + '网址'}
                  i={Globe2}
                  size={16}
                  cls={p.url ? 'siteSet' : ''}
                  onClick={() => edit({ entry: p })}
                />
                <Btn
                  label={'删除平台' + p.name}
                  i={Trash2}
                  size={16}
                  cls="removePlatform"
                  onClick={() => startDelete(p)}
                />
              </div>
            ))}
            {!list.length && (
              <p className="muted">{term ? '没有匹配的平台' : '还没有平台，点击「新建平台」添加。'}</p>
            )}
          </div>
          {!!list.length && (
            <small>{term ? '清空搜索后可调整顺序。' : '点击头像更换图片，点击名称可直接改名。'}</small>
          )}
        </div>
      </Modal>
      {editor && (
        <PlatformEditor
          entry={editor.entry}
          showIcons={editor.showIcons}
          close={() => edit(null)}
          saved={() => {
            if (!editor.entry) setQuery('')
            edit(null)
            void onChanged()
          }}
        />
      )}
      {deleting && (
        <Modal
          title="删除平台"
          close={() => {
            if (!busy) setDeleting(null)
          }}
          actions={
            <>
              <Btn onClick={() => setDeleting(null)} disabled={busy}>
                取消
              </Btn>
              <Btn cls="destructive" onClick={confirmDelete} disabled={busy}>
                确认删除
              </Btn>
            </>
          }
        >
          <div className="deletePlatform">
            <p>确认删除「{deleting.name}」吗？</p>
            {!!deleting.account_count && (
              <>
                <p>此平台有 {deleting.account_count} 个账号。请选择如何处理这些账号。</p>
                <label className="inline">
                  <input
                    type="radio"
                    name="delmode"
                    checked={delMode === 'migrate'}
                    disabled={!migrateTo}
                    onChange={() => setDelMode('migrate')}
                  />
                  迁移到其他平台
                </label>
                {delMode === 'migrate' && (
                  <select
                    aria-label="迁移目标平台"
                    value={migrateTo ?? ''}
                    onChange={(e) => setMigrateTo(Number(e.target.value))}
                  >
                    {platforms
                      .filter((p) => p.id !== deleting.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                )}
                <label className="inline bad">
                  <input
                    type="radio"
                    name="delmode"
                    checked={delMode === 'cascade'}
                    onChange={() => setDelMode('cascade')}
                  />
                  连同账号一起删除，无法恢复
                </label>
              </>
            )}
            {error && (
              <p className="bad" role="alert">
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
