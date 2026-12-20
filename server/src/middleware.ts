import type { Request, Response, NextFunction } from 'express'
import { resolveKey } from './session'

// 把派生密钥挂到 req 上，供路由内部加解密使用
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      key?: Buffer
    }
  }
}

/** 从请求头取 token：Authorization: Bearer <token> */
export function extractToken(req: Request): string | undefined {
  const header = req.headers['authorization']
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim()
  }
  return undefined
}

/** 要求已解锁：校验 token，挂载密钥，否则 401 */
export function requireUnlock(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req)
  // 抽屉内自动更新验证码时仍遵守闲置锁定。
  const isAutoRefresh = req.method === 'GET' && /^\/\d+\/totp\/?$/.test(req.path)
  const key = resolveKey(token, !isAutoRefresh)
  if (!key) {
    res.status(401).json({ error: '未解锁或会话已过期', code: 'LOCKED' })
    return
  }
  req.key = key
  next()
}
