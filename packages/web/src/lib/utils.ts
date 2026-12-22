import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const API_BASE = import.meta.env.VITE_API_URL ?? ''

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const json = await apiFetchEnvelope<T>(path, init)
  return json.data
}

// Same as apiFetch, but keeps top-level envelope fields (pagination meta,
// aggregate stats, facets) next to `data`.
export async function apiFetchEnvelope<T, M = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
): Promise<{ data: T } & M> {
  const headers = new Headers(init?.headers)
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData
  if (init?.body !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    if (window.location.pathname !== '/login') window.location.assign('/login')
    throw new Error('Unauthorized')
  }
  const json = await res.json().catch(() => ({ ok: false, error: res.statusText })) as {
    ok: boolean
    error?: string
    data: T
  } & M
  if (!json.ok) throw new Error(json.error ?? 'API error')
  return json
}
