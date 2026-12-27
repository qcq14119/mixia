// 从根目录执行 npm run build 后运行 node --test server/tests/projects.cjs
process.env.DB_PATH = ':memory:'
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const { request: httpRequest } = require('node:http')
const { mkdtempSync, realpathSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const express = require('express')
const { db } = require('../dist/db')
const { createSession, clearSession } = require('../dist/session')
const { encrypt } = require('../dist/crypto')
const {
  projectsRouter,
  directoryPath,
  serviceAddress,
  setDirectoryOpener,
} = require('../dist/routes/projects')

after(() => {
  clearSession()
  db.close()
})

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

test('项目同时兼容 HTTP/HTTPS 网址与 Windows/Linux 本地目录，并安全打开或降级', async (t) => {
  assert.equal(directoryPath('"F:\\demo-projects\\密匣"'), 'F:\\demo-projects\\密匣')
  assert.equal(directoryPath('d:/work/my app/'), 'D:\\work\\my app')
  assert.equal(directoryPath('D:/'), 'D:\\')
  assert.equal(directoryPath('/opt/1panel/apps/mixia/'), '/opt/1panel/apps/mixia')
  assert.equal(directoryPath('~/projects/mixia/'), '~/projects/mixia')
  assert.equal(directoryPath('/'), '/')
  assert.equal(directoryPath('file:///F:/demo-projects/%E5%AF%86%E5%8C%A3'), 'F:\\demo-projects\\密匣')
  assert.equal(serviceAddress('http://192.168.1.20:8080'), 'http://192.168.1.20:8080/')

  for (const unsafe of [
    '\\\\192.168.1.1\\share',
    '//192.168.1.1/share',
    'file://attacker/share',
    './relative',
    '../relative',
    'C:\\demo:stream',
    'javascript:alert(1)',
    'http://user:pass@192.168.1.20:8080',
  ]) {
    assert.equal(serviceAddress(unsafe), null, '应当拒绝不安全地址: ' + unsafe)
  }

  const tempRoot = mkdtempSync(join(tmpdir(), 'mixia-dir-'))
  const tempFile = join(tempRoot, 'script.bat')
  writeFileSync(tempFile, 'echo should-never-run')
  const opened = []
  setDirectoryOpener(async (resolved) => {
    opened.push(resolved)
    return true
  })

  db.prepare('DELETE FROM projects').run()
  const key = randomBytes(32)
  const token = createSession(key)
  const app = express().use(express.json()).use('/projects', projectsRouter)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    setDirectoryOpener(undefined)
    server.close()
    server.closeAllConnections()
    clearSession()
    rmSync(tempRoot, { recursive: true, force: true })
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/projects'

  async function request(path = '', method = 'GET', body, status = 200, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    assert.equal(res.status, status)
    return res.json()
  }

  const previousMode = process.env.MIXIA_LOCAL_OPEN
  const envNames = ['SSH_CONNECTION', 'SSH_CLIENT', 'PUBLIC_ORIGIN']
  const saved = envNames.map((key) => process.env[key])
  for (const key of envNames) delete process.env[key]
  t.after(() => {
    for (const [i, key] of [...envNames, 'MIXIA_LOCAL_OPEN'].entries()) {
      const value = i === envNames.length ? previousMode : saved[i]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  const crossPath = process.platform === 'win32' ? '/opt/1panel/apps/demo' : 'D:\\projects\\demo'
  const missingPath =
    process.platform === 'win32' ? join(tempRoot, 'missing-folder') : join(tempRoot, 'missing-folder')

  const created = await request('', 'POST', {
    name: '混合直达项目',
    directory: `"${tempRoot}"`,
    links: [
      { label: '', url: 'http://192.168.1.20:8080' },
      { label: '', url: `"${tempRoot}"` },
      { label: '', url: crossPath },
      { label: '不存在目录', url: missingPath },
      { label: '恶意脚本文件', url: tempFile },
    ],
  })

  const list = (await request()).projects
  const project = list.find((p) => p.id === created.id)
  assert.ok(project)
  assert.equal(project.links[0].label, '192.168.1.20:8080')
  assert.equal(project.links[0].url, 'http://192.168.1.20:8080/')
  assert.equal(project.links[2].label, 'demo')

  assert.equal(project.directory, tempRoot)
  assert.equal(project.links.length, 5)
  assert.ok(!db.prepare('SELECT directory FROM projects WHERE id=?').get(project.id).directory.includes(tempRoot))
  const openRoot = `/${project.id}/directory/open`
  await request(openRoot, 'POST', { revision: 'stale' }, 409)
  const openPath = `/${project.id}/services/1/open`
  await request(openPath, 'POST', {}, 409)
  delete process.env.MIXIA_LOCAL_OPEN
  const rev = { revision: project.revision }
  assert.equal((await request(openRoot, 'POST', rev)).reason, 'remote')
  assert.equal((await request(openPath, 'POST', rev)).reason, 'remote')
  process.env.MIXIA_LOCAL_OPEN = '1'
  assert.equal((await request(openPath, 'POST', rev, 200, { 'X-Forwarded-For': '127.0.0.1' })).reason, 'remote')
  process.env.SSH_CONNECTION = 'test'
  assert.equal((await request(openPath, 'POST', rev)).reason, 'remote')
  delete process.env.SSH_CONNECTION
  assert.equal(opened.length, 0)
  // 远程网址不允许调用本地目录打开接口
  await request(`/${project.id}/services/0/open`, 'POST', { revision: project.revision }, 400)
  // 旧 revision 触发并发保护
  await request(`/${project.id}/services/1/open`, 'POST', { revision: 'stale' }, 409)

  // 非本机 Host 头（模拟公网反向代理访问）自动降级为 remote，不调起服务端资源管理器
  const remoteRes = await new Promise((resolve, reject) => {
    const payload = JSON.stringify({ revision: project.revision })
    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port: server.address().port,
        path: `/projects/${project.id}/services/1/open`,
        method: 'POST',
        headers: {
          Host: 'vault.example.test',
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (raw += chunk))
        res.on('end', () => {
          try {
            assert.equal(res.statusCode, 200)
            resolve(JSON.parse(raw))
          } catch (err) {
            reject(err)
          }
        })
      },
    )
    req.on('error', reject)
    req.end(payload)
  })
  assert.deepEqual(remoteRes, {
    opened: false,
    reason: 'remote',
    path: directoryPath(tempRoot),
  })
  assert.equal(opened.length, 0)

  // 跨系统路径自动降级为 cross_platform
  const crossRes = await request(`/${project.id}/services/2/open`, 'POST', {
    revision: project.revision,
  })
  assert.deepEqual(crossRes, {
    opened: false,
    reason: 'cross_platform',
    path: crossPath,
  })

  // 目录不存在与非目录文件均拒绝打开且绝不执行文件
  const prevDisplay = process.env.DISPLAY
  if (process.platform === 'linux' && !prevDisplay && !process.env.WAYLAND_DISPLAY) {
    const headlessRes = await request(`/${project.id}/services/1/open`, 'POST', {
      revision: project.revision,
    })
    assert.equal(headlessRes.opened, false)
    assert.equal(headlessRes.reason, 'headless')
    process.env.DISPLAY = ':0'
  }
  try {
    const missingRes = await request(`/${project.id}/services/3/open`, 'POST', {
      revision: project.revision,
    })
    assert.equal(missingRes.opened, false)
    assert.equal(missingRes.reason, 'not_found')

    const fileRes = await request(`/${project.id}/services/4/open`, 'POST', {
      revision: project.revision,
    })
    assert.equal(fileRes.opened, false)
    assert.equal(fileRes.reason, 'not_directory')
    assert.equal(opened.length, 0)

    assert.equal((await request(openRoot, 'POST', { ...rev, directory: tempFile })).opened, true)
    assert.deepEqual(opened.splice(0), [realpathSync(tempRoot)])
    const okRes = await request(`/${project.id}/services/1/open`, 'POST', {
      revision: project.revision,
    })
    assert.equal(okRes.opened, true)
    assert.deepEqual(opened, [realpathSync(tempRoot)])

    // 单条服务同时配置云端网址 + 本地目录（多地址并存），并支持按 addrIndex 精准打开
    await request(`/${project.id}/services`, 'PATCH', {
      revision: project.revision,
      index: 1,
      service: {
        label: '云窗',
        url: 'http://192.168.1.20:9270',
        urls: ['http://192.168.1.20:9270', `"${tempRoot}"`, crossPath],
        kind: '应用',
        location: '',
        account: '',
        note: '本地与线上并存',
      },
    })
    let multiProject = (await request()).projects.find((p) => p.id === project.id)
    assert.deepEqual(multiProject.links[1].urls, [
      'http://192.168.1.20:9270/',
      directoryPath(tempRoot),
      crossPath,
    ])
    // addrIndex=0 是网页地址，拒绝目录打开；addrIndex=1 是本地目录，正常打开；addrIndex=2 跨系统降级
    await request(
      `/${project.id}/services/1/open`,
      'POST',
      { revision: multiProject.revision, addrIndex: 0 },
      400,
    )
    opened.length = 0
    const openSecond = await request(`/${project.id}/services/1/open`, 'POST', {
      revision: multiProject.revision,
      addrIndex: 1,
    })
    assert.equal(openSecond.opened, true)
    assert.deepEqual(opened, [realpathSync(tempRoot)])

    const openThird = await request(`/${project.id}/services/1/open`, 'POST', {
      revision: multiProject.revision,
      addrIndex: 2,
    })
    assert.equal(openThird.opened, false)
    assert.equal(openThird.reason, 'cross_platform')

    // 在外层「编辑项目」重命名项目时（未传单条服务的 urls），不会丢失该服务的附加地址
    await request(`/${project.id}`, 'PUT', {
      name: '个人开发项目',
      revision: multiProject.revision,
      expires_at: null,
      links: multiProject.links.map(({ index, label, url }) => ({ index, label, url })),
    })
    multiProject = (await request()).projects.find((p) => p.id === project.id)
    assert.equal(multiProject.name, '个人开发项目')
    assert.equal(multiProject.links[1].urls.length, 3)

    const id = multiProject.id
    const read = async () => (await request()).projects.find((p) => p.id === id)
    const save = async (service, status = 200) => {
      const project = await read()
      await request('/' + id + '/services', 'PATCH', {
        revision: project.revision, index: 1, service: { account: '', note: '', ...service },
      }, status)
      return (await read()).links[1]
    }
    const original = multiProject.links[1].urls
    const labels = ['正式站', '开发目录', '服务器目录']
    const password = randomBytes(16).toString('hex')
    await save({ urls: original, urlLabels: labels, password })
    await save({ url: original[1], urlLabels: ['重复主地址'] }, 400)
    assert.deepEqual((await read()).links[1].urlLabels, labels)
    const updated = await save({ url: 'nas:443', note: '旧客户端仅提交主地址' })
    assert.deepEqual(updated.urls, ['https://nas/', ...original.slice(1)])
    assert.deepEqual(updated.urlLabels, labels)
    assert(updated.has_password)
    assert(!db.prepare('SELECT links FROM projects WHERE id=?').get(id).links.includes('开发目录'))
    const outer = await read()
    const links = outer.links.map(({ index, label, url }) =>
      index === 1 ? { index, label, url: 'nas:444', urlLabels: ['备用'] } : { index, label, url })
    await request('/' + id, 'PUT', { ...outer, links })
    const renamed = (await read()).links[1]
    assert.deepEqual(renamed.urls, ['https://nas:444/', ...original.slice(1)])
    assert.deepEqual(renamed.urlLabels, ['备用', ...labels.slice(1)])
    await save({ urls: original, urlLabels: ['只有一个'] }, 400)
    await save({ urls: original, urlLabels: ['a'.repeat(81), '', ''] }, 400)
    await save({ urls: ['nas', 'https://nas/'] }, 400)
    const reordered = await save({ urls: renamed.urls.slice().reverse() })
    assert.deepEqual(reordered.urlLabels, renamed.urlLabels.slice().reverse())
    const single = await save({ urls: ['nas'], urlLabels: [''] })
    assert.deepEqual(single.urls, ['https://nas/'])
    assert.deepEqual(single.urlLabels, [''])
    const latest = await read()
    assert.equal((await request('/' + id + '/services/1/password?revision=' + latest.revision)).password, password)
    const host = 'a'.repeat(50) + '.' + 'b'.repeat(40) + '.test'
    assert.equal((await save({ url: host, label: '' })).label.length, 80)
    const long = await read()
    await request('/' + id, 'PUT', { ...long, name: '长域名可改名' })
    setDirectoryOpener(async () => { throw new Error('opener failed') })
    await save({ url: tempRoot })
    const failed = await request(openPath, 'POST', { revision: (await read()).revision })
    assert.equal(failed.reason, 'unavailable')
    assert.equal(failed.opened, false)

    // 项目目录不依赖服务，可单独修改、清空，旧客户端省略该字段时保留。
    assert.equal((await read()).directory, tempRoot)
    for (const directory of ['https://example.test', 'relative/path', '\\\\server\\share']) {
      await request('', 'POST', { name: '无效路径', directory, links: [] }, 400)
    }
    const standalone = await request('', 'POST', { name: '本地工程', directory: tempRoot, links: [] })
    const path = '/' + standalone.id
    const load = async () => (await request()).projects.find((p) => p.id === standalone.id)
    const initial = await load()
    assert.deepEqual(initial.links, [])
    await request(path, 'PUT', { name: '已改名', links: [], revision: initial.revision })
    const saved = await load()
    assert.equal(saved.directory, tempRoot)
    await request(path, 'PUT', { ...saved, directory: null })
    assert.equal((await load()).directory, null)
    await request(path + '/directory/open', 'POST', { revision: saved.revision }, 409)
    await request(path + '/directory/open', 'POST', { revision: (await load()).revision }, 400)
    assert.ok(realpathSync(tempRoot))
  } finally {
    if (process.platform === 'linux' && prevDisplay === undefined) delete process.env.DISPLAY
  }
})
