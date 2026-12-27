import { extractToken, requireUnlock } from '../middleware'
import { Router, type Response } from 'express'
import { db, getMeta, isInitialized } from '../db'
import { rotateMasterKey, saveMasterKey } from '../master-password'
import { deriveKey, generateSalt, verifyKey } from '../crypto'
import { createSession, clearSession, resolveKey, remainingSeconds } from '../session'

export const authRouter = Router()

/** 当前初始化与解锁状态 */
authRouter.get('/status', (req, res) => {
  const token = extractToken(req)
  const unlocked = !!token && !!resolveKey(token, false)
  res.json({
    initialized: isInitialized(),
    unlocked,
    remaining: unlocked ? remainingSeconds() : 0,
  })
})

/** 首次设置主密码：生成 salt + verifier，并直接解锁返回 token */
authRouter.post('/setup', (req, res) => {
  if (isInitialized()) {
    res.status(400).json({ error: '已初始化，请直接解锁' })
    return
  }
  const password = req.body?.password
  if (typeof password !== 'string' || !password.trim()) {
    res.status(400).json({ error: '主密码不能为空' })
    return
  }
  const salt = generateSalt()
  const key = deriveKey(password, salt)
  db.transaction(saveMasterKey)(key, salt)
  const token = createSession(key)
  res.json({ token })
})

// 单用户实例使用统一退避，不信任代理转发的来源 IP。
let failed = 0
let retryAt = 0
export function authenticate(password: unknown, res: Response, changing = false) {
  if (typeof password !== 'string' || !password) {
    res.status(400).json({ error: '请输入主密码' })
    return
  }
  if (Date.now() < retryAt) {
    const wait = Math.ceil((retryAt - Date.now()) / 1000)
    res
      .set('Retry-After', String(wait))
      .status(429)
      .json({ error: '尝试次数过多，请在 ' + wait + ' 秒后重试' })
    return
  }
  const saltB64 = getMeta('salt')
  const verifier = getMeta('verifier')
  if (!saltB64 || !verifier) {
    res.status(500).json({ error: '配置缺失' })
    return
  }
  const salt = Buffer.from(saltB64, 'base64')
  const key = deriveKey(password, salt)
  if (!verifyKey(verifier, key)) {
    key.fill(0)
    failed++
    if (failed >= 5) retryAt = Date.now() + Math.min(60000, 1000 * 2 ** (failed - 5))
    res.status(changing ? 403 : 401).json({ error: changing ? '当前主密码错误' : '主密码错误' })
    return
  }
  failed = retryAt = 0
  return key
}

authRouter.post('/unlock', (req, res) => {
  if (!isInitialized()) {
    res.status(400).json({ error: '尚未初始化主密码' })
    return
  }
  const key = authenticate(req.body?.password, res)
  if (key) res.json({ token: createSession(key) })
})

authRouter.post('/change-password', requireUnlock, (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {}
  if (typeof newPassword !== 'string' || !newPassword.trim()) {
    res.status(400).json({ error: '新主密码不能为空' })
    return
  }
  const current = authenticate(currentPassword, res, true)
  if (!current) return
  let next: Buffer | undefined
  try {
    if (currentPassword === newPassword) {
      res.status(400).json({ error: '新主密码与当前主密码相同' })
      return
    }
    const salt = generateSalt()
    next = deriveKey(newPassword, salt)
    rotateMasterKey.immediate(current, next, salt)
  } catch {
    res.status(500).json({ error: '未能完成加密，修改已撤销。请检查磁盘空间和账号库。' })
    return
  } finally {
    current.fill(0)
    next?.fill(0)
  }
  clearSession()
  res.json({ ok: true })
})

/** 锁定：清除内存密钥 */
authRouter.post('/lock', (req, res) => {
  if (!resolveKey(extractToken(req), false)) {
    res.status(401).json({ error: '会话已失效' })
    return
  }
  clearSession()
  res.json({ ok: true })
})
