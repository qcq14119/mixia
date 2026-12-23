const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { resolveVault, claimVault } = require('../../scripts/windows/vault.cjs')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mixia-shared-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const home = path.join(dir, 'local')
  const project = path.join(dir, '源码 目录')
  function database(base) {
    const folder = path.join(base, 'data')
    fs.mkdirSync(folder, { recursive: true })
    return path.join(folder, 'accounts.db')
  }
  return { home, project, source: database(project), standard: database(home) }
}

test('只有 BAT 旧库时记录原路径，不创建副本，移动或损坏指针后拒绝回落', t => {
  const { home, project, source, standard } = fixture(t)
  fs.writeFileSync(source, 'existing')
  assert.equal(resolveVault(home, project), source)
  assert.equal(resolveVault(home), source)
  assert.equal(fs.existsSync(standard), false)
  assert.equal(fs.readFileSync(source, 'utf8'), 'existing')
  fs.renameSync(source, source + '.old')
  assert.throws(() => resolveVault(home, project))
  fs.writeFileSync(path.join(home, 'vault-path.txt'), 'relative/path')
  assert.throws(() => resolveVault(home))
  assert.equal(fs.existsSync(standard), false)
})

test('新安装共用 Windows 默认库，两份旧库需要明确选择，不自动合并', t => {
  const { home, project, source, standard } = fixture(t)
  assert.equal(resolveVault(home, project), standard)
  assert.equal(resolveVault(home), standard)
  fs.writeFileSync(standard, 'desktop')
  assert.equal(resolveVault(home, project), standard)
  fs.writeFileSync(source, 'web')
  assert.throws(() => resolveVault(home, project), /conflict/)
  assert.equal(resolveVault(home, project, 'project'), source)
  assert.equal(resolveVault(home), source)
  assert.equal(resolveVault(home, project, 'desktop'), standard)
  assert.equal(resolveVault(home, project), standard)
  assert.equal(fs.readFileSync(standard, 'utf8'), 'desktop')
  assert.equal(fs.readFileSync(source, 'utf8'), 'web')
})

test('同一账号库不能重复启动，关闭后可以切换入口', { skip: process.platform !== 'win32' }, async t => {
  const { source } = fixture(t)
  const acquire = () => new Promise((resolve, reject) => {
    const guard = claimVault(source, () => resolve(guard), reject)
  })
  const first = await acquire()
  first.ref()
  try {
    fs.writeFileSync(source, 'demo')
    await assert.rejects(acquire(), { code: 'EADDRINUSE' })
  } finally {
    await new Promise(done => first.close(done))
  }
  const next = await acquire()
  next.close()
})
