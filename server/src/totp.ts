import { authenticator } from 'otplib'

// TOTP 标准：30 秒周期、6 位
authenticator.options = { digits: 6, step: 30 }

/** 清洗 base32 密钥：去空格、去连字符、转大写 */
export function normalizeSecret(secret: string): string {
  return secret.replace(/[\s-]/g, '').toUpperCase()
}

/** 判断是否像一个有效的 base32 TOTP 密钥（用于导入时智能识别末段） */
export function looksLikeTotpSecret(value: string): boolean {
  const s = normalizeSecret(value)
  // base32 字符集 A-Z 2-7，长度通常 16/26/32 等，>=16 视为候选
  return /^[A-Z2-7]+$/.test(s) && s.length >= 16
}

export interface TotpResult {
  code: string
  period: number
  remaining: number
}

/**
 * 计算当前动态码 + 剩余秒数。
 * secret 非法时抛错，由调用方处理。
 */
export function computeTotp(secret: string): TotpResult {
  const normalized = normalizeSecret(secret)
  const code = authenticator.generate(normalized)
  const step = 30
  const epoch = Math.floor(Date.now() / 1000)
  const remaining = step - (epoch % step)
  return { code, period: step, remaining }
}
