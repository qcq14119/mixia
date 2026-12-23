// Local Windows launchers share a path, never a copy of the SQLite file.
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const { createHash } = require('node:crypto')

function same(a, b) {
  return fs.realpathSync.native(a).toLowerCase() === fs.realpathSync.native(b).toLowerCase()
}

function resolveVault(home, project, choice) {
  const pointer = path.join(home, 'vault-path.txt')
  const standard = path.join(home, 'data', 'accounts.db')
  const source = project && path.join(project, 'data', 'accounts.db')
  // A portable checkout always follows its own database, including after a folder move.
  if (project && fs.existsSync(path.join(project, 'config', 'portable-v1'))) {
    if (choice === 'desktop') throw Error('conflict')
    if (!fs.existsSync(source) || !fs.statSync(source).size) throw Error('missing')
    return source
  }
  const saved = fs.existsSync(pointer)
  if (choice) {
    if (!['project', 'desktop'].includes(choice)) throw Error('choice')
    const selected = choice === 'project' ? source : standard
    if (!selected || !fs.statSync(selected).isFile()) throw Error('missing')
    fs.mkdirSync(home, { recursive: true })
    const temp = pointer + '.' + process.pid
    fs.writeFileSync(temp, selected, { flag: 'wx' })
    fs.renameSync(temp, pointer)
    return selected
  }
  if (saved) {
    const file = fs.readFileSync(pointer, 'utf8').trim().replace(/^\uFEFF/, '')
    if (!path.isAbsolute(file) || path.basename(file) !== 'accounts.db' || !fs.statSync(file).isFile())
      throw Error('missing')
    return file
  }
  if (source && fs.existsSync(source)) {
    if (fs.existsSync(standard) && !same(source, standard)) throw Error('conflict')
    return resolveVault(home, project, 'project')
  }
  return source && !fs.existsSync(standard) ? source : standard
}

// The OS releases the named pipe even after a crash. Acquire before loading SQLite.
function claimVault(file, ready, failed) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const absolute = fs.existsSync(file)
    ? fs.realpathSync.native(file)
    : path.join(fs.realpathSync.native(path.dirname(file)), path.basename(file))
  const hash = createHash('sha256').update(absolute.toLowerCase()).digest('hex')
  const guard = net.createServer(socket => socket.destroy())
  guard.on('error', failed)
  guard.listen('\\\\.\\pipe\\Mixia.Vault.' + hash, () => {
    guard.unref()
    ready()
  })
  return guard
}

function launchWindows(start) {
  const home = path.join(process.env.LOCALAPPDATA, 'Mixia')
  const project = path.join(__dirname, '..', '..')
  const custom = process.env.DB_PATH
  const db = custom || resolveVault(home, project)
  if (db === ':memory:') return start()
  process.env.DB_PATH = db
  if (fs.existsSync(db) || (!custom && fs.existsSync(path.join(home, 'vault-path.txt'))))
    process.env.MIXIA_EXISTING_DB = '1'
  claimVault(db, start, () => {
    console.error('[密匣] 无法独占账号库。请先在桌面版托盘菜单中选择「退出」，或关闭其他启动窗口。')
    process.exit(1)
  })
}

if (require.main === module) {
  try {
    const home = path.join(process.env.LOCALAPPDATA, 'Mixia')
    resolveVault(home, path.join(__dirname, '..', '..'), process.argv[2])
    console.log('[密匣] 已设置共享库位置，未移动或改写数据库。')
  } catch {
    console.error('[密匣] 无法设置共享库位置，请检查所选目录中是否已有 accounts.db。')
    process.exitCode = 1
  }
}

module.exports = { resolveVault, claimVault, launchWindows }
