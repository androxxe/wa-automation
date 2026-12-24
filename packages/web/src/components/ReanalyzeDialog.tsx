import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/utils'
import { useToast } from '@/lib/toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { SelectField } from '@/components/ui/select'

type ReanalyzeMode = 'unclassified' | 'stubs'

interface ReanalyzeStatus {
  running: boolean
  jobId: string | null
  mode: ReanalyzeMode | null
  pid: number | null
  startedAt: string | null
  finishedAt: string | null
  exitCode: number | null
  logs: string[]
}

const EMPTY_STATUS: ReanalyzeStatus = {
  running: false,
  jobId: null,
  mode: null,
  pid: null,
  startedAt: null,
  finishedAt: null,
  exitCode: null,
  logs: [],
}

export default function ReanalyzeDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { toast } = useToast()
  const [mode, setMode] = useState<ReanalyzeMode>('unclassified')
  const [count, setCount] = useState<number | null>(null)
  const [status, setStatus] = useState<ReanalyzeStatus>(EMPTY_STATUS)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wasRunning = useRef(false)

  // Preview matching count whenever dialog opens / mode changes
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setCount(null)
    setError(null)
    apiFetch<{ mode: ReanalyzeMode; count: number }>(
      `/api/replies/reanalyze/preview?mode=${mode}`,
    )
      .then((data) => { if (!cancelled) setCount(data.count) })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)) })
    return () => { cancelled = true }
  }, [open, mode])

  // Poll job status while dialog is open
  useEffect(() => {
    if (!open) return
    let cancelled = false
    const poll = async () => {
      try {
        const data = await apiFetch<ReanalyzeStatus>('/api/replies/reanalyze/status')
        if (cancelled) return
        setStatus(data)
        if (data.running) {
          wasRunning.current = true
          return
        }
        if (wasRunning.current && data.jobId) {
          wasRunning.current = false
          if (data.exitCode === 0) {
            toast({ title: 'Reanalyze selesai', variant: 'success' })
            onDone()
          } else {
            toast({
              title: 'Reanalyze selesai dengan error',
              description: `Exit code ${data.exitCode ?? 'null'} — cek log di dialog`,
              variant: 'destructive',
            })
            onDone()
          }
        }
      } catch {
        // Keep polling; transient errors possible while API busy
      }
    }
    void poll()
    const timer = setInterval(() => { void poll() }, 1500)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [open, onDone, toast])

  // When dialog opens while a job is already running, remember it
  useEffect(() => {
    if (open && status.running) wasRunning.current = true
  }, [open, status.running])

  async function handleStart() {
    setStarting(true)
    setError(null)
    try {
      const res = await apiFetch<{ jobId: string; mode: ReanalyzeMode; count: number }>(
        '/api/replies/reanalyze',
        { method: 'POST', body: JSON.stringify({ mode }) },
      )
      wasRunning.current = true
      setStatus({
        ...EMPTY_STATUS,
        running: true,
        jobId: res.jobId,
        mode: res.mode,
        startedAt: new Date().toISOString(),
        logs: [`[ui] Queued reanalyze ${res.mode} for ${res.count} replies…`],
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      toast({ title: 'Gagal memulai reanalyze', description: message, variant: 'destructive' })
    } finally {
      setStarting(false)
    }
  }

  const isRunning = status.running || starting
  const canStart = count !== null && count > 0 && !isRunning
  const modeHint = mode === 'unclassified' ? 'claudeCategory kosong' : 'Stub dengan category "unclear"'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reanalyze Replies (AI)</DialogTitle>
          <DialogDescription>
            Jalankan ulang analisis AI untuk reply yang belum terklasifikasi atau stub auto-skipped.
            Proses berjalan di background; kamu bisa menutup dialog dan membukanya lagi untuk cek progress.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reanalyze-mode">Target reply</Label>
            <SelectField
              id="reanalyze-mode"
              value={mode}
              onValueChange={(v) => setMode(v as ReanalyzeMode)}
              disabled={isRunning}
              contentClassName="max-w-[calc(100vw-2rem)]"
              options={[
                { value: 'unclassified', label: 'Belum terklasifikasi' },
                { value: 'stubs', label: 'Auto-skipped stubs' },
              ]}
            />
            <p className="text-xs text-muted-foreground">
              {modeHint}
              {' · '}
              {count === null
                ? 'Menghitung jumlah reply…'
                : `${count} reply cocok untuk dianalisa ulang.`}
            </p>
          </div>

          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Analisis AI akan mengisi/menimpa kategori, sentimen, ringkasan, dan jawaban pada reply
            yang diproses. Batch size default 20; jangan tutup paksa container saat proses berjalan.
          </div>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}

          {status.logs.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{status.running ? 'Running…' : status.exitCode === 0 ? 'Selesai' : 'Log terakhir'}</span>
                {status.running && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                    memproses
                  </span>
                )}
              </div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs sm:max-h-64">
                {status.logs.slice(-120).join('\n')}
              </pre>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={() => { void handleStart() }} disabled={!canStart}>
            {isRunning ? 'Running…' : `Start Reanalyze${count !== null ? ` (${count})` : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
