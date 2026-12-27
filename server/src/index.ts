import express from 'express'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { authRouter } from './routes/auth'
import { platformsRouter } from './routes/platforms'
import { accountsRouter } from './routes/accounts'
import { importerRouter } from './routes/importer'
import { exporterRouter } from './routes/exporter'
import { projectsRouter } from './routes/projects'
import { trashRouter } from './routes/trash'
import { backupsRouter } from './routes/backups'
import { configureTimeout } from './session'

configureTimeout()

const app = express()
const dev = process.argv.includes('--dev')
const PORT = Number(process.env.PORT ?? (dev ? 7331 : 7330))
const host = dev ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
const web = join(__dirname, '../../web/dist')
const site = process.env.PUBLIC_ORIGIN?.trim()
if (site && (new URL(site).origin !== site || !site.startsWith('https://'))) {
  throw new Error('PUBLIC_ORIGIN 必须是 HTTPS 站点地址，末尾不含斜杠')
}
if (!dev && !existsSync(join(web, 'index.html'))) throw new Error('请先在根目录执行 npm run build')
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('PORT 无效')

app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Cache-Control': 'no-store',
  })
  // 开发代理保留原始 Host。服务器反向代理需要明确配置公开域名。
  const authority = req.get('host') || ''
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(authority)
  const origin = req.get('origin')
  const permitted = local ? 'http://' + authority : site
  if (
    !permitted ||
    (!local && 'https://' + authority !== site) ||
    (origin && origin !== permitted) ||
    (req.get('Sec-Fetch-Site') === 'cross-site' && req.path.startsWith('/api/'))
  ) {
    res.status(403).json({ error: '请使用本机地址或已配置的 HTTPS 域名' })
    return
  }
  if (!local && req.path.toLowerCase().replace(/\/+$/, '') === '/api/setup') {
    res.status(403).json({ error: '首次设置请通过本机或 SSH 隧道访问' })
    return
  }
  next()
})
app.use('/api/backups', backupsRouter)
app.use(express.json({ limit: '5mb' }))

// 健康检查
app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.use('/api', authRouter)
app.use('/api/trash', trashRouter)
app.use('/api/projects', projectsRouter)
app.use('/api/platforms', platformsRouter)
app.use('/api/accounts', accountsRouter)
app.use('/api/import', importerRouter)
app.use('/api/export', exporterRouter)

if (!dev) app.use(express.static(web, { cacheControl: false, dotfiles: 'deny' }))
app.use((_req, res) => {
  res.status(404).json({ error: '未找到资源' })
})

// 统一错误处理
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _next: express.NextFunction,
  ) => {
    // 请求体可能含凭证，不记录请求、SQL 或原始异常内容。
    const status = (err as Error & { status?: number }).status
    if (status === 400 || status === 413) {
      res.status(status).json({ error: '请求格式或大小不符合要求' })
      return
    }
    console.error('API request failed', err.name)
    res.status(500).json({ error: '服务器内部错误' })
  },
)

export const server = app.listen(PORT, host, () => {
  console.log('[密匣] 服务已启动，端口 ' + PORT)
})
