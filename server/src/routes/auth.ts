import { extractToken } from '../middleware'
import { Router } from 'express'
import { getMeta, setMeta, isInitialized } from '../db'
import { deriveKey, generateSalt, createVerifier, verifyKey } from '../crypto'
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
  const password = String(req.body?.password ?? '')
  if (password.length < 12) {
    res.status(400).json({ error: '新主密码至少 12 位' })
    return
  }
  const salt = generateSalt()
  const key = deriveKey(password, salt)
  const verifier = createVerifier(key)
  setMeta('salt', salt.toString('base64'))
  setMeta('verifier', verifier)
  const token = createSession(key)
  res.json({ token })
})

// 单用户实例使用统一退避，不信任代理转发的来源 IP。
let failed = 0
let retryAt = 0
/** 解锁：校验主密码，建立内存会话 */
authRouter.post('/unlock', (req, res) => {
  if (!isInitialized()) {
    res.status(400).json({ error: '尚未初始化主密码' })
    return
  }
  const password = String(req.body?.password ?? '')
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
    failed++
    if (failed >= 5) retryAt = Date.now() + Math.min(60000, 1000 * 2 ** (failed - 5))
    res.status(401).json({ error: '主密码错误' })
    return
  }
  failed = retryAt = 0
  const token = createSession(key)
  res.json({ token })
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
