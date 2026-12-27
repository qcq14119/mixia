import { useEffect, useRef, useState } from 'react'
import { Download, FileUp, RotateCcw, ShieldCheck } from 'lucide-react'
import { desktop, request, setToken } from '../api'
import { downloadBlob } from '../utils'
import { accessCover } from './coverStore'
import { Btn, Icon, Modal } from './ui'
import './backup.css'

type Settings = {
  lastSelection: string
  selectionFailed: boolean
  managed: boolean
  folder: string
  days: number
  keep: number
  error: boolean
  files: { name: string; created: number; auto: boolean }[]
}
type Summary = {
  created: number
  accounts: number
  platforms: number
  projects: number
  services: number
  recycled: number
  appearance: boolean
  fingerprint: string
}
type Source = { label: string; name?: string; file?: string }
const date = (stamp: number) => new Date(stamp).toLocaleString('zh-CN', { hour12: false })
const folds = 'account-manager:group-collapsed'

async function appearance() {
  const cover = await accessCover()
  const image =
    cover &&
    (await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(Error('封面读取失败'))
      r.readAsDataURL(cover.file)
    }))
  return JSON.stringify({
    theme: localStorage.getItem('am:theme'),
    folds: JSON.parse(localStorage.getItem(folds) || '[]'),
    cover: cover && { ...cover, file: image },
  })
}
async function applyAppearance(text: string) {
  const { cover, theme, folds: groupIds } = JSON.parse(text)
  if (cover) {
    const match = /^data:(image\/(?:jpeg|png|webp|avif));base64,(.+)$/.exec(cover.file)
    if (!match || !Number.isFinite(cover.y)) throw Error()
    const file = new File([Uint8Array.from(atob(match[2]), (v) => v.charCodeAt(0))], 'cover', {
      type: match[1],
    })
    if (file.size > 8 * 1024 * 1024) throw Error()
    const image = await createImageBitmap(file)
    const { width, height } = image
    image.close()
    const crop = cover.crop
    if (
      crop &&
      (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) ||
        crop.width <= 0 ||
        crop.height <= 0)
    )
      throw Error()
    await accessCover({ file, y: cover.y, crop, image: { width, height } })
  } else await accessCover(null)
  localStorage.setItem('am:theme', theme === 'dark' ? 'dark' : 'light')
  if (Array.isArray(groupIds))
    localStorage.setItem(folds, JSON.stringify(groupIds.filter(Number.isSafeInteger)))
}

export function BackupPanel({ back, close }: { back: () => void; close: () => void }) {
  const [settings, set] = useState<Settings>()
  const [source, choose] = useState<Source>()
  const [summary, preview] = useState<Summary>()
  const [password, unlock] = useState('')
  const [current, confirm] = useState('')
  const [include, includeLook] = useState(false)
  const [look, setLook] = useState(false)
  const [error, warn] = useState('')
  const [notice, notify] = useState('')
  const [done, finish] = useState('')
  const [busy, wait] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let live = true
    request<Settings>('/backups')
      .then((v) => {
        if (live) set(v)
      })
      .catch(() => {
        if (live) warn('无法读取备份设置')
      })
    return () => {
      live = false
    }
  }, [])
  function run(work: () => Promise<void>) {
    if (busy) return
    wait(true)
    warn('')
    notify('')
    work()
      .catch((e) => warn(e instanceof Error ? e.message : '操作失败，请重试'))
      .finally(() => wait(false))
  }
  function start(item?: Source) {
    choose(item)
    unlock('')
    confirm('')
    preview(undefined)
    setLook(false)
    warn('')
    notify('')
  }
  function change(days: number, keep: number) {
    run(async () =>
      set(await request<Settings>('/backups/settings', { method: 'POST', body: { days, keep } })),
    )
  }
  function chooseFolder(action: 'pick' | 'reset') {
    run(async () => {
      const id = crypto.randomUUID().replace(/-/g, '')
      const result = await new Promise<string>((resolve, reject) => {
        const reply = (event: Event) => {
          clearTimeout(timeout)
          resolve((event as CustomEvent<string>).detail)
        }
        const timeout = setTimeout(() => {
          window.removeEventListener('mixia-folder-' + id, reply)
          reject(Error('请重新打开设置确认目录'))
        }, 180000)
        window.addEventListener('mixia-folder-' + id, reply, { once: true })
        window.open('/#backup-' + action + '-' + id, '_blank', 'noopener,noreferrer')
      })
      if (!result) return
      if (result === 'ok') {
        for (let i = 0; i < 15; i++) {
          const next = await request<Settings>('/backups')
          if (next.lastSelection === id) {
            set(next)
            if (next.selectionFailed) throw Error('无法使用此目录，请选择本机可写入的文件夹')
            return
          }
          await new Promise((r) => setTimeout(r, 100))
        }
      }
      throw Error('更换失败，请检查目录权限并重试')
    })
  }
  function download(name?: string) {
    run(async () => {
      const res = await request<Response>('/backups/download', {
        method: 'POST',
        raw: true,
        body: { name, appearance: !name && include ? await appearance() : undefined },
      })
      downloadBlob(
        await res.blob(),
        name || '密匣-' + new Date().toISOString().replace(/[:.]/g, '-') + '.mixia',
      )
      notify('已请求下载，请确认备份文件已保存。')
    })
  }
  function submit() {
    run(async () => {
      const body = { name: source?.name, file: source?.file, password }
      if (!summary) {
        preview(await request<Summary>('/backups/inspect', { method: 'POST', body }))
        return
      }
      const result = await request<{ look?: string }>('/backups/restore', {
        method: 'POST',
        body: {
          ...body,
          confirm: summary.fingerprint,
          currentPassword: current,
          appearance: look,
          previousLook: look ? await appearance() : undefined,
        },
      })
      setToken(null)
      start()
      try {
        if (result.look) await applyAppearance(result.look)
        finish('已恢复账号库。请用当前主密码重新解锁。')
      } catch {
        finish('账号库已恢复，未能完整应用本机外观。请用当前主密码重新解锁。')
      }
    })
  }
  const dismiss = () => {
    if (!busy) done ? window.location.reload() : close()
  }
  return (
    <Modal
      title={source ? '从备份恢复' : '备份与恢复'}
      close={dismiss}
      actions={
        done ? (
          <Btn cls="primary" onClick={dismiss}>
            重新解锁
          </Btn>
        ) : (
          <>
            <Btn onClick={() => (source ? start() : back())} disabled={busy}>
              {source ? '返回' : '返回设置'}
            </Btn>
            {source && (
              <Btn
                cls={summary ? 'danger' : 'primary'}
                disabled={busy || !password || (!!summary && !current)}
                onClick={submit}
              >
                {busy ? '处理中…' : summary ? '确认替换并锁定' : '验证并预览'}
              </Btn>
            )}
          </>
        )
      }
    >
      <div className="backupPanel">
        {done ? (
          <p role="status">{done}</p>
        ) : source ? (
          <>
            <strong className="truncate">{source.label}</strong>
            {!summary ? (
              <label>
                备份时的主密码
                <input
                  type="password"
                  data-focus
                  autoFocus
                  autoComplete="off"
                  value={password}
                  onChange={(e) => unlock(e.target.value)}
                  disabled={busy}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && password) submit()
                  }}
                />
              </label>
            ) : (
              <>
                <small>{date(summary.created)} 创建</small>
                <div className="backupCounts">
                  {[
                    ['账号', summary.accounts],
                    ['平台', summary.platforms],
                    ['项目', summary.projects],
                    ['服务', summary.services],
                  ].map(([k, n]) => (
                    <div key={k}>
                      <strong>{n}</strong>
                      <small>{k}</small>
                    </div>
                  ))}
                </div>
                {!!summary.recycled && <small>另含 {summary.recycled} 条回收站记录，保留原删除时间。</small>}
                <p>恢复会替换当前账号库，不会合并。开始前会自动保存原库，恢复后沿用当前主密码。</p>
                {summary.appearance && (
                  <label>
                    <input type="checkbox" checked={look} onChange={(e) => setLook(e.target.checked)} />
                    同时恢复封面与外观
                  </label>
                )}
                <label>
                  输入当前主密码确认
                  <input
                    type="password"
                    autoComplete="off"
                    value={current}
                    onChange={(e) => confirm(e.target.value)}
                    disabled={busy}
                  />
                </label>
              </>
            )}
          </>
        ) : (
          <>
            <section>
              <h4>
                <Icon i={ShieldCheck} />
                完整备份
              </h4>
              <small>包含账号、平台、项目及分组、服务、关联信息和回收站。恢复 .mixia 文件需要备份时的主密码。</small>
              <label>
                <input
                  type="checkbox"
                  checked={include}
                  onChange={(e) => includeLook(e.target.checked)}
                  disabled={busy}
                />
                包含本机封面、主题与分组折叠状态
              </label>
              {include && !desktop && <small>勾选后会将本机外观发送至当前密匣服务器打包。</small>}
              <div className="backupActions">
                <Btn i={Download} cls="primary" disabled={busy} onClick={() => download()}>
                  下载备份
                </Btn>
                <Btn i={FileUp} cls="outline" disabled={busy} onClick={() => picker.current?.click()}>
                  从文件恢复
                </Btn>
              </div>
              <input
                hidden
                type="file"
                ref={picker}
                accept=".mixia"
                aria-label="选择备份文件"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file)
                    run(async () => {
                      if (file.size > 64 * 1024 * 1024 || !file.name.toLowerCase().endsWith('.mixia'))
                        throw Error('请选择 64 MB 以内的 .mixia 文件')
                      start({ label: file.name, file: await file.text() })
                    })
                }}
              />
              {notice && <small role="status">{notice}</small>}
            </section>
            {settings && (
              <section>
                <div className="between">
                  <h4>自动备份</h4>
                  <select
                    aria-label="备份频率"
                    value={settings.days}
                    disabled={busy}
                    onChange={(e) => change(Number(e.target.value), settings.keep)}
                  >
                    <option value={0}>关闭</option>
                    <option value={1}>每天</option>
                    <option value={7}>每周</option>
                  </select>
                </div>
                {!!settings.days && (
                  <div className="between">
                    自动备份保留数量
                    <select
                      aria-label="备份保留数量"
                      value={settings.keep}
                      disabled={busy}
                      onChange={(e) => change(settings.days, Number(e.target.value))}
                    >
                      {[3, 7, 14, 30].map((n) => (
                        <option value={n} key={n}>
                          {n} 份
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <small>解锁期间按设定频率备份账号库，不含本机外观。建议另存一份到其他设备。</small>
                <div className="backupPath">
                  <small>
                    {settings.managed ? '使用部署时指定的目录' : settings.folder || '数据目录 / backups'}
                  </small>
                  {desktop && !settings.managed && (
                    <>
                      <Btn disabled={busy} onClick={() => chooseFolder('pick')}>
                        更换目录
                      </Btn>
                      {settings.folder && (
                        <Btn disabled={busy} onClick={() => chooseFolder('reset')}>
                          恢复默认
                        </Btn>
                      )}
                    </>
                  )}
                </div>
                {desktop && !settings.folder && !settings.managed && (
                  <Btn
                    onClick={() => window.open('/#open-data-directory', '_blank', 'noopener,noreferrer')}
                  >
                    打开数据目录
                  </Btn>
                )}
                {desktop && settings.folder && (
                  <small>此目录仅在这台电脑上使用，原位置的备份可通过文件恢复。</small>
                )}
                {settings.error && <p className="bad">无法读取或写入备份，请检查目录权限和剩余空间。</p>}
              </section>
            )}
            {!!settings?.files.length && (
              <section>
                <h4>备份记录</h4>
                {settings.files.map((file) => (
                  <div className="backupFile" key={file.name}>
                    <div>
                      {file.auto ? '自动备份' : '恢复前的原库'}
                      <small>{date(file.created)}</small>
                    </div>
                    <Btn
                      i={Download}
                      label="下载这份备份"
                      onClick={() => download(file.name)}
                      disabled={busy}
                    />
                    <Btn
                      i={RotateCcw}
                      onClick={() => start({ label: date(file.created), name: file.name })}
                      disabled={busy}
                    >
                      恢复
                    </Btn>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
        {error && (
          <div className="bad" role="alert">
            {error}
          </div>
        )}
      </div>
    </Modal>
  )
}
