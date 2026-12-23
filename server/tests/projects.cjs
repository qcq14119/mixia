// 从根目录执行 npm run build 后运行 node --test server/tests/projects.cjs
process.env.DB_PATH = ':memory:'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')
const { db } = require('../dist/db')
const { createSession, clearSession } = require('../dist/session')
const { encrypt } = require('../dist/crypto')
const { projectsRouter } = require('../dist/routes/projects')

test('旧网址补充登录信息后，重排、重命名与过期请求不会覆盖或错配密码', async (t) => {
  assert.ok(db.memory)
  const key = randomBytes(32)
  const token = createSession(key)
  const secret = randomBytes(16).toString('hex')
  const legacy = [
    { label: '面板', url: 'https://panel.example.test/' },
    { label: '应用', url: 'https://app.example.test/' },
  ]
  db.prepare('INSERT INTO projects(name, links) VALUES (?, ?)').run(
    '测试项目', encrypt(JSON.stringify(legacy), key),
  )
  const app = express().use(express.json()).use('/projects', projectsRouter)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    clearSession()
    db.close()
  })
  await once(server, 'listening')
  async function request(path = '', method = 'GET', body, status = 200, auth = true) {
    const result = await fetch('http://127.0.0.1:' + server.address().port + '/projects' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    })
    assert.equal(result.status, status)
    return result.json()
  }
  const current = async () => (await request()).projects[0]
  const before = await current()
  assert.equal(before.links.length, 2)
  const expiry=Date.UTC(2030, 4, 8)
  await request('/1','PUT',{...before,expires_at:expiry})
  const renewed=await current()
  const service = { ...legacy[0], account: 'demo', note: '维护', password: secret }
  await request('/1/services', 'PATCH', { revision: renewed.revision, index: 0, service })
  const edited = await current()
  assert.ok(edited.links[0].has_password && !('password' in edited.links[0]))
  assert.ok(!db.prepare('SELECT links FROM projects').get().links.includes(secret))
  await request('/1/services', 'PATCH', { revision: before.revision, index: 0, remove: true }, 409)
  await request('/1', 'PUT', { ...edited, links: edited.links.slice(1) }, 409)
  await request('/1', 'PUT', { ...edited, name: '改名', links: edited.links.reverse() })
  const after = await current()
  const path = '/1/services/1/password?revision=' + after.revision
  await request('/1/services/0/password?revision=' + edited.revision, 'GET', undefined, 409)
  await request(path, 'GET', undefined, 401, false)
  assert.ok((await request(path)).password === secret)
  assert.ok(!after.links[0].has_password)
  assert.equal(after.expires_at,expiry)
  await request('/1','PUT',{...after,expires_at:null})
  const unlimited=await current()
  assert.equal(unlimited.expires_at,null)
  assert.ok((await request('/1/services/1/password?revision='+unlimited.revision)).password===secret)
})
