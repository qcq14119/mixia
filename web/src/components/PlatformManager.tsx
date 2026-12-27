import { useState } from 'react'
import { GroupedManager, usePlatformFolders } from '../vault/ProjectGroups'
import { SortList } from '../vault/SortList'
import { FolderPlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { api } from '../api'
import type { Platform } from '../types'
import { Brand, Btn, Icon, Modal } from '../vault/ui'
import { PlatformEditor } from '../vault/PlatformEditor'
import { useToast } from '../Toast'

interface Props {
  notice?: React.ReactNode
  platforms: Platform[]
  onClose: () => void
  onChanged: () => Promise<void>
}

export default function PlatformManager({ notice, platforms, onClose, onChanged }: Props) {
  const folders = usePlatformFolders()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [editor, edit] = useState<{ entry?: Platform } | null>(null)
  const [deleting, setDeleting] = useState<Platform | null>(null)
  const [delMode, setDelMode] = useState<'migrate' | 'cascade'>('migrate')
  const [migrateTo, setMigrateTo] = useState<number | null>(null)
  const [error, warn] = useState('')
  const term = query.trim().toLowerCase()
  const list = platforms.filter((p) => [p.name, p.url, p.description, folders.groups.find(g => g.id === p.group_id)?.name].join(' ').toLowerCase().includes(term))
  function startDelete(p: Platform) {
    const other = platforms.find((x) => x.id !== p.id)
    setDeleting(p)
    setDelMode('cascade')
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
      if(deleting.account_count && delMode==='migrate')toast.success('已迁移账号，原平台已移入回收站')
    } catch (e) {
      warn(e instanceof Error ? e.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }
  function row(p: Platform, move?: React.ReactNode) {
    return <>
      <Brand p={p} size={36} />
      <span className="platformLabel" title={p.name}>{p.name}</span>
      <small>{p.account_count} 个账号</small>
      {move}
      <Btn
        label={'编辑' + p.name}
        title="编辑"
        i={Pencil}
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
    </>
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
                placeholder={folders.groups.length ? '搜索平台或分组' : '搜索平台、说明或网址'}
                aria-label={folders.groups.length ? '搜索平台、分组、说明或网址' : '搜索平台、说明或网址'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && <Btn i={X} label="清空搜索" onClick={() => setQuery('')} />}
            </div>
            <Btn i={FolderPlus} label="新建分组" onClick={() => folders.edit({ type: 'edit' })} />
            <Btn i={Plus} cls="primary" onClick={() => edit({})}>
              新建平台
            </Btn>
          </div>
          {folders.groups.length ? (
            <GroupedManager actions={folders} items={list} query={term} render={row} />
          ) : (
            <SortList items={list} kind="platforms" changed={onChanged} disabled={!!term||busy}>
              {p => row(p)}
            </SortList>
          )}
          {!list.length && <p className="muted">{term ? '没有匹配的平台' : '还没有平台，点击「新建平台」添加。'}</p>}
          {notice}
          {!!list.length && (
            <small>{term ? '清空搜索后可调整顺序。' : folders.groups.length ? '长按平台拖入其他分组，或长按分组名称调整顺序。' : '长按平台行上下拖动，松开自动保存。'}</small>
          )}
        </div>
      </Modal>
      {editor && (
        <PlatformEditor
          entry={editor.entry}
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
                移入回收站
              </Btn>
            </>
          }
        >
          <div className="deletePlatform">
            <p>将「{deleting.name}」移入回收站？可在 30 天内恢复。</p>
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
                  迁移到其他平台（恢复时不迁回）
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
                  连同账号一起移入回收站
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
