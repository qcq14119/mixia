import Database from 'better-sqlite3'
import { existsSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'

// data/ 目录放在仓库根（server 的上一级）
const DATA_DIR = join(__dirname, '..', '..', 'data')
const DB_PATH = process.env.DB_PATH || join(DATA_DIR, 'accounts.db')

function ensureDir(filePath: string) {
  const dir = dirname(filePath)
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
}

ensureDir(DB_PATH)

export const db = new Database(DB_PATH, { fileMustExist: process.env.MIXIA_EXISTING_DB === '1' })
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

/** 建表 + 迁移 */
function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS platforms (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL UNIQUE,
      color      TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      platform_id    INTEGER NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
      account        TEXT,           -- 加密
      password       TEXT,           -- 加密
      recovery_email TEXT,           -- 加密
      totp_secret    TEXT,           -- 加密
      phone          TEXT,           -- 加密
      backup_codes   TEXT,           -- 加密
      note           TEXT,           -- 明文
      status         TEXT,           -- 明文
      source         TEXT,           -- 明文
      expires_at     INTEGER,        -- 明文，到期日期毫秒时间戳
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_accounts_platform ON accounts(platform_id);
    CREATE INDEX IF NOT EXISTS idx_accounts_status   ON accounts(status);

    CREATE TABLE IF NOT EXISTS source_options (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS status_options (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );
  `)

  const seedSource = db.prepare(`INSERT OR IGNORE INTO source_options (name, created_at) VALUES (?, ?)`)
  const seedNow = Date.now()
  seedSource.run('自注册', seedNow)
  seedSource.run('购买', seedNow)
  db.prepare(
    `INSERT OR IGNORE INTO source_options (name, created_at)
     SELECT DISTINCT TRIM(source), ? FROM accounts
     WHERE source IS NOT NULL AND TRIM(source) != ''`,
  ).run(seedNow)
  db.prepare(
    `INSERT OR IGNORE INTO status_options (name, created_at)
     SELECT DISTINCT TRIM(status), ? FROM accounts
     WHERE status IS NOT NULL AND TRIM(status) != ''`,
  ).run(seedNow)

  const accountColumns = db.prepare(`PRAGMA table_info(accounts)`).all() as {
    name: string
  }[]
  const accountColumnNames = new Set(accountColumns.map((c) => c.name))
  if (!accountColumnNames.has('expires_at')) {
    db.exec(`ALTER TABLE accounts ADD COLUMN expires_at INTEGER`)
  }

  db.exec(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, links TEXT
  )`)
  const platformCols = db.pragma('table_info(platforms)') as { name: string }[]
  if (!platformCols.some((c) => c.name === 'url')) db.exec('ALTER TABLE platforms ADD COLUMN url TEXT')
  if (!accountColumnNames.has('project_id'))
    db.exec(
      'ALTER TABLE accounts ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL',
    )
  if (!accountColumnNames.has('purpose')) db.exec('ALTER TABLE accounts ADD COLUMN purpose TEXT')
  if (!accountColumnNames.has('favorite'))
    db.exec('ALTER TABLE accounts ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0')
  db.exec('CREATE INDEX IF NOT EXISTS idx_accounts_project ON accounts(project_id)')
  // v6 起关联表是唯一数据源，旧 project_id 仅用于一次性升级。
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_projects (
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      PRIMARY KEY (account_id, project_id)
    );
    CREATE INDEX IF NOT EXISTS idx_project_accounts ON account_projects(project_id);
  `)
  if (Number(getMeta('schema_version') ?? 0) < 6) {
    db.exec(`INSERT OR IGNORE INTO account_projects(account_id, project_id)
      SELECT a.id, a.project_id FROM accounts a JOIN projects p ON a.project_id=p.id`)
    setMeta('schema_version', '6')
  }
  // 保留旧版 color 列，已有平台以空头像继续使用原有图标。
  if (!platformCols.some((c) => c.name === 'avatar'))
    db.exec('ALTER TABLE platforms ADD COLUMN avatar TEXT')
  const projectCols = db.pragma('table_info(projects)') as { name: string }[]
  if (!projectCols.some((c) => c.name === 'expires_at'))
    db.exec('ALTER TABLE projects ADD COLUMN expires_at INTEGER')
  if (Number(getMeta('schema_version') ?? 0) < 8) setMeta('schema_version', '8')
}

db.transaction(migrate)()

// ---- meta 读写辅助 ----

export function getMeta(key: string): string | null {
  const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as
    | { value: string }
    | undefined
  return row ? row.value : null
}

export function setMeta(key: string, value: string): void {
  db.prepare(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value)
}

export function isInitialized(): boolean {
  return getMeta('salt') !== null && getMeta('verifier') !== null
}
