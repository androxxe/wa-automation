import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { apiFetch } from '@/lib/utils'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function RestartButton() {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function waitForApi(): Promise<boolean> {
    // Give the API time to exit before checking health, otherwise the old
    // process may still answer while it is about to die.
    await sleep(2500)
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' })
        if (res.ok) {
          const json = await res.json().catch(() => ({ ok: false })) as { ok?: boolean }
          if (json.ok) return true
        }
      } catch {
        // API still restarting.
      }
      await sleep(2000)
    }
    return false
  }

  async function handleConfirm() {
    setSubmitting(true)
    setError(null)
    try {
      await apiFetch('/api/system/restart', { method: 'POST' })
      setConfirmOpen(false)
      setRestarting(true)
      const ok = await waitForApi()
      if (ok) {
        await sleep(600)
        window.location.reload()
      } else {
        setRestarting(false)
        setError('Server belum kembali setelah 2 menit. Cek log container lalu refresh manual.')
      }
    } catch (err) {
      setConfirmOpen(false)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setError(null); setConfirmOpen(true) }}
        className="w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
      >
        <RotateCcw className="h-4 w-4 shrink-0" />
        Restart Services
      </button>

      {confirmOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/50"
            onClick={() => { if (!submitting) setConfirmOpen(false) }}
          />
          <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md mx-4 p-6 space-y-4">
            <h3 className="font-semibold">Restart API & Worker?</h3>
            <p className="text-sm text-muted-foreground">
              Semua proses aplikasi (API + worker/browser agent) akan di-restart. Job yang sedang
              berjalan harus selesai dulu; kalau masih ada job aktif, restart akan ditolak.
              Sesi WhatsApp tetap tersimpan di profile.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={submitting}
                className="border text-sm px-4 py-2 rounded-md disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={submitting}
                className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
              >
                {submitting ? 'Restarting…' : 'Restart Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {restarting && (
        <div className="fixed inset-0 z-[100] bg-background/95 flex items-center justify-center p-4">
          <div className="text-center space-y-4 max-w-sm">
            <div className="mx-auto h-10 w-10 rounded-full border-4 border-muted border-t-primary animate-spin" />
            <div>
              <p className="font-semibold">Restarting services…</p>
              <p className="text-sm text-muted-foreground mt-1">
                API dan worker sedang dimulai ulang. Halaman akan reload otomatis setelah server kembali.
              </p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/50"
            onClick={() => setError(null)}
          />
          <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md mx-4 p-6 space-y-4">
            <h3 className="font-semibold">Restart gagal</h3>
            <p className="text-sm text-muted-foreground break-words">{error}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setError(null)}
                className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
