import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { requireAdmin } from '../lib/auth'
import { redis } from '../lib/queue'

const router: import('express').Router = Router()

const SYSTEM_COMMAND_CHANNEL = process.env.SYSTEM_COMMAND_CHANNEL ?? 'system:command'
const RESTART_MIN_INTERVAL_MS = 10_000
let lastRestartAt = 0

/**
 * POST /api/system/restart — restart the whole app stack (API + worker).
 *
 * Orchestration:
 *   1. Publish a restart command to the worker and wait for its ack.
 *   2. Worker rejects the command (409) if it has active jobs unless the
 *      caller explicitly requests `force: true` (force restart interrupts
 *      active jobs and may cause retried/duplicate sends).
 *   3. When worker accepts, both processes exit cleanly; Docker Compose
 *      `restart: unless-stopped` brings the containers back up.
 */
router.post('/restart', requireAdmin, async (req, res) => {
  const force = (req.body as { force?: unknown } | undefined)?.force === true
  const now = Date.now()
  if (now - lastRestartAt < RESTART_MIN_INTERVAL_MS) {
    res.status(429).json({ ok: false, error: 'Restart already in progress. Please wait.' })
    return
  }
  lastRestartAt = now

  const requestId = randomUUID()
  const resultChannel = `system:restart:result:${requestId}`
  const sub = redis.duplicate()
  let settled = false

  try {
    await sub.subscribe(resultChannel)
    const result = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          resolve({ ok: false, error: 'Worker did not respond to restart request' })
        }
      }, 8000)

      sub.on('message', (_channel: string, message: string) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          resolve(JSON.parse(message) as { ok: boolean; error?: string })
        } catch {
          resolve({ ok: false, error: 'Invalid worker response' })
        }
      })

      redis
        .publish(SYSTEM_COMMAND_CHANNEL, JSON.stringify({ cmd: 'restart', requestId, force }))
        .catch((err) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve({ ok: false, error: String(err) })
        })
    })

    await sub.unsubscribe(resultChannel).catch(() => {})
    await sub.quit().catch(() => {})

    if (!result.ok) {
      lastRestartAt = 0
      const busy = result.error?.startsWith('BUSY:')
      res.status(busy ? 409 : 503).json({
        ok: false,
        error: busy ? result.error?.slice('BUSY:'.length) : (result.error ?? 'Restart failed'),
      })
      return
    }

    console.log(`[system] restart accepted (requestId=${requestId}, force=${force}) — exiting API for Docker restart`)
    res.status(202).json({ ok: true, data: { restarting: true, requestId } })
    res.on('finish', () => {
      setTimeout(() => process.exit(0), 500)
    })
  } catch (err) {
    await sub.quit().catch(() => {})
    lastRestartAt = 0
    res.status(500).json({ ok: false, error: String(err) })
  }
})

export default router
