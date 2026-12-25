// Shared local launcher. Only the two application packages are needed in production.
const { spawnSync, spawn } = require('node:child_process')
const { existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { createHash } = require('node:crypto')
const { join } = require('node:path')
const root = join(__dirname, '..')
process.chdir(root)
if (Number(process.versions.node.split('.')[0]) < 22) {
  console.error('请安装 Node.js 24 LTS')
  process.exit(1)
}
function npm(cwd, ...args) {
  const result = spawnSync('npm', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
  if (result.status !== 0) process.exit(result.status || 1)
}
function digest(paths) {
  const hash = createHash('sha256').update(process.platform + process.arch + process.versions.modules)
  for (const path of paths) hash.update(path).update(readFileSync(path))
  return hash.digest('hex')
}
function diff(path, expected) {
  return !existsSync(path) || readFileSync(path, 'utf8') !== expected
}
for (const dir of ['server', 'web']) {
  const deps = digest([dir + '/package.json', dir + '/package-lock.json'])
  const stamp = dir + '/node_modules/.mixia-deps'
  if (diff(stamp, deps) || !existsSync(dir + '/node_modules/typescript')) {
    console.log('[密匣] 安装依赖 · ' + dir)
    npm(dir, 'ci', '--include=dev', '--no-audit', '--no-fund')
    writeFileSync(stamp, deps)
  }
  const files = readdirSync(dir + '/src', { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile() && /\.(css|tsx?)$/.test(x.name))
    .map((x) => join(x.parentPath, x.name))
    .sort()
  const inputs = [...files, dir + '/tsconfig.json', stamp]
  if (dir === 'web')
    inputs.push(
      'web/vite.config.ts',
      'web/index.html',
      'web/tailwind.config.js',
      'web/postcss.config.js',
      'ico/dt.ico',
    )
  const signature = digest(inputs)
  const built = dir + '/node_modules/.mixia-build'
  if (
    diff(built, signature) ||
    !existsSync(dir + (dir === 'web' ? '/dist/index.html' : '/dist/index.js'))
  ) {
    npm(dir, 'run', 'build')
    writeFileSync(built, signature)
  }
}
process.env.NODE_ENV = 'production'
process.env.HOST = '127.0.0.1'
if (process.platform === 'win32' && process.argv.includes('--open')) {
  process.env.MIXIA_LOCAL_OPEN ??= '1'
}
function start() {
  const url = 'http://localhost:' + (process.env.PORT || 7330)
  console.log('[密匣] ' + url + '  保留此窗口，按 Ctrl+C 停止。')
  const { server } = require('../server/dist/index.js')
  if (
    process.platform === 'win32' &&
    process.argv.includes('--open') &&
    /^http:\/\/localhost:\d+$/.test(url)
  ) {
    server.once('listening', () =>
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
      }).unref(),
    )
  }
}

if (process.platform !== 'win32') start()
else {
  try {
    require('./windows/vault.cjs').launchWindows(start)
  } catch (err) {
    console.error(err.message === 'conflict'
      ? '[密匣] 发现两份账号库，未合并。请先按 README 选择要共用的库。'
      : '[密匣] 无法打开共享库。请检查原磁盘与目录，或按 README 重新指定位置。')
    process.exitCode = 1
  }
}
