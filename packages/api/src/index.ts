import express from 'express'
import cors from 'cors'
import { validateStartup } from './lib/validate'
import { requireAuth } from './lib/auth'
import { startOutputCleanup } from './lib/output-files'

import authRouter      from './routes/auth'
import systemRouter    from './routes/system'
import agentsRouter   from './routes/agents'
import browserRouter  from './routes/browser'
import configRouter   from './routes/config'
import filesRouter    from './routes/files'
import contactsRouter from './routes/contacts'
import campaignsRouter from './routes/campaigns'
import analyzeRouter  from './routes/analyze'
import exportRouter   from './routes/export'
import repliesRouter  from './routes/replies'
import warmerRouter   from './routes/warmer'
import statsRouter    from './routes/stats'
import messagesRouter from './routes/messages'
import { startTargetSweep } from './lib/target-sweep'

async function main() {
  await validateStartup()

  const app  = express()
  const PORT = process.env.PORT ?? 3001
  app.set('trust proxy', 1)

  app.use(cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173', credentials: true }))
  app.use(express.json({ limit: '10mb' }))

  // Public endpoints
  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, timestamp: new Date().toISOString() }),
  )
  app.use('/api/auth', authRouter)

  // Everything else requires a valid session
  app.use('/api', requireAuth)

  app.use('/api/system',   systemRouter)
  app.use('/api/agents',    agentsRouter)
  app.use('/api/browser',   browserRouter)
  app.use('/api/config',    configRouter)
  app.use('/api/files',     filesRouter)
  app.use('/api/contacts',  contactsRouter)
  app.use('/api/campaigns', campaignsRouter)
  app.use('/api/analyze',   analyzeRouter)
  app.use('/api/export',    exportRouter)
  app.use('/api/replies',   repliesRouter)
  app.use('/api/warmer',    warmerRouter)
  app.use('/api/stats',     statsRouter)
  app.use('/api/messages',  messagesRouter)

  // Body parser / upload errors → clean JSON responses
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as { type?: string; status?: number; message?: string }
    if (res.headersSent) { res.destroy(); return }
    if (e?.type === 'entity.too.large') {
      res.status(413).json({ ok: false, error: 'Payload too large' })
      return
    }
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json({ ok: false, error: 'Invalid JSON body' })
      return
    }
    res.status(e?.status && e.status >= 400 ? e.status : 500).json({
      ok: false,
      error: e?.message ?? String(err),
    })
  })

  app.listen(PORT, () => console.log(`[api] listening on http://localhost:${PORT}`))
  startTargetSweep()
  startOutputCleanup()
}

main().catch((err) => {
  console.error('[api] fatal startup error:', err)
  process.exit(1)
})
