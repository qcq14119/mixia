// Copy only production code from a fresh build, never a developer's working tree.
const fs = require('node:fs')
const path = require('node:path')
const out = path.resolve('payload')
const notices = []
function copy(file) {
  const dest = path.join(out, file)
  fs.mkdirSync(path.dirname(dest), {recursive:true})
  fs.copyFileSync(file, dest)
}
for (const dir of ['server','web']) {
  for(const file of fs.readdirSync(dir+'/dist', {recursive:true})) {
    if (/\.(js|css|html|ico)$/.test(file)) copy(path.join(dir,'dist',file))
  }
  const lock = JSON.parse(fs.readFileSync(dir+'/package-lock.json','utf8'))
  for(const [key,pkg] of Object.entries(lock.packages)) {
    if(!key || pkg.dev) continue
    const folder = path.join(dir,key)
    if (!fs.existsSync(folder)) {
      if(pkg.optional) continue
      throw new Error('Missing package '+key)
    }
    const license = fs.readdirSync(folder).filter(f=>/^(licen[cs]e|notice|copying)(\.|$)/i.test(f))
    notices.push(key+' '+pkg.version+' ('+pkg.license+')')
    for(const file of license) {
      if(fs.statSync(path.join(folder,file)).isFile()) notices.push(fs.readFileSync(path.join(folder,file),'utf8'))
    }
    if (dir!=='server') continue
    for(const file of fs.readdirSync(folder,{recursive:true})) {
      if(/(^|[\\/])(node_modules|test|tests|example|examples|\.bin|\.github|benchmarks?)([\\/]|$)/i.test(file))continue
      if(!/\.(?:js|cjs|mjs|json|types)$/i.test(file) && !license.includes(file)) continue
      const source = path.join(folder,file)
      if(fs.statSync(source).isFile()) copy(source)
    }
  }
}
copy('server/node_modules/better-sqlite3/build/Release/better_sqlite3.node')
fs.writeFileSync(path.join(out,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n'))
