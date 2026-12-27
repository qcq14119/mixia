process.env.DB_PATH = ':memory:'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { randomBytes } = require('node:crypto')
const express = require('express')
const { db } = require('../dist/db')
const { createSession, clearSession } = require('../dist/session')
const { projectsRouter } = require('../dist/routes/projects')
const { decrypt } = require('../dist/crypto')

test('项目头像独立加密，支持默认图标、旧客户端保留和清除，删除其他项目不改变图标', async (t) => {
  assert.ok(db.memory)
  const key = randomBytes(32)
  const token = createSession(key)
  const server = express().use(express.json()).use(projectsRouter).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    clearSession()
    db.close()
  })
  await once(server, 'listening')
  async function request(method, path = '', body, status = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    })
    assert.equal(r.status, status)
    return r.json()
  }
  const list = async () => (await request('GET')).projects
  const read = async () => (await list()).find(p => p.id === 2)
  for (let i = 0; i < 6; i++) {
    await request('POST', '', { name: '测试' + i, links: [], avatar: i === 1 ? 'icon:server' : null })
  }
  assert.deepEqual((await list()).map(p => p.icon_slot), [0, 1, 2, 3, 4, 4])
  const saved = () => db.prepare('SELECT avatar FROM projects WHERE id=2').get().avatar
  assert.equal(decrypt(saved(), key), 'icon:server')
  await request('DELETE', '1')
  const before = await read()
  assert.equal(before.icon_slot, 1)
  await request('PUT', '2', { name: '改名', links: [], revision: before.revision })
  assert.equal((await read()).avatar, 'icon:server')
  for (const avatar of ['icon:unknown', 'https://example.test/image.png', 'data:image/png;base64,AAAA', 42]) {
    await request('PUT', '2', { ...await read(), avatar }, 400)
  }
  for (const avatar of ['initial', 'preset:GitHub', 'icon:book', 'auto']) {
    const current = await read()
    await request('PUT', '2', { ...current, avatar })
    await request('PUT', '2', current, 409)
    assert.equal((await read()).avatar, avatar === 'auto' ? null : avatar)
  }
  assert.equal(saved(), null)
  assert.equal((await read()).icon_slot, 1)
})
