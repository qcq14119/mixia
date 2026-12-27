const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync, renameSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')

test('回收站、关联恢复、过期、改密与跨库备份、项目和平台排序', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'mixia-test-'))
  process.env.DB_PATH = ':memory:'
  process.env.MIXIA_BACKUP_DIR = root
  const { db } = require('../dist/db')
  assert.ok(db.memory)
  const { clearSession } = require('../dist/session')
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
    .use('/trash', require('../dist/routes/trash').trashRouter)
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

  const list = async () => (await req('/trash')).items
  const projects = async () => (await req('/projects')).projects
  const accounts = async () => (await req('/accounts')).accounts
  const del = (path) => req(path, undefined, 200, 'DELETE')
  const restore = (ids, status = 200) => req('/trash/restore', { ids }, status)
  const platform2 = (await req('/platforms', { name: '第二平台' })).platform
  const project = await req('/projects', {
    name: '服务器',
    directory: '/tmp/demo',
    fields: [{ name: '敏感', type: 'secret', value: secret }],
    links: [{ url: 'https://example.test', label: '服务' }],
  })
  const proj = async () => (await projects()).find((p) => p.id === project.id)
  await req('/projects', { name: '备用项目', links: [] })
  for (const table of ['platforms', 'projects']) {
    await req('/' + table + '/reorder', { order: [1] }, 409)
    await req('/' + table + '/reorder', { order: [1, 1] }, 400)
    await req('/' + table + '/reorder', { order: [2, 1], previous: [1, 2] })
    await req('/' + table + '/reorder', { order: [1, 2], previous: [1, 2] }, 409)
    assert.deepEqual(
      (await req('/' + table))[table].map((r) => r.id),
      [2, 1],
    )
  }
  const add = async (name) =>
    (
      await req('/accounts', {
        platform_id: platform.id,
        account: name,
        password: secret,
        project_ids: [project.id],
        favorite: true,
      })
    ).id
  const id = await add('demo@example.test')
  const sid = await add('two@example.test')
  const accountIds = async () => (await accounts()).map((a) => a.id)
  const beforeSort = await accounts()
  const { resolveKey } = require('../dist/session')
  const { encrypt, decrypt } = require('../dist/crypto')
  const k = resolveKey(token)
  const [header13, salt13, body13] = (await req('/backups/download', {})).split('.')
  const archive13 = JSON.parse(decrypt(body13, k))
  archive13.schema = 13
  for (const a of archive13.tables.accounts) delete a.sort_order
  const file13 = [header13, salt13, encrypt(JSON.stringify(archive13), k)].join('.')
  const check13 = await req('/backups/inspect', { password, file: file13 })
  assert.equal(check13.accounts, 2)
  const previous = beforeSort.map((a) => a.id)
  const order = previous.slice().reverse()
  await req('/accounts/reorder', { previous, order: [id, id] }, 400)
  await req('/accounts/reorder', { previous, order: [id] }, 409)
  await req('/accounts/reorder', { previous, order })
  await req('/accounts/reorder', { previous, order }, 409)
  assert.deepEqual(await accountIds(), order)
  assert.deepEqual(
    (await accounts()).map((a) => a.updated_at),
    beforeSort.map((a) => a.updated_at).reverse(),
  )
  db.prepare('UPDATE accounts SET updated_at=? WHERE id=?').run(Date.now() + 1000, sid)
  assert.deepEqual(await accountIds(), order)
  const bulk = await req('/accounts/bulk-delete', { ids: [id, sid] })
  assert.equal((await list()).length, 2)
  assert.equal((await accounts()).length, 0)
  assert(!JSON.stringify(await list()).includes(secret))
  assert(!JSON.stringify(db.prepare('SELECT * FROM trash').all()).includes('demo@example.test'))
  await restore(bulk.trashIds)
  assert.deepEqual(await accountIds(), order)
  assert.equal((await accounts()).length, 2)
  const service = async (body) =>
    req('/projects/1/services', { ...body, revision: (await proj()).revision }, 200, 'PATCH')
  await service({
    index: 0,
    service: { label: '服务', url: 'https://example.test/', account: 'demo', note: '', password: secret },
  })
  const trashed = await service({ index: 0, remove: true })
  assert.equal((await proj()).links.length, 0)
  const cascade = await del('/platforms/1?mode=cascade')
  const projectBin = await del('/projects/1?revision=' + (await proj()).revision)
  assert.equal((await list()).length, 3)
  await restore(trashed.trashIds, 409)
  assert.equal((await list()).length, 3)
  const file = await req('/backups/download', {})
  const [marker, salt, ciphertext] = file.split('.')
  const legacy = JSON.parse(decrypt(ciphertext, k))
  delete legacy.tables.trash
  delete legacy.sequences
  legacy.schema = 12
  for (const p of legacy.tables.projects) delete p.sort_order
  const old = [marker, salt, encrypt(JSON.stringify(legacy), k)].join('.')
  const checked = await req('/backups/inspect', { password, file: old })
  assert.equal(checked.recycled, 0)
  await req('/change-password', { currentPassword: password, newPassword: currentPassword })
  token = (await req('/unlock', { password: currentPassword })).token
  await restore(cascade.trashIds)
  await restore(projectBin.trashIds)
  await restore(trashed.trashIds)
  assert.ok((await accounts()).every((a) => a.project_ids[0] === 1 && a.password === secret))
  assert.ok(
    (await req('/projects/1/services/0/password?revision=' + (await proj()).revision)).password === secret,
  )
  const summary = await req('/backups/inspect', { password, file })
  db.prepare('DELETE FROM sqlite_sequence').run()
  await req('/backups/restore', { file, password, currentPassword, confirm: summary.fingerprint })
  token = (await req('/unlock', { password: currentPassword })).token
  assert.equal((await list()).length, 3)
  const fresh = await req('/accounts', { platform_id: platform2.id, account: 'third@example.test' })
  assert.ok(fresh.id > sid)
  await restore((await list()).map((i) => i.id))
  assert.equal((await accounts()).length, 3)
  assert.deepEqual(await accountIds(), [...order, fresh.id])
  assert.ok((await req('/projects/1/fields/0?revision=' + (await proj()).revision)).value === secret)
  const migrated = await del('/platforms/1?mode=migrate&to=2')
  await restore(migrated.trashIds)
  assert.ok((await accounts()).every((a) => a.platform_id === 2))
  const removed = await del('/accounts/' + id)
  await req('/trash/purge', { ids: removed.trashIds })
  await restore(removed.trashIds, 409)
  await del('/accounts/' + sid)
  db.prepare('UPDATE trash SET deleted_at=0').run()
  assert.deepEqual(await list(), [])
  assert.deepEqual(db.pragma('foreign_key_check'), [])
  const a = await req('/projects', { name: 'A', links: [{ label: 'site', url: 'https://demo.test' }] })
  const p = (await projects()).find((x) => x.id === a.id)
  const edit = await req('/projects/' + p.id, { ...p, links: [] }, 200, 'PUT')
  await restore(edit.trashIds)
  assert.equal((await projects()).find((x) => x.id === a.id).links.length, 1)
  const removedProject = await del('/projects/' + a.id)
  await req('/projects', { name: 'A', links: [] })
  await restore(removedProject.trashIds)
  assert.equal(new Set((await projects()).map((x) => x.name)).size, 4)
  await req('/backups/restore', { file: old, password, currentPassword, confirm: checked.fingerprint })
  token = (await req('/unlock', { password: currentPassword })).token
  assert.deepEqual(await list(), [])
  assert.equal((await projects()).length, legacy.tables.projects.length)
  assert.deepEqual(db.pragma('foreign_key_check'), [])
})
