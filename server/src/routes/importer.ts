import { decryptNullable } from '../crypto'
import { replaceProjects } from '../account-projects'
import { validProject } from './projects'
import { Router } from 'express'
import { db } from '../db'
import { requireUnlock } from '../middleware'
import { IMPORT_FIELDS, parseText, type CustomImportFormat, type ImportField } from '../import-parser'
import { encryptInput, AccountInput } from '../accounts-util'

export const importerRouter = Router()

importerRouter.use(requireUnlock)

/**
 * 预览：提交粘贴文本 / 文件文本，按 `----` 解析返回逐行映射（不入库）。
 * body: { text: string, format?: CustomImportFormat }
 */
importerRouter.post('/preview', (req, res) => {
  const text = String(req.body?.text ?? '')
  if (!text.trim()) {
    res.status(400).json({ error: '没有可解析的文本' })
    return
  }
  const format = req.body?.format as CustomImportFormat | undefined
  if (format) {
    if (
      typeof format.separator !== 'string' ||
      !format.separator ||
      !Array.isArray(format.fields) ||
      format.fields.length === 0 ||
      format.fields.some((field: unknown) => !IMPORT_FIELDS.includes(field as ImportField))
    ) {
      res.status(400).json({ error: '自定义格式无效' })
      return
    }
  }
  const rows = parseText(text, format)
  const validCount = rows.filter((r) => r.valid).length
  res.json({
    rows,
    total: rows.length,
    validCount,
    invalidCount: rows.length - validCount,
  })
})

/** commit 请求里的单行（已被前端校正过的映射） */
interface CommitRow {
  account?: string | null
  password?: string | null
  recovery_email?: string | null
  totp_secret?: string | null
  phone?: string | null
  backup_codes?: string | null
  note?: string | null
  expires_at?: number | null
  status?: string | null
  source?: string | null
}

/**
 * 提交：把校正后的行批量加密写入指定平台。
 * body: {
 *   platform_id: number,
 *   rows: CommitRow[],
 *   defaultStatus?: string,
 *   defaultSource?: string
 * }
 */
importerRouter.post('/commit', (req, res) => {
  const projectId = req.body?.project_id ?? null
  if (!validProject(projectId)) {
    res.status(400).json({ error: '项目不存在' })
    return
  }
  const platformId = Number(req.body?.platform_id)
  const rows = req.body?.rows
  const defaultStatus = req.body?.defaultStatus ? String(req.body.defaultStatus).trim() : null
  const defaultSource = req.body?.defaultSource ? String(req.body.defaultSource).trim() : null

  if (!platformId || !db.prepare(`SELECT id FROM platforms WHERE id = ?`).get(platformId)) {
    res.status(400).json({ error: '目标平台无效' })
    return
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: '没有可导入的行' })
    return
  }

  const now = Date.now()
  const stmt = db.prepare(
    `INSERT INTO accounts
     (platform_id, account, password, recovery_email, totp_secret, phone,
      backup_codes, note, status, source, expires_at, created_at, updated_at)
     VALUES (@platform_id, @account, @password, @recovery_email, @totp_secret,
      @phone, @backup_codes, @note, @status, @source, @expires_at, @created_at, @updated_at)`,
  )

  const tx = db.transaction((list: CommitRow[]) => {
    const seen = new Set<string>()
    for (const row of db.prepare('SELECT account FROM accounts WHERE platform_id=?').iterate(platformId) as Iterable<{account: string | null}>) {
      const name = decryptNullable(row.account, req.key!)?.trim()
      if (name) seen.add(name)
    }
    let inserted = 0
    let skipped = 0
    for (const r of list) {
      const acc = (r.account ?? '').toString().trim()
      const pwd = (r.password ?? '').toString().trim()
      // 至少要有账号才导入；密码可空但建议有
      if (!acc) continue
      if (seen.has(acc)) {
        skipped++
        continue
      }
      seen.add(acc)
      const input: AccountInput = {
        platform_id: platformId,
        account: acc,
        password: pwd || null,
        recovery_email: r.recovery_email ?? null,
        totp_secret: r.totp_secret ?? null,
        phone: r.phone ?? null,
        backup_codes: r.backup_codes ?? null,
        note: r.note ?? null,
        status: r.status ?? defaultStatus,
        source: r.source ?? defaultSource,
        expires_at: r.expires_at ?? null,
      }
      const enc = encryptInput(input, req.key!)
      const info = stmt.run({
        platform_id: platformId,
        ...enc,
        created_at: now,
        updated_at: now,
      })
      if (projectId) replaceProjects(Number(info.lastInsertRowid), [projectId])
      inserted++
      const source = input.source?.trim()
      if (source) {
        db.prepare(`INSERT OR IGNORE INTO source_options (name, created_at) VALUES (?, ?)`).run(
          source,
          now,
        )
      }
      const status = input.status?.trim()
      if (status) {
        db.prepare(`INSERT OR IGNORE INTO status_options (name, created_at) VALUES (?, ?)`).run(
          status,
          now,
        )
      }
    }
    return { inserted, skipped }
  })

  res.json({ ok: true, ...tx.immediate(rows as CommitRow[]) })
})
