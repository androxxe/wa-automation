import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export interface AuthUser {
  id:       string
  username: string
  name:     string
  role:     string
}

interface AuthContextValue {
  user:    AuthUser | null
  loading: boolean
  login:   (username: string, password: string) => Promise<void>
  logout:  () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'include' })
        if (res.ok) {
          const json = await res.json() as { ok: boolean; data: AuthUser }
          if (!cancelled && json.ok) setUser(json.data)
        }
      } catch {
        // Network/API error — leave unauthenticated; login page will retry.
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  async function login(username: string, password: string): Promise<void> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    const json = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' })) as {
      ok: boolean
      data?: AuthUser
      error?: string
    }
    if (!res.ok || !json.ok || !json.data) {
      throw new Error(json.error ?? 'Login failed')
    }
    setUser(json.data)
  }

  async function logout(): Promise<void> {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    } finally {
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
