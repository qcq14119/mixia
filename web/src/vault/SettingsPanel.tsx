import { useState, type FormEvent } from 'react'
import { BackupPanel } from './BackupPanel'
import { Archive, ArrowUpRight, ChevronRight, Monitor, KeyRound, RefreshCw, CalendarClock } from 'lucide-react'
import { version } from '../../package.json'
import { api, desktop } from '../api'
import { Btn, Icon, Modal } from './ui'
import type { UpdateState } from './updates'
import './settings.css'

type Props = { close: () => void; changed: () => void }

export function SettingsPanel({ close, changed, updates }: Props & { updates?: UpdateState }) {
  const [editing, edit] = useState(false)
  const [backup, showBackup] = useState(false)
  if (backup) return <BackupPanel close={close} back={() => showBackup(false)} />
  if (editing) return <PasswordPanel close={close} back={() => edit(false)} changed={changed} />
  const build = '__mixiaBuild' in window && typeof window.__mixiaBuild === 'string' ? window.__mixiaBuild : ''
  const preview = '__mixiaPreview' in window && window.__mixiaPreview === true
  return (
    <Modal title="设置" close={close}>
      <div className="appSettings">
        <div className="settingsBrand">
          <img src="/dt.ico" width={48} height={48} alt="" />
          <div>
            <strong>密匣</strong>
            <small>
              {desktop ? '桌面便携版' : '网页版'} · {preview ? '本地预览' : 'v' + version}
              {build && ' · ' + build}
            </small>
          </div>
        </div>
        <div className="settingsRows">
          <Btn i={KeyRound} onClick={() => edit(true)}>
            修改主密码 <Icon i={ChevronRight} />
          </Btn>
          <Btn i={Archive} onClick={() => showBackup(true)}>
            备份与恢复 <Icon i={ChevronRight} />
          </Btn>
          {desktop ? (
            <>
              <Btn i={Monitor} onClick={() => window.open('/#create-shortcut', '_blank', 'noopener,noreferrer')}>
                创建桌面快捷方式 <Icon i={ChevronRight} />
              </Btn>
              <Btn i={RefreshCw} onClick={() => window.open('/#check-for-updates', '_blank', 'noopener,noreferrer')}>
                检查更新
                {updates?.version && <span className="updateVersion">v{updates.version} 可用</span>}
                <Icon i={ChevronRight} />
              </Btn>
              {updates && (
                <Btn
                  i={CalendarClock}
                  role="switch"
                  aria-checked={updates.enabled}
                  onClick={() => window.open(updates.enabled ? '/#auto-update-off' : '/#auto-update-on', '_blank', 'noopener,noreferrer')}
                >
                  每天自动检查更新
                  <span className="updateSwitch" aria-hidden="true" />
                </Btn>
              )}
            </>
          ) : (
            <Btn i={RefreshCw} onClick={() => window.open('https://github.com/qcq14119/mixia/releases/latest', '_blank', 'noopener,noreferrer')}>
              查看最新版本 <Icon i={ArrowUpRight} />
            </Btn>
          )}
        </div>
        {!desktop && (
          <small>网页版请在部署端更新。若使用 Git 克隆，请先停止服务，再拉取更新并重新启动。</small>
        )}
      </div>
    </Modal>
  )
}

function PasswordPanel({ close, back, changed }: Props & { back: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!next.trim()) return warn('请输入新主密码')
    if (next !== repeat) return warn('两次输入的新主密码不一致')
    if (next === current) return warn('新主密码与当前主密码相同')
    warn('')
    wait(true)
    try {
      await api.changePassword(current, next)
      changed()
    } catch (e) {
      warn(e instanceof Error ? e.message : '修改失败，请重试')
      wait(false)
    }
  }
  return (
    <Modal
      title="修改主密码"
      close={() => !busy && close()}
      actions={
        <>
          <Btn onClick={back} disabled={busy}>返回设置</Btn>
          <button className="btn primary" type="submit" form="change-master" disabled={busy || !current || !next || !repeat}>
            {busy ? '正在重新加密…' : '保存并锁定'}
          </button>
        </>
      }
    >
      <form id="change-master" onSubmit={submit} onChange={() => warn('')} aria-busy={busy}>
        <label>
          当前主密码
          <input type="password" data-focus autoComplete="current-password" value={current}
            onChange={(e) => setCurrent(e.target.value)} disabled={busy} required />
        </label>
        <label>
          新主密码
          <input type="password" autoComplete="new-password" placeholder="建议使用较长且独立的口令"
            value={next} onChange={(e) => setNext(e.target.value)} disabled={busy} required />
        </label>
        <label>
          确认新主密码
          <input type="password" autoComplete="new-password" value={repeat}
            onChange={(e) => setRepeat(e.target.value)} disabled={busy} required />
        </label>
        {error && <div role="alert" className="bad">{error}</div>}
        <small>保存时会重新加密当前账号库，完成后请用新密码解锁。以前的备份仍需原密码。</small>
      </form>
    </Modal>
  )
}
