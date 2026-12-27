process.env.DB_PATH = ':memory:'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const express = require('express')
const { db } = require('../dist/db')
const { createSession, clearSession } = require('../dist/session')
const { platformsRouter } = require('../dist/routes/platforms')
const { projectsRouter } = require('../dist/routes/projects')
const { decrypt } = require('../dist/crypto')

test('平台和项目说明加密读写、旧客户端部分更新、限长及清空', async (t) => {
  assert.ok(db.memory)
  const key = randomBytes(32)
  const token = createSession(key)
  const server = express().use(express.json())
    .use('/platforms', platformsRouter)
    .use('/projects', projectsRouter)
    .listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    clearSession()
    db.close()
  })
  await once(server, 'listening')
  for (const table of ['platforms', 'projects']) {
    async function request(method, body, status = 200) {
      const path = table + (method === 'PUT' ? '/1' : '')
      const result = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      })
      assert.equal(result.status, status)
      return result.json()
    }
    const read = async () => (await request('GET'))[table][0]
    const saved = () => db.prepare('SELECT description FROM ' + table).get().description
    const description = '演示用途\n测试多行'
    const body = { name: '测试', links: [] }
    await request('POST', { ...body, description: 42 }, 400)
    await request('POST', { ...body, description: '  ' + description + '  ' })
    const original = await read()
    assert.equal(original.description, description)
    assert.equal(decrypt(saved(), key), description)
    await request('PUT', { ...body, revision: original.revision, name: '改名' })
    assert.equal((await read()).description, description)
    const update = async (description, status) => request('PUT', {
      ...body, revision: (await read()).revision, description,
    }, status)
    await update('字'.repeat(2001), 400)
    await update(['无效'], 400)
    const before = await read()
    await update('字'.repeat(2000))
    if (table === 'projects') await request('PUT', before, 409)
    assert.equal((await read()).description.length, 2000)
    await update('   ')
    assert.equal(saved(), null)
    assert.equal((await read()).description, null)
  }
})
