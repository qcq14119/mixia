// 使用独立临时库模拟旧版升级、重启及项目关联操作。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const { mkdtempSync, unlinkSync, rmdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const express = require('express')

test('v5 关联升级、多项目共用账号、单项解除、重启和导入', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'am-associations-'))
  const path = join(dir, 'test.db')
  process.env.DB_PATH = path
  function connect() {
    delete require.cache[require.resolve('../dist/db')]
    return require('../dist/db').db
  }
  let db = connect()
  assert.equal(db.name, path)
  db.exec(`
    UPDATE meta SET value='5' WHERE key='schema_version';
    DROP TABLE account_projects;
    ALTER TABLE projects DROP COLUMN expires_at;
    ALTER TABLE projects DROP COLUMN description;
    ALTER TABLE projects DROP COLUMN avatar;
    ALTER TABLE projects DROP COLUMN sort_order;
    ALTER TABLE projects DROP COLUMN fields;
    ALTER TABLE projects DROP COLUMN directory;
    ALTER TABLE projects DROP COLUMN icon_slot;
    ALTER TABLE platforms DROP COLUMN description;
    INSERT INTO platforms (name,created_at) VALUES ('测试云',1);
    INSERT INTO projects(name) VALUES ('测试区一'), ('测试区二'), ('测试区三');
    INSERT INTO accounts(platform_id,project_id,created_at,updated_at) VALUES (1,1,1,1);
  `)
  db.close()
  db = connect()
  assert.equal(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get().value,'16')
  assert.equal(db.prepare('SELECT directory FROM projects').get().directory, null)
  assert.deepEqual(db.prepare('SELECT icon_slot FROM projects ORDER BY id').pluck().all(), [0,1,2])
  assert.equal(db.prepare('SELECT avatar FROM projects').get().avatar, null)
  assert.equal(db.prepare('SELECT description FROM projects').get().description, null)
  assert.equal(db.prepare('SELECT description FROM platforms').get().description, null)
  const { createSession, clearSession } = require('../dist/session')
  const token = createSession(randomBytes(32))
  const app = express()
    .use(express.json())
    .use('/accounts', require('../dist/routes/accounts').accountsRouter)
    .use('/import', require('../dist/routes/importer').importerRouter)
    .use('/projects', require('../dist/routes/projects').projectsRouter)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    clearSession()
    if (db.open) db.close()
    unlinkSync(path)
    rmdirSync(dir)
  })
  await once(server, 'listening')
  async function request(route, body, method = body ? 'POST' : 'GET', status = 200) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + route, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, status)
    return res.json()
  }
  const ids = async (id = 1) => (await request('/accounts/' + id)).account.project_ids
  const update = (action, project_id, accounts = [1], status = 200) =>
    request('/accounts/bulk-project', { ids: accounts, project_id, action }, 'POST', status)
  assert.deepEqual(await ids(), [1])
  const currentProject=async()=> (await request('/projects')).projects[0]
  const original=await currentProject()
  assert.equal(original.expires_at,null)
  const expiry=Date.UTC(2031,1,20)
  for (const value of [0,-1,3.5,'bad',Date.UTC(10000,0,1)]) {
    await request('/projects/1',{...original,expires_at:value},'PUT',400)
  }
  await request('/projects/1',{...original,expires_at:expiry},'PUT')
  assert.equal((await currentProject()).expires_at,expiry)
  await request('/projects/1',original,'PUT',409)
  await request('/projects/1',{name:original.name,links:[]},'PUT')
  assert.equal((await currentProject()).expires_at,expiry)
  assert.equal((await request('/accounts/1')).account.expires_at,null)
  const created=await request('/projects',{name:'新建限期项目',expires_at:expiry,links:[]})
  const timed=(await request('/projects')).projects.find(p=>p.id===created.id)
  assert.equal(timed.expires_at,expiry)
  await request('/projects/'+timed.id,{...timed,expires_at:null},'PUT')
  assert.equal((await request('/projects')).projects.find(p=>p.id===created.id).expires_at,null)
  await update('add', 2)
  await update('add', 2)
  await update('add', 3, [1, 999], 409)
  await update('remove', null, [1], 400)
  assert.deepEqual(await ids(), [1, 2])
  const item = { platform_id: 1, account: 'demo@example.test' }
  await request('/accounts/1', item, 'PUT')
  await request('/accounts/1', { ...item, project_ids: [3], previous_project_ids: [1] }, 'PUT', 409)
  assert.deepEqual(await ids(), [1, 2])
  await update('remove', 1)
  assert.deepEqual(await ids(), [2])
  const { id } = await request('/accounts', { ...item, project_ids: [2, 3, 2] })
  assert.deepEqual(await ids(id), [2, 3])
  await request('/projects/3', undefined, 'DELETE')
  assert.deepEqual(await ids(id), [2])
  await request('/accounts/' + id, undefined, 'DELETE')
  const newAccount = { account: 'second@example.test' }
  const added = await request('/import/commit', {
    platform_id: 1, project_id: 2, rows: [item, newAccount, { account: ' second@example.test ' }],
  })
  assert.deepEqual(added, {ok:true,inserted:1,skipped:2})
  db.prepare("INSERT INTO platforms(name, created_at) VALUES (?,?)").run('另一平台', Date.now())
  const other = db.prepare('SELECT id FROM platforms WHERE name=?').pluck().get('另一平台')
  const across = await request('/import/commit', {platform_id:other, rows:[item]})
  assert.deepEqual(across, {ok:true,inserted:1,skipped:0})
  assert.equal((await request('/accounts')).accounts.filter((a) => a.project_ids.includes(2)).length, 2)
  db.close()
  db = connect()
  assert.deepEqual(
    db.prepare('SELECT project_id FROM account_projects ORDER BY account_id').pluck().all(),
    [2, 2],
  )
  assert.equal(db.prepare('SELECT expires_at FROM projects WHERE id=1').pluck().get(),expiry)
  assert.deepEqual(db.pragma('foreign_key_check'), [])
})
