import { Router, json } from 'express'
import { createHash } from 'node:crypto'
import {
  lastSelection,
  selectionFailed,
  location,
  automatic,
  backupError,
  history,
  preferences,
  restore,
  snapshot,
  stored,
  unpack,
} from '../backup'
import { db, setMeta } from '../db'
import { requireUnlock } from '../middleware'
import { clearSession, withUnlockedKey } from '../session'
import { authenticate } from './auth'

export const backupsRouter = Router()
// Parse large imports only after authentication. Recheck the session after upload.
backupsRouter.use(requireUnlock, json({ limit: '80mb' }), requireUnlock)
setInterval(() => withUnlockedKey(automatic), 60_000).unref()

function settings(key: Buffer) {
  const common = {
    ...preferences(),
    lastSelection,
    selectionFailed,
    managed: !!process.env.MIXIA_BACKUP_DIR,
  }
  try {
    return { ...common, folder: location(key).folder, files: history(key), error: backupError }
  } catch {
    return { ...common, folder: location(key).folder, files: [], error: true }
  }
}
backupsRouter.get('/', (req, res) => {
  res.json(settings(req.key!))
})
backupsRouter.post('/settings', (req, res) => {
  const { days, keep } = req.body ?? {}
  if (![0, 1, 7].includes(days) || ![3, 7, 14, 30].includes(keep)) {
    res.status(400).json({ error: '备份策略无效' })
    return
  }
  db.transaction(() => {
    setMeta('backup_days', String(days))
    setMeta('backup_keep', String(keep))
  })()
  automatic(req.key!)
  res.json(settings(req.key!))
})
backupsRouter.post('/download', (req, res) => {
  try {
    const file = req.body?.name ? stored(req.body.name, req.key!) : snapshot(req.key!, req.body?.appearance)
    res
      .type('application/octet-stream')
      .attachment('Mixia-' + Date.now() + '.mixia')
      .send(Buffer.from(file))
  } catch {
    res.status(400).json({ error: '备份不可用或超过 64 MB，请检查文件，或停机后备份数据目录' })
  }
})

backupsRouter.post(['/inspect', '/restore'], (req, res) => {
  const { name, file, password, confirm, currentPassword, appearance, previousLook } = req.body ?? {}
  let archive: ReturnType<typeof unpack> | undefined
  try {
    const content = name ? stored(name, req.key!) : file
    archive = unpack(content, password)
    const fingerprint = createHash('sha256').update(content).digest('hex')
    if (req.path === '/inspect') {
      res.json({ ...archive.summary, fingerprint })
      return
    }
    if (confirm !== fingerprint) {
      res.status(409).json({ error: '请重新预览并确认这份备份' })
      return
    }
    const current = authenticate(currentPassword, res, true)
    if (!current) return
    try {
      const look = appearance ? archive.data.appearance : undefined
      if (look && !previousLook) throw Error()
      const before = restore.immediate(archive, current, look ? previousLook : undefined)
      clearSession()
      res.json({ before, look })
    } catch {
      res.status(409).json({ error: '未能安全备份或恢复，原库已保留。请检查备份内容和可用空间。' })
    } finally {
      current.fill(0)
    }
  } catch {
    res.status(400).json({ error: '无法读取备份，请检查备份时的主密码、文件完整性和版本' })
  } finally {
    archive?.key.fill(0)
  }
})
