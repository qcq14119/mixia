// 头像是本地图标标识或前端缩放后的静态 PNG，不允许远程地址。
export function validAvatar(value: unknown, project = false) {
  if (value === undefined || value === null) return true
  if (typeof value !== 'string' || value.length > 100000) return false
  if (/^(auto|initial|preset:[\p{L}\p{N}. -]{1,64})$/u.test(value)) return true
  if (project && /^icon:(book|monitor|user|box|folder|server|cloud|database|code|terminal|mail|globe|bot|rocket|shield|network)$/.test(value)) return true
  const prefix = 'data:image/png;base64,'
  if (!value.startsWith(prefix)) return false
  const encoded = value.slice(prefix.length)
  const bytes = Buffer.from(encoded, 'base64')
  return (
    bytes.length >= 57 &&
    bytes.toString('base64') === encoded &&
    bytes.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
    bytes.readUInt32BE(16) === 128 &&
    bytes.readUInt32BE(20) === 128 &&
    bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082'
  )
}
