import { Router } from 'express'
import { z } from 'zod'
import { db } from '../lib/db'
import {
  clearSessionCookie,
  createSession,
  destroySession,
  getSessionToken,
  requireAuth,
  setSessionCookie,
} from '../lib/auth'
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../lib/password'

const router: import('express').Router = Router()

// ─── Simple in-memory login rate limiter ──────────────────────────────────────

const LOGIN_WINDOW_MS = 10 * 60 * 1000
const LOGIN_MAX_ATTEMPTS = 10
const loginAttempts = new Map<string, { count: number; resetAt: number }>()

function getClientKey(req: import('express').Request): string {
  return `${req.ip ?? 'unknown'}:${String((req.body as { username?: unknown } | undefined)?.username ?? '').toLowerCase()}`
}

function isRateLimited(key: string): boolean {
  const entry = loginAttempts.get(key)
  if (!entry) return false
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(key)
    return false
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS
}

function recordFailure(key: string): void {
  const now = Date.now()
  const entry = loginAttempts.get(key)
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS })
  } else {
    entry.count++
  }
  // Opportunistic cleanup to avoid unbounded growth
  if (loginAttempts.size > 1000) {
    for (const [k, v] of loginAttempts) {
      if (now > v.resetAt) loginAttempts.delete(k)
    }
  }
}

// ─── POST /api/auth/login ─────────────────────────────────────────────────────

const LoginBody = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
})

router.post('/login', async (req, res) => {
  const parsed = LoginBody.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Username and password are required' })
    return
  }

  const username = parsed.data.username.toLowerCase()
  const { password } = parsed.data
  const key = getClientKey(req)

  if (isRateLimited(key)) {
    res.status(429).json({ ok: false, error: 'Too many login attempts. Try again later.' })
    return
  }

  try {
    const user = await db.user.findUnique({ where: { username } })
    const passwordOk = verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH)
    if (!user?.isActive || !passwordOk) {
      recordFailure(key)
      res.status(401).json({ ok: false, error: 'Invalid username or password' })
      return
    }

    loginAttempts.delete(key)
    const token = await createSession(user.id)
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => {})
    setSessionCookie(res, token)
    res.json({
      ok: true,
      data: { id: user.id, username: user.username, name: user.name, role: user.role },
    })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────

router.get('/me', requireAuth, (req, res) => {
  res.json({ ok: true, data: req.user })
})

// ─── POST /api/auth/logout ────────────────────────────────────────────────────

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await destroySession(getSessionToken(req))
    clearSessionCookie(res)
    res.json({ ok: true, data: null })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

// ─── POST /api/auth/change-password ───────────────────────────────────────────

const ChangePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8, 'New password must be at least 8 characters'),
})

router.post('/change-password', requireAuth, async (req, res) => {
  const parsed = ChangePasswordBody.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: parsed.error.message })
    return
  }
  try {
    const user = await db.user.findUnique({ where: { id: req.user?.id } })
    if (!user) {
      res.status(404).json({ ok: false, error: 'User not found' })
      return
    }
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      res.status(400).json({ ok: false, error: 'Current password is incorrect' })
      return
    }
    await db.user.update({
      where: { id: user.id },
      data:  { passwordHash: hashPassword(parsed.data.newPassword) },
    })
    res.json({ ok: true, data: null })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

export default router
