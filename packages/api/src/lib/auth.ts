import { createHash, randomBytes } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { db } from './db'
import { redis } from './queue'

export const SESSION_COOKIE = 'aice_session'
export const SESSION_TTL_SECONDS = Math.max(
  300,
  parseInt(process.env.AUTH_SESSION_TTL_HOURS ?? '168', 10) * 60 * 60,
)
export const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true'

export interface AuthUser {
  id:       string
  username: string
  name:     string
  role:     string
}

function sessionKey(token: string): string {
  return `auth:session:${createHash('sha256').update(token).digest('hex')}`
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const raw = part.slice(idx + 1).trim()
    if (!key) continue
    try {
      out[key] = decodeURIComponent(raw)
    } catch {
      out[key] = raw
    }
  }
  return out
}

export function getSessionToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie)
  return cookies[SESSION_COOKIE] ?? null
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await redis.set(sessionKey(token), userId, 'EX', SESSION_TTL_SECONDS)
  return token
}

export async function destroySession(token: string | null): Promise<void> {
  if (!token) return
  await redis.del(sessionKey(token))
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite:  'lax',
    secure:    COOKIE_SECURE,
    path:      '/',
    maxAge:    SESSION_TTL_SECONDS * 1000,
  })
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' })
}

export async function getSessionUser(req: Request): Promise<AuthUser | null> {
  const token = getSessionToken(req)
  if (!token) return null
  const userId = await redis.get(sessionKey(token))
  if (!userId) return null
  const user = await db.user.findUnique({
    where:  { id: userId },
    select: { id: true, username: true, name: true, role: true, isActive: true },
  })
  if (!user?.isActive) {
    await redis.del(sessionKey(token))
    return null
  }
  return { id: user.id, username: user.username, name: user.name, role: user.role }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await getSessionUser(req)
    if (!user) {
      res.status(401).json({ ok: false, error: 'Unauthorized' })
      return
    }
    req.user = user
    next()
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ ok: false, error: 'Unauthorized' })
    return
  }
  if (req.user.role !== 'ADMIN') {
    res.status(403).json({ ok: false, error: 'Admin access required' })
    return
  }
  next()
}
