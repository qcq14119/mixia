process.env.DB_PATH = ':memory:'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')
const { db } = require('../dist/db')
const { createSession, clearSession } = require('../dist/session')
const { platformsRouter } = require('../dist/routes/platforms')

test('平台头像随解锁会话读写，兼容旧平台和部分更新，拒绝外部图片', async (t) => {
  assert.ok(db.memory)
  const token = createSession(randomBytes(32))
  const app = express()
    .use(express.json({ limit: '1mb' }))
    .use('/platforms', platformsRouter)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    clearSession()
    db.close()
  })
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/platforms'
  async function request(method, body, status = 200) {
    const result = await fetch(url + (method === 'PUT' ? '/1' : ''), {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    assert.equal(result.status, status)
    return result.json()
  }
  const current = async () => (await request('GET')).platforms[0]
  await request('POST', { name: '旧平台', color: '#abcdef', url: 'https://example.test/' })
  assert.equal((await current()).avatar, null)
  const avatar = 'preset:GitHub'
  await request('PUT', { avatar })
  assert.ok(!db.prepare('SELECT avatar FROM platforms').get().avatar.includes(avatar))
  await request('PUT', { name: '测试平台' })
  for (const value of [
    'https://example.test/x.png',
    'data:image/svg+xml;base64,AAAA',
    'data:image/png;base64,AAAA',
    'a'.repeat(100001),
  ]) {
    await request('PUT', { avatar: value }, 400)
  }
  const platform = await current()
  assert.equal(platform.avatar, avatar)
  assert.equal(platform.url, 'https://example.test/')
  assert.equal(platform.color, '#abcdef')
  await request('PUT', { avatar: 'auto' })
  assert.equal((await current()).avatar, 'auto')
  clearSession()
  await request('GET', undefined, 401)
})
