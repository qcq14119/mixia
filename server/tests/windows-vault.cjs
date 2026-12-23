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

test('全新源码库默认存放在项目目录，两份旧库需要明确选择，不自动合并', t => {
  const { home, project, source, standard } = fixture(t)
  assert.equal(resolveVault(home, project), source)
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

test('便携目录随文件夹移动，BAT 忽略旧位置，丢失数据时拒绝另建账号库', t => {
  const { home, project, source, standard } = fixture(t)
  fs.writeFileSync(source, 'portable')
  fs.writeFileSync(standard, 'legacy')
  resolveVault(home, project, 'desktop')
  fs.mkdirSync(path.join(project, 'config'))
  fs.writeFileSync(path.join(project, 'config', 'portable-v1'), '1')
  const moved = project + '-moved'
  fs.renameSync(project, moved)
  const local = path.join(moved, 'data', 'accounts.db')
  assert.equal(resolveVault(home, moved), local)
  fs.renameSync(local, local + '.backup')
  assert.throws(() => resolveVault(home, moved), /missing/)
  assert.equal(fs.readFileSync(standard, 'utf8'), 'legacy')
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
