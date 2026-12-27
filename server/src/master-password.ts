import { db, getMeta, setMeta } from './db'
import { ENCRYPTED_FIELDS } from './accounts-util'
import { createVerifier, decrypt, encrypt } from './crypto'

export function saveMasterKey(key: Buffer, salt: Buffer) {
  setMeta('salt', salt.toString('base64'))
  setMeta('verifier', createVerifier(key))
}

// Only the columns encrypted with the vault key. Service credentials live in links.
export const columns = {
  platform_groups: ['name'],
  project_groups: ['name'],
  trash: ['payload'],
  accounts: ENCRYPTED_FIELDS,
  platforms: ['url', 'avatar', 'description'],
  projects: ['links', 'description', 'avatar', 'directory', 'fields'],
} as const

export const rotateMasterKey = db.transaction((current: Buffer, next: Buffer, salt: Buffer) => {
  for (const [table, fields] of Object.entries(columns)) {
    // Bound memory usage for large vaults without keeping a cursor open during writes.
    const select = db.prepare(
      `SELECT id, ${fields.join(',')} FROM ${table} WHERE id > ? ORDER BY id LIMIT 32`,
    )
    const update = db.prepare(
      `UPDATE ${table} SET ${fields.map((name) => name + ' = ?').join(',')} WHERE id = ?`,
    )
    let last = Number.MIN_SAFE_INTEGER
    while (true) {
      const rows = select.all(last) as ({ id: number } & Record<string, string | null>)[]
      if (!rows.length) break
      for (const row of rows) {
        const values = fields.map((name) => {
          const value = row[name]
          return value === null || value === '' ? value : encrypt(decrypt(value, current), next)
        })
        if (update.run(...values, row.id).changes !== 1) throw new Error('主密码修改失败')
        last = row.id
      }
    }
  }
  const folder = getMeta('backup_folder')
  if (folder) setMeta('backup_folder',encrypt(decrypt(folder,current),next))
  saveMasterKey(next, salt)
})
