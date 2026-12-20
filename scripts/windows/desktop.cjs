// Windows tray host owns stdin. Closing that pipe also stops the local service.
const { server } = require('./server/dist/index.js')
const { db } = require('./server/dist/db.js')
const { clearSession } = require('./server/dist/session.js')
let closing = false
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

server.once('error', err => {
  if (err.code !== 'EADDRINUSE') throw err
  // Never send the browser to another application already using our port.
  server.listen(0, '127.0.0.1')
})
server.once('listening', () => {
  process.stdout.write('MIXIA_READY ' + server.address().port + '\n')
})
process.stdin.on('end', shutdown)
process.stdin.on('error', shutdown)
process.stdin.resume()
