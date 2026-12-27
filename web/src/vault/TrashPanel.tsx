import { useEffect, useState } from 'react'
import { Boxes, Folder, KeyRound, Layers3, RotateCcw, Search, Trash2, Undo2 } from 'lucide-react'
import { request } from '../api'
import { useToast } from '../Toast'
import { Btn, Icon, Modal } from './ui'
import type { Project, Platform } from '../types'
import './trash.css'

const types = { account: '账号', platform: '平台', project: '项目', service: '服务' }
const icons = { account: KeyRound, platform: Layers3, project: Folder, service: Boxes }
type Item = {
  id: number
  kind: keyof typeof types
  owner?: number
  name: string
  info: string
  deleted: number
  expires: number
}
type Action = 'purge' | 'restore'
function apply(action: Action, ids: number[], target?: number) {
  return request('/trash/' + action, { method: 'POST', body: { ids, target } })
}
function message(e: unknown) {
  return e instanceof Error ? e.message : '操作失败，请重试'
}

export function useUndo(changed: () => Promise<void>) {
  const [ids, set] = useState<number[]>([])
  const toast = useToast()
  useEffect(() => {
    let timer: number
    function moved(event: Event) {
      const next = (event as CustomEvent<number[]>).detail
      set(next)
      clearTimeout(timer)
      timer = window.setTimeout(() => set([]), 6500)
    }
    window.addEventListener('mixia-recycle', moved)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mixia-recycle', moved)
    }
  }, [])
  if (!ids.length) return null
  const undo = async () => {
    set([])
    try {
      await apply('restore', ids)
      await changed()
      toast.success('已恢复')
    } catch (e) {
      toast.error(message(e))
    }
  }
  return (
    <div className="undoTrash" role="status">
      {ids.length > 1 ? ids.length + ' 项已移入回收站' : '已移入回收站'}
      <Btn i={Undo2} onClick={undo}>
        撤销
      </Btn>
    </div>
  )
}

export function TrashPanel({
  projects,
  platforms,
  close,
  changed,
}: {
  projects: Project[]
  platforms: Platform[]
  close: () => void
  changed: () => Promise<void>
}) {
  const [items, set] = useState<Item[]>()
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const [selection, select] = useState<number[]>([])
  const [confirm, ask] = useState<{ action: Action; rows: Item[] } | null>(null)
  const [target, assign] = useState<number>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [status, notify] = useState('')
  const load = () =>
    request<{ items: Item[] }>('/trash')
      .then((r) => set(r.items))
      .catch((e) => warn(message(e)))
  useEffect(() => {
    void load()
  }, [])
  const visible =
    items?.filter(
      (i) =>
        (!kind || i.kind === kind) &&
        (i.name + ' ' + i.info).toLowerCase().includes(query.trim().toLowerCase()),
    ) ?? []
  const all = !!visible.length && visible.every((i) => selection.includes(i.id))
  const checked = visible.filter((i) => selection.includes(i.id))
  const choices = (i: Item) => (i.kind === 'service' ? projects : i.kind === 'account' ? platforms : null)
  const missing = (i: Item) => choices(i)?.every((x) => x.id !== i.owner)
  const restore = confirm?.action === 'restore'
  const single = confirm?.rows.length === 1 ? confirm.rows[0] : undefined
  const options = restore && single && missing(single) ? choices(single) : null
  async function run(action: Action, rows: Item[], to?: number) {
    if (busy) return
    wait(true)
    warn('')
    notify('')
    try {
      await apply(
        action,
        rows.map((r) => r.id),
        to,
      )
      select([])
      ask(null)
      assign(undefined)
      notify((action === 'purge' ? '已永久删除 ' : '已恢复 ') + rows.length + ' 项')
      await load()
      if (action === 'restore') await changed()
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  function start(action: Action, rows: Item[]) {
    warn('')
    notify('')
    assign(undefined)
    if (action === 'restore' && !rows.some(missing)) void run(action, rows)
    else ask({ action, rows })
  }
  function cancel() {
    ask(null)
    warn('')
    assign(undefined)
  }
  return (
    <Modal
      title="回收站"
      close={() => {
        if (!busy) confirm ? cancel() : close()
      }}
      actions={
        confirm ? (
          <>
            <Btn onClick={cancel} disabled={busy}>
              取消
            </Btn>
            <Btn
              cls={restore ? 'primary' : 'destructive'}
              disabled={busy || (!!options && !target)}
              onClick={() => run(confirm.action, confirm.rows, target)}
            >
              {restore ? '确认恢复' : '确认永久删除'}
            </Btn>
          </>
        ) : (
          <>
            <small className="trashStatus" role="status">
              {status || (checked.length ? '已选 ' + checked.length + ' 项' : '保留 30 天，到期自动清理')}
            </small>
            {checked.length ? (
              <>
                <Btn i={RotateCcw} onClick={() => start('restore', checked)} disabled={busy}>
                  恢复
                </Btn>
                <Btn cls="danger" disabled={busy} onClick={() => start('purge', checked)}>
                  永久删除
                </Btn>
              </>
            ) : (
              <Btn
                cls="danger"
                disabled={busy || !items?.length || !!kind || !!query}
                onClick={() => start('purge', items!)}
              >
                清空回收站
              </Btn>
            )}
          </>
        )
      }
    >
      <div className="trashBody">
        {confirm ? (
          <div className="trashConfirm">
            {restore ? (
              options ? (
                <>
                  <p>
                    原{single?.kind === 'account' ? '平台' : '项目'}
                    不存在。请先恢复原记录，或选择其他位置恢复「{single?.name}」。
                  </p>
                  <select
                    value={target ?? ''}
                    aria-label="恢复位置"
                    onChange={(e) => assign(Number(e.target.value))}
                  >
                    <option value="">选择恢复位置</option>
                    {options.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <p>部分记录的原项目或平台已删除。若已一并选中，可一起恢复，否则请分开恢复。</p>
              )
            ) : (
              <p>
                永久删除{single ? '「' + single.name + '」' : '这 ' + confirm.rows.length + ' 项'}
                及所含数据？此操作无法撤销。
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="trashTools">
              <div className="searchbox">
                <Icon i={Search} />
                <input
                  autoComplete="off"
                  type="search"
                  placeholder="搜索回收站"
                  aria-label="搜索回收站"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value)
                    select([])
                    notify('')
                  }}
                />
              </div>
              <select
                aria-label="筛选回收站"
                value={kind}
                onChange={(e) => {
                  filter(e.target.value)
                  select([])
                  notify('')
                }}
              >
                <option value="">全部类型</option>
                {Object.entries(types).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            {visible.length ? (
              <>
                <label className="trashAll">
                  <input
                    type="checkbox"
                    checked={all}
                    onChange={() => {
                      select(all ? [] : visible.map((i) => i.id))
                      notify('')
                    }}
                  />
                  全选 · {visible.length} 项
                </label>
                <div className="scroll trashList">
                  {visible.map((i) => (
                    <div key={i.id} className="trashRow">
                      <input
                        type="checkbox"
                        aria-label={'选择' + i.name}
                        checked={selection.includes(i.id)}
                        onChange={() => {
                          select(
                            selection.includes(i.id)
                              ? selection.filter((x) => x !== i.id)
                              : [...selection, i.id],
                          )
                          notify('')
                        }}
                      />
                      <Icon i={icons[i.kind]} size={19} />
                      <div className="trashLabel">
                        <strong className="truncate" title={i.name}>
                          {i.name}
                        </strong>
                        <small className="truncate" title={i.info}>
                          {types[i.kind]} · {i.info}
                        </small>
                      </div>
                      <small className="trashDays" title={new Date(i.deleted).toLocaleString() + ' 删除'}>
                        剩余 {Math.max(1, Math.ceil((i.expires - Date.now()) / 86400000))} 天
                      </small>
                      <Btn
                        i={RotateCcw}
                        label={'恢复' + i.name}
                        title="恢复"
                        disabled={busy}
                        onClick={() => start('restore', [i])}
                      />
                      <Btn
                        i={Trash2}
                        label={'永久删除' + i.name}
                        title="永久删除"
                        disabled={busy}
                        onClick={() => start('purge', [i])}
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="trashEmpty">
                <Icon i={Trash2} size={32} />
                <p>
                  {items
                    ? query || kind
                      ? '没有匹配的记录'
                      : '回收站是空的'
                    : error
                      ? '加载失败'
                      : '正在读取…'}
                </p>
              </div>
            )}
          </>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
