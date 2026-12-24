import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { apiFetch } from '@/lib/utils'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default function RestartButton({ onActivate }: { onActivate?: () => void }) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [forceRestart, setForceRestart] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorBusy, setErrorBusy] = useState(false)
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

  async function runRestart(force: boolean) {
    setSubmitting(true)
    setError(null)
    setErrorBusy(false)
    try {
      await apiFetch('/api/system/restart', {
        method: 'POST',
        body: JSON.stringify({ force }),
      })
      setConfirmOpen(false)
      setRestarting(true)
      setForceRestart(false)
      const ok = await waitForApi()
      if (ok) {
        await sleep(600)
        window.location.reload()
      } else {
        setRestarting(false)
        setError('Server belum kembali setelah 2 menit. Cek log container lalu refresh manual.')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setConfirmOpen(false)
      setError(message)
      setErrorBusy(message.includes('job aktif'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { onActivate?.(); setError(null); setErrorBusy(false); setForceRestart(false); setConfirmOpen(true) }}
        className="w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
      >
        <RotateCcw className="h-4 w-4 shrink-0" />
        Restart Services
      </button>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!submitting) setConfirmOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart API & Worker?</AlertDialogTitle>
            <AlertDialogDescription>
              Semua proses aplikasi (API + worker/browser agent) akan di-restart. Job yang sedang
              berjalan harus selesai dulu; kalau masih ada job aktif, restart akan ditolak kecuali
              kamu memilih Force Restart. Sesi WhatsApp tetap tersimpan di profile.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-3">
            <Checkbox
              id="restart-force"
              checked={forceRestart}
              onCheckedChange={(v) => setForceRestart(v === true)}
            />
            <div className="space-y-1">
              <Label htmlFor="restart-force" className="cursor-pointer text-amber-800">
                Force Restart
              </Label>
              <p className="text-xs text-amber-700">
                Hentikan paksa job aktif (kirim/polling/validasi). Pesan yang sedang dikirim bisa
                terputus dan di-retry — berisiko duplicate send.
              </p>
            </div>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={(e) => {
                e.preventDefault()
                void runRestart(forceRestart)
              }}
              className={forceRestart ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
            >
              {submitting ? 'Restarting…' : forceRestart ? 'Force Restart Now' : 'Restart Now'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={error !== null}
        onOpenChange={(open) => { if (!open) { setError(null); setErrorBusy(false) } }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart gagal</AlertDialogTitle>
            <AlertDialogDescription className="break-words">{error}</AlertDialogDescription>
          </AlertDialogHeader>
          {errorBusy && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <strong>Force Restart</strong> akan menghentikan paksa job yang sedang berjalan. Pesan
              yang sedang dikirim bisa terputus dan di-retry — berisiko duplicate send.
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Close</AlertDialogCancel>
            {errorBusy && (
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(e) => {
                  e.preventDefault()
                  setError(null)
                  setErrorBusy(false)
                  void runRestart(true)
                }}
              >
                Force Restart
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
