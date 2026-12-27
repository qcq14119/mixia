const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')

test('项目和平台独立分组、跨组移动、删除保留关联、回收站和备份兼容', async (t) => {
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
  await req('/platforms/groups', { name: '开发' }, 401)
  await req('/backups/download', {}, 401)
  token = (await req('/setup', { password })).token
  const groups = async () => (await req('/projects')).groups
  const projects = async () => (await req('/projects')).projects
  const put = (path, body, status) => req('/projects/' + path, body, status, 'PUT')
  const del = (path) => req('/projects/' + path, undefined, 200, 'DELETE')
  const add = (name, group_id) =>
    req('/projects', { name, group_id, links: [{ url: 'https://example.test', label: 'link' }] })
  const a = await req('/projects/groups', { name: '开发' })
  const b = await req('/projects/groups', { name: '云主机', icon: 'server' })
  await req('/projects/groups', { name: ' 开发 ' }, 409)
  await req('/projects/groups', { name: '未分组' }, 400)
  await req('/projects/groups', { name: '测试', icon: 'bad' }, 400)
  await req('/projects', { name: '无效', group_id: 99, links: [] }, 400)
  assert(!db.prepare('SELECT name FROM project_groups WHERE id=?').pluck().get(a.id).includes('开发'))
  await put('groups/' + a.id, { name: '个人开发', icon: 'code' })
  await req('/projects/groups/reorder', { previous: [a.id, b.id], order: [b.id, a.id] })
  assert.deepEqual(
    (await groups()).map((g) => g.name),
    ['云主机', '个人开发'],
  )
  const p = await add('笔记', a.id),
    q = await add('备份', b.id),
    r = await add('其他')
  const old = (await projects())[0]
  await put(p.id + '/group', { group_id: b.id, previous: null }, 409)
  await put(p.id + '/group', { group_id: b.id, previous: a.id, anchor: r.id, after: true }, 409)
  await put(p.id + '/group', { group_id: b.id, previous: a.id, anchor: q.id, after: true })
  assert.deepEqual(
    (await projects()).map((x) => x.id),
    [q.id, p.id, r.id],
  )
  await put(p.id, old, 409)
  const lookup = async () => (await projects()).find((x) => x.id === p.id)
  const changed = await lookup()
  await put(p.id, { ...changed, group_id: a.id })
  assert.equal((await lookup()).group_id, a.id)
  const platforms = async () => (await req('/platforms')).platforms
  const platformGroups = async () => (await req('/platforms')).groups
  const platformPut = (path, body, status) => req('/platforms/' + path, body, status, 'PUT')
  const platformDel = (path) => req('/platforms/' + path, undefined, 200, 'DELETE')
  const dev = await req('/platforms/groups', { name: '个人开发', icon: 'code' })
  const inbox = await req('/platforms/groups', { name: '邮箱' })
  await req('/platforms/groups', { name: ' 邮箱 ' }, 409)
  await req('/platforms/groups', { name: '所有平台' }, 400)
  await req('/platforms', { name: '无效', group_id: 999 }, 400)
  assert(!db.prepare('SELECT name FROM platform_groups WHERE id=?').pluck().get(dev.id).includes('个人开发'))
  await platformPut('groups/' + inbox.id, { name: '邮件' })
  await req('/platforms/groups/reorder', { previous: [dev.id, inbox.id], order: [inbox.id, dev.id] })
  assert.deepEqual((await platformGroups()).map(g => g.name), ['邮件', '个人开发'])
  const { platform } = await req('/platforms', { name: 'Cloud', group_id: dev.id })
  const { platform: mail } = await req('/platforms', { name: 'Mail', group_id: inbox.id })
  const cloud = async () => (await platforms()).find(p => p.id === platform.id)
  await platformPut(platform.id, { description: 'test' })
  assert.equal((await cloud()).group_id, dev.id)
  await platformPut(platform.id, { group_id: null, previous_group_id: inbox.id }, 409)
  await platformPut(platform.id + '/group', { group_id: inbox.id, previous: null }, 409)
  await platformPut(platform.id + '/group', { group_id: inbox.id, previous: dev.id, anchor: mail.id, after: true })
  assert.deepEqual((await platforms()).map(p => p.id), [mail.id, platform.id])
  assert.equal((await cloud()).group_id, inbox.id)
  await platformPut(platform.id, { group_id: dev.id, previous_group_id: inbox.id })
  const account = await req('/accounts', {
    platform_id: platform.id,
    account: 'sample',
    password: secret,
    project_ids: [p.id],
  })
  const file = await req('/backups/download', {})
  const { resolveKey } = require('../dist/session')
  const { decrypt, encrypt } = require('../dist/crypto')
  const k = resolveKey(token)
  const [header, salt, body] = file.split('.')
  const legacy = JSON.parse(decrypt(body, k))
  legacy.schema = 15
  delete legacy.tables.platform_groups
  for (const row of legacy.tables.platforms) delete row.group_id
  const v15 = [header, salt, encrypt(JSON.stringify(legacy), k)].join('.')
  legacy.schema = 14
  delete legacy.tables.project_groups
  for (const row of legacy.tables.projects) delete row.group_id
  const oldFile = [header, salt, encrypt(JSON.stringify(legacy), k)].join('.')
  await req('/change-password', { currentPassword: password, newPassword: currentPassword })
  token = (await req('/unlock', { password: currentPassword })).token
  assert.equal((await platformGroups())[1].name, '个人开发')
  await platformDel('groups/' + dev.id)
  assert.equal((await cloud()).group_id, null)
  assert.equal((await cloud()).account_count, 1)
  assert.equal((await lookup()).group_id, a.id)
  assert.equal((await groups())[1].name, '个人开发')
  await del('groups/' + a.id)
  assert.equal((await lookup()).group_id, null)
  assert.equal((await lookup()).links.length, 1)
  assert.deepEqual((await req('/accounts/' + account.id)).account.project_ids, [p.id])
  async function restore(file) {
    const summary = await req('/backups/inspect', { file, password })
    await req('/backups/restore', { file, password, currentPassword, confirm: summary.fingerprint })
    token = (await req('/unlock', { password: currentPassword })).token
  }
  await restore(v15)
  assert.equal((await platformGroups()).length, 0)
  assert.equal((await cloud()).group_id, null)
  assert.equal((await lookup()).group_id, a.id)
  await restore(file)
  assert.equal((await cloud()).group_id, dev.id)
  assert.deepEqual((await platformGroups()).map(g => g.name), ['邮件', '个人开发'])
  const trashed = await platformDel(mail.id)
  await platformDel('groups/' + inbox.id)
  await req('/trash/restore', { ids: trashed.trashIds })
  assert.equal((await platforms()).find(p => p.id === mail.id).group_id, null)
  assert.deepEqual(
    (await groups()).map((x) => x.name),
    ['云主机', '个人开发'],
  )
  assert.equal((await lookup()).group_id, a.id)
  const removed = await del(p.id + '?revision=' + (await lookup()).revision)
  await del('groups/' + a.id)
  await req('/trash/restore', { ids: removed.trashIds })
  assert.equal((await lookup()).group_id, null)
  await restore(oldFile)
  assert.equal((await groups()).length, 0)
  assert.equal((await lookup()).group_id, null)
  assert.deepEqual(db.pragma('foreign_key_check'), [])
})
