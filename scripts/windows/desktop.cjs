// A private pipe to the parent process controls the desktop session.
const { claimVault } = require('./vault.cjs')
const readline = require('node:readline')

claimVault(process.env.DB_PATH, run, () => {
  process.stdout.write('MIXIA_BUSY\n', () => process.exit(1))
})

function run() {
  process.env.MIXIA_LOCAL_OPEN = '1'
  const { server } = require('./server/dist/index.js')
  const { db } = require('./server/dist/db.js')
  const { clearSession, isUnlocked, configureTimeout } = require('./server/dist/session.js')
  let closing = false
  let active = false
  function shutdown() {
    if (closing) return
    closing = true
    clearSession()
    server.close(() => {
      db.close()
      process.exit(0)
    })
    server.closeAllConnections()
  }

  function sync() {
    const unlocked = isUnlocked()
    if (active && !unlocked) process.stdout.write('MIXIA_LOCKED\n')
    active = unlocked
  }

  server.once('error', err => {
    if (err.code !== 'EADDRINUSE') throw err
    server.listen(0, '127.0.0.1')
  })
  server.once('listening', () => {
    process.stdout.write('MIXIA_READY ' + server.address().port + '\n')
  })
  const input = readline.createInterface({ input: process.stdin, terminal: false })
  input.on('line', line => {
    const folder = /^backup ([a-f0-9]{32}) ([A-Za-z0-9+/=]*)$/.exec(line)
    if (folder) {
      const { withUnlockedKey } = require('./server/dist/session.js')
      const { selectFolder } = require('./server/dist/backup.js')
      withUnlockedKey(key => selectFolder(key,folder[1],Buffer.from(folder[2],'base64').toString('utf8')))
    }
    if (line === 'lock') clearSession()
    if (/^timeout (5|15|30|60|120)$/.test(line)) {
      process.env.LOCK_TIMEOUT_MIN = line.slice(8)
      configureTimeout()
    }
    sync()
    if (line === 'show') process.stdout.write(active ? 'MIXIA_SHOW\n' : 'MIXIA_SHOW_LOCKED\n')
  })
  setInterval(sync, 1000).unref()
  input.on('close', shutdown)
  process.stdin.on('error', shutdown)
}
