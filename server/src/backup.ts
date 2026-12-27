import { randomBytes } from 'node:crypto'
import { hostname } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { db, getMeta, setMeta } from './db'
import { decrypt, deriveKey, encrypt } from './crypto'
import { columns } from './master-password'

const tables = [
  'platform_groups',
  'platforms',
  'project_groups',
  'projects',
  'accounts',
  'account_projects',
  'status_options',
  'source_options',
  'trash',
] as const
type Table = (typeof tables)[number]
type Row = Record<string, string | number | null>
type Snapshot = {
  format: 'mixia-1'
  created: number
  schema: number
  tables: Record<Table, Row[]>
  appearance?: string
  sequences?: Record<string,number>
}
const schema = 16
const maxSize = 64 * 1024 * 1024
const filePattern = /^(auto|before)-(\d{13})-[0-9a-f]{12}\.mixia$/
// Only a selection from the desktop's private pipe can change this path.
// Keep host preferences outside exported snapshots.
export function location(key?: Buffer) {
  const preference = getMeta('backup_folder')
  const custom =
    key && preference && process.platform === 'win32' && !process.env.MIXIA_BACKUP_DIR
      ? JSON.parse(decrypt(preference, key))
      : null
  const base = basename(db.name)
  if (custom && custom.host === hostname()) {
    return { folder: custom.folder as string, dir: join(custom.folder, 'Mixia-' + custom.id) }
  }
  const root = process.env.MIXIA_BACKUP_DIR || join(dirname(db.name), 'backups')
  let name = db.memory ? 'memory.d' : base + '.d'
  if (process.env.MIXIA_BACKUP_DIR) {
    const namespace = getMeta('backup_namespace') || randomBytes(10).toString('hex')
    if (!getMeta('backup_namespace')) setMeta('backup_namespace', namespace)
    name = 'Mixia-' + namespace
  }
  return { folder: '', dir: join(resolve(root), name) }
}
export let lastSelection = ''
export let selectionFailed = false
export function selectFolder(key: Buffer, id: string, folder: string) {
  lastSelection = id
  selectionFailed = true
  if (process.platform !== 'win32' || process.env.MIXIA_BACKUP_DIR) return
  try {
    if (folder && (!/^[a-z]:\\/i.test(folder) || !lstatSync(folder).isDirectory())) return
    const vault = getMeta('backup_namespace') || randomBytes(10).toString('hex')
    const value = { folder, id: vault, host: hostname() }
    if (folder) mkdirSync(join(folder, 'Mixia-' + vault), { recursive: true, mode: 0o700 })
    db.transaction(() => {
      setMeta('backup_namespace', vault)
      setMeta('backup_folder', folder ? encrypt(JSON.stringify(value), key) : '')
    })()
    selectionFailed = false
    automatic(key)
  } catch {
    /* The settings panel reports failure without logging the path. */
  }
}
function directory(key?: Buffer) {
  const { folder, dir } = location(key)
  if (folder && !lstatSync(folder).isDirectory()) throw Error()
  return dir
}
function checkLocation(key?: Buffer) {
  if (db.memory && !process.env.MIXIA_BACKUP_DIR && !location(key).folder) throw Error('未设置备份目录')
}
export function history(key?: Buffer) {
  const dir = directory(key)
  checkLocation(key)
  let files: string[]
  try {
    files = readdirSync(dir)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
  return files
    .flatMap((name) => {
      const hit = filePattern.exec(name)
      return hit && lstatSync(join(dir, name)).isFile()
        ? [{ name, created: Number(hit[2]), auto: hit[1] === 'auto' }]
        : []
    })
    .sort((a, b) => b.created - a.created)
}
export function stored(name: string, key: Buffer) {
  const dir = directory(key)
  if (!history(key).some((f) => f.name === name)) throw Error()
  const path = join(dir, name)
  if (lstatSync(path).size > maxSize) throw Error()
  return readFileSync(path, 'utf8')
}
function writeSnapshot(kind: 'auto' | 'before', contents: string, key: Buffer) {
  const dir = directory(key)
  checkLocation(key)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const name = kind + '-' + Date.now() + '-' + randomBytes(6).toString('hex') + '.mixia'
  const file = join(dir, name)
  writeFileSync(file + '.tmp', contents, { flag: 'wx', mode: 0o600 })
  renameSync(file + '.tmp', file)
  return name
}

function validateAppearance(value: unknown) {
  if (value !== undefined && (typeof value !== 'string' || value.length > 12 * 1024 * 1024)) throw Error()
}

// Only read application rows. No SQL, file paths, settings or session keys from
// an archive are ever executed or installed as server configuration.
export const snapshot = db.transaction((key: Buffer, appearance?: string) => {
  validateAppearance(appearance)
  if (Number(getMeta('schema_version')) !== schema) throw Error()
  const data: Snapshot = {
    format: 'mixia-1',
    created: Date.now(),
    schema,
    appearance,
    sequences: Object.fromEntries((db.prepare('SELECT name,seq FROM sqlite_sequence').all() as {name:string;seq:number}[]).map(r=>[r.name,r.seq])),
    tables: Object.fromEntries(
      tables.map((t) => [t, db.prepare('SELECT * FROM ' + t).all()]),
    ) as Snapshot['tables'],
  }
  const file = 'MIXIA1.' + getMeta('salt') + '.' + encrypt(JSON.stringify(data), key)
  if (file.length > maxSize) throw Error()
  return file
})

export function unpack(file: string, password: string) {
  if (typeof file !== 'string' || file.length > maxSize || typeof password !== 'string' || !password)
    throw Error()
  const [header, salt, payload, ...extra] = file.split('.')
  if (header !== 'MIXIA1' || extra.length || salt.length !== 24 || !payload) throw Error()
  const parts = payload.split(':')
  if (parts.length !== 3 || parts.some((part) => Buffer.from(part, 'base64').toString('base64') !== part))
    throw Error()
  const bytes = Buffer.from(salt, 'base64')
  if (bytes.length !== 16 || bytes.toString('base64') !== salt) throw Error()
  const key = deriveKey(password, bytes)
  try {
    const data: Snapshot = JSON.parse(decrypt(payload, key))
    if (data.schema === 12) {
      data.tables.trash = []
      for (const project of data.tables.projects) project.sort_order=project.id
      data.schema=13
    }
    if (data.schema === 13) {
      for (const account of data.tables.accounts) account.sort_order = null
      data.schema = 14
    }
    if (data.schema === 14) {
      data.tables.project_groups = []
      for (const project of data.tables.projects) project.group_id = null
      data.schema = 15
    }
    if (data.schema === 15) {
      data.tables.platform_groups = []
      for (const platform of data.tables.platforms) platform.group_id = null
      data.schema = 16
    }
    if (data.format !== 'mixia-1' || data.schema !== schema || !Number.isSafeInteger(data.created))
      throw Error()
    validateAppearance(data.appearance)
    for (const table of tables) {
      const rows = data.tables[table]
      if (!Array.isArray(rows)) throw Error()
      const fields = fieldsOf(table)
      for (const row of rows) {
        if (Object.keys(row).length !== fields.length || fields.some((f) => !Object.hasOwn(row, f)))
          throw Error()
        if (Object.values(row).some((v) => v !== null && typeof v !== 'string' && !Number.isSafeInteger(v)))
          throw Error()
      }
    }
    const { projects, accounts, platforms } = data.tables
    let services = 0
    for (const p of projects) {
      if (!p.links) continue
      const links = JSON.parse(decrypt(String(p.links), key))
      if (!Array.isArray(links)) throw Error()
      services += links.length
    }
    data.tables.trash=data.tables.trash.filter(r=>Number(r.deleted_at)>Date.now()-30*86400000)
    const summary = {
      recycled:data.tables.trash.length,
      created: data.created,
      projects: projects.length,
      accounts: accounts.length,
      platforms: platforms.length,
      services,
      appearance: !!data.appearance,
    }
    return { data, key, summary }
  } catch {
    key.fill(0)
    throw Error()
  }
}

function fieldsOf(table: Table) {
  return (db.pragma('table_info(' + table + ')') as { name: string }[]).map((f) => f.name)
}

export const restore = db.transaction(
  (archive: ReturnType<typeof unpack>, current: Buffer, previousLook?: string) => {
    // Save outside the SQL rollback boundary before replacing anything. A failed
    // write aborts the transaction. Only the user's own tables are replaced.
    const before = writeSnapshot('before', snapshot(current, previousLook), current)
    for (const table of [...tables].reverse()) db.prepare('DELETE FROM ' + table).run()
    for (const table of tables) {
      const fields = fieldsOf(table)
      const encrypted: readonly string[] = table in columns ? columns[table as keyof typeof columns] : []
      const insert = db.prepare(
        'INSERT INTO ' +
          table +
          ' (' +
          fields.join(',') +
          ') VALUES (' +
          fields.map(() => '?').join(',') +
          ')',
      )
      for (const row of archive.data.tables[table]) {
        insert.run(
          ...fields.map((f) => {
            const v = row[f]
            return encrypted.includes(f) && v !== null && v !== ''
              ? encrypt(decrypt(String(v), archive.key), current)
              : v
          }),
        )
      }
    }
    // Deleted IDs may still be referenced by a restorable item. Do not reuse them.
    for(const name of ['accounts','projects','platforms','trash','project_groups','platform_groups']){
      const seq=archive.data.sequences?.[name]
      if(!seq || !Number.isSafeInteger(seq) || seq < 0) continue
      if(!db.prepare('UPDATE sqlite_sequence SET seq=MAX(seq,?) WHERE name=?').run(seq,name).changes)
        db.prepare('INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)').run(name,seq)
    }
    if ((db.pragma('foreign_key_check') as unknown[]).length) throw Error()
    return before
  },
)

export function preferences() {
  return { days: Number(getMeta('backup_days') || 0), keep: Number(getMeta('backup_keep') || 7) }
}
export let backupError = false
export function automatic(key: Buffer) {
  const { days, keep } = preferences()
  if (!days) {
    backupError = false
    return
  }
  try {
    const dir = directory(key)
    const files = history(key).filter((f) => f.auto)
    if (!files.length || Date.now() - files[0].created >= days * 86400000) {
      writeSnapshot('auto', snapshot(key), key)
      // Never rotate user downloads or the snapshots preceding a restore.
      for (const f of files.slice(Math.max(0, keep - 1))) unlinkSync(join(dir, f.name))
    }
    backupError = false
  } catch {
    backupError = true
  }
}
