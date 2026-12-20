import {
  randomBytes,
  scryptSync,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from 'crypto'

// scrypt 参数：N=2^15 在个人机上约几十毫秒，安全性足够
const SCRYPT_N = 1 << 15
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LEN = 32 // AES-256
const IV_LEN = 12 // GCM 推荐 12 字节
const SALT_LEN = 16

/** 由主密码 + salt 派生 32 字节密钥 */
export function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 256 * 1024 * 1024,
  })
}

/** 生成随机 salt（首次设置主密码时用） */
export function generateSalt(): Buffer {
  return randomBytes(SALT_LEN)
}

/**
 * 用派生密钥加密明文字符串。
 * 输出格式：iv:authTag:ciphertext（均 base64）。
 */
export function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()
  return [
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':')
}

/** 解密 encrypt() 产生的字符串。失败抛错（密钥错误 / 数据损坏） */
export function decrypt(payload: string, key: Buffer): string {
  const parts = payload.split(':')
  if (parts.length !== 3) {
    throw new Error('密文格式无效')
  }
  const iv = Buffer.from(parts[0], 'base64')
  const authTag = Buffer.from(parts[1], 'base64')
  const ciphertext = Buffer.from(parts[2], 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  const plain = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ])
  return plain.toString('utf8')
}

/**
 * 加密可空字段：null / undefined / '' 一律存 null（不加密空值）。
 */
export function encryptNullable(
  plain: string | null | undefined,
  key: Buffer,
): string | null {
  if (plain === null || plain === undefined || plain === '') {
    return null
  }
  return encrypt(plain, key)
}

/** 解密可空字段：null → null */
export function decryptNullable(
  payload: string | null | undefined,
  key: Buffer,
): string | null {
  if (payload === null || payload === undefined || payload === '') {
    return null
  }
  return decrypt(payload, key)
}

// verifier 用的固定校验串
const VERIFIER_PLAINTEXT = 'account-manager-verifier-v1'

/** 设置主密码时生成 verifier（用派生密钥加密固定串） */
export function createVerifier(key: Buffer): string {
  return encrypt(VERIFIER_PLAINTEXT, key)
}

/** 校验派生密钥是否正确（能否解出固定串） */
export function verifyKey(verifier: string, key: Buffer): boolean {
  try {
    const decrypted = decrypt(verifier, key)
    const a = Buffer.from(decrypted)
    const b = Buffer.from(VERIFIER_PLAINTEXT)
    return a.length === b.length && timingSafeEqual(a, b)
  } catch {
    return false
  }
}
