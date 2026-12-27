const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync, renameSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')

test('备份预览、轮换、改密跨库恢复、敏感信息保护、失败回滚和自动保留原库', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'mixia-test-'))
  process.env.DB_PATH = ':memory:'
  process.env.MIXIA_BACKUP_DIR = root
  const { db } = require('../dist/db')
  assert.ok(db.memory)
  const { clearSession } = require('../dist/session')
  const { automatic, history } = require('../dist/backup')
  const { authRouter } = require('../dist/routes/auth')
  const { backupsRouter } = require('../dist/routes/backups')
  const { projectsRouter } = require('../dist/routes/projects')
  const { platformsRouter } = require('../dist/routes/platforms')
  const { accountsRouter } = require('../dist/routes/accounts')
  const server = express()
    .use('/backups', backupsRouter)
    .use(express.json())
    .use(authRouter)
    .use('/projects', projectsRouter)
    .use('/platforms', platformsRouter)
    .use('/accounts', accountsRouter)
    .listen(0, '127.0.0.1')
  t.after(() => {
    server.closeAllConnections()
    server.close()
    clearSession()
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  await once(server, 'listening')
  let token
  async function req(path, body, status = 200, method = body ? 'POST' : 'GET') {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    assert.equal(r.status, status, path)
    return path === '/backups/download' && r.ok ? r.text() : r.json()
  }
  const random = () => randomBytes(20).toString('hex')
  const password = random(),
    currentPassword = random(),
    secret = random()
  await req('/backups/download', {}, 401)
  token = (await req('/setup', { password })).token
  const { platform } = await req('/platforms', { name: '云平台', description: 'demo' })
  const fields = [
    { type: 'text', name: '位置', value: '测试区' },
    { type: 'secret', name: '密钥', value: secret },
  ]
  const { id } = await req('/projects', {
    name: '测试项目',
    fields,
    links: [{ url: 'https://demo.test', label: '面板' }],
    directory: '/tmp/demo',
  })
  const read = async () => (await req('/projects')).projects[0]
  const reveal = async (p) => (await req('/projects/' + id + '/fields/1?revision=' + p.revision)).value
  let p = await read()
  assert.ok(!JSON.stringify(p).includes(secret))
  assert.ok(!db.prepare('SELECT fields FROM projects').pluck().get().includes(secret))
  await req(
    '/projects/' + id,
    { ...p, fields: [...p.fields, { type: 'url', name: '仓库', value: 'javascript:void(0)' }] },
    400,
    'PUT',
  )
  await req('/projects/' + id, { ...p, description: '已修改' }, 200, 'PUT')
  await req('/projects/' + id + '/fields/1?revision=' + p.revision, undefined, 409)
  p = await read()
  assert.ok((await reveal(p)) === secret)
  await req(
    '/projects/' + id + '/services',
    {
      revision: p.revision,
      index: 0,
      service: { label: '面板', url: p.links[0].url, account: 'demo', note: '', password: secret },
    },
    200,
    'PATCH',
  )
  await req('/accounts', {
    platform_id: platform.id,
    account: 'demo@example.test',
    password: secret,
    project_ids: [id],
    favorite: true,
  })
  await req('/backups/settings', { days: 1, keep: 3 })
  const { resolveKey } = require('../dist/session')
  const key = resolveKey(token)
  automatic(key)
  assert.equal(history().length, 1)
  const dir = require('../dist/backup').location(key).dir
  const first = history()[0].name
  for (let i = 0; i < 5; i++)
    writeFileSync(join(dir, 'auto-100000000000' + i + '-abcdef123456.mixia'), 'old')
  renameSync(join(dir, first), join(dir, 'auto-1000000000009-abcdef123456.mixia'))
  automatic(key)
  assert.equal(history().length, 3)
  if (process.platform === 'win32') {
    delete process.env.MIXIA_BACKUP_DIR
    const backup = require('../dist/backup')
    const folder = join(root, 'custom')
    require('node:fs').mkdirSync(folder)
    backup.selectFolder(key, random(), folder)
    assert.ok(!backup.selectionFailed)
    assert.ok(backup.location(key).folder === folder)
    assert.equal(history(key).length, 1)
    assert.ok(!require('../dist/db').getMeta('backup_folder').includes(root))
  }
  const file = await req('/backups/download', { appearance: '{}' })
  assert.ok(!file.includes(secret) && !file.includes('云平台'))
  await req('/backups/inspect', { password, file: file.slice(0, -10) }, 400)
  await req('/backups/inspect', { password: random(), file }, 400)
  const summary = await req('/backups/inspect', { password, file })
  assert.deepEqual([summary.accounts, summary.platforms, summary.projects, summary.services], [1, 1, 1, 1])
  await req('/change-password', { currentPassword: password, newPassword: currentPassword })
  token = (await req('/unlock', { password: currentPassword })).token
  assert.ok((await reveal(await read())) === secret)
  await req('/projects', { name: '额外项目', links: [] })
  const payload = {
    file,
    password,
    currentPassword,
    confirm: summary.fingerprint,
    appearance: true,
    previousLook: '{}',
  }
  await req('/backups/restore', { ...payload, currentPassword: 'incorrect' }, 403)
  await req('/backups/restore', { ...payload, confirm: 'wrong' }, 409)
  db.exec(
    "CREATE TRIGGER simulate_failure BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT,'test'); END;",
  )
  await req('/backups/restore', payload, 409)
  db.exec('DROP TRIGGER simulate_failure')
  assert.equal((await req('/projects')).projects.length, 2)
  const { before, look } = await req('/backups/restore', payload)
  assert.equal(look, '{}')
  await req('/projects', undefined, 401)
  token = (await req('/unlock', { password: currentPassword })).token
  assert.equal((await req('/backups/inspect', { name: before, password: currentPassword })).projects, 2)
  assert.equal((await req('/projects')).projects.length, 1)
  const account = (await req('/accounts')).accounts[0]
  assert.ok(account.password === secret)
  assert.deepEqual(account.project_ids, [id])
  const restored = await read()
  assert.equal(restored.directory, '/tmp/demo')
  assert.ok((await reveal(restored)) === secret)
  assert.ok(
    (await req('/projects/' + id + '/services/0/password?revision=' + restored.revision)).password ===
      secret,
  )
})
