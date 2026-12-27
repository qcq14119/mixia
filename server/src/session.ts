import { randomBytes } from 'crypto'

// 默认 30 分钟无操作自动锁定
const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000

interface SessionState {
  token: string
  key: Buffer // 派生密钥，仅存内存
  lastActivity: number
}

let current: SessionState | null = null
let timeoutMs = DEFAULT_TIMEOUT_MS

/** 解锁成功后建立会话，返回 token */
export function createSession(key: Buffer): string {
  const token = randomBytes(32).toString('hex')
  current = {
    token,
    key,
    lastActivity: Date.now(),
  }
  return token
}

/** 清除会话（锁定）：抹掉内存密钥 */
export function clearSession(): void {
  if (current) {
    // 尽力擦除密钥内容
    current.key.fill(0)
  }
  current = null
}

/** 当前是否已解锁（且未超时） */
export function isUnlocked(): boolean {
  if (!current) return false
  if (Date.now() - current.lastActivity > timeoutMs) {
    clearSession()
    return false
  }
  return true
}

/**
 * 校验 token 是否有效；有效则返回密钥，后台轮询不刷新活动时间。
 * 无效 / 超时返回 null。
 */
export function resolveKey(token: string | undefined, refresh = true): Buffer | null {
  if (!token || !current) return null
  if (Date.now() - current.lastActivity > timeoutMs) {
    clearSession()
    return null
  }
  if (token !== current.token) return null
  if (refresh) current.lastActivity = Date.now()
  return current.key
}

/** 剩余锁定倒计时（秒），未解锁返回 0 */
export function remainingSeconds(): number {
  if (!current) return 0
  const left = timeoutMs - (Date.now() - current.lastActivity)
  return left > 0 ? Math.floor(left / 1000) : 0
}

// A scheduled snapshot must never extend the unlocked session.
export function withUnlockedKey(run: (key: Buffer) => void) {
  if (isUnlocked() && current) run(current.key)
}

/** 允许通过环境变量覆盖超时时间（分钟） */
export function configureTimeout() {
  const mins = Number(process.env.LOCK_TIMEOUT_MIN)
  if (Number.isFinite(mins) && mins > 0) {
    timeoutMs = mins * 60 * 1000
  }
}
