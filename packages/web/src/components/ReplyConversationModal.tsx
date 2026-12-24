import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/lib/toast'
import type { ConversationEntry } from '@aice/shared'

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<ConversationEntry['status'], string> = {
  SENT:    'bg-green-100 text-green-700',
  FAILED:  'bg-red-100 text-red-600',
  BLOCKED: 'bg-orange-100 text-orange-700',
}

// ─── Screenshot viewer ────────────────────────────────────────────────────────

function ScreenshotView({ path, onClose }: { path: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <button
        type="button"
        aria-label="Close screenshot"
        className="absolute inset-0 h-full w-full cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="self-end text-sm text-white opacity-80 hover:opacity-100"
        >
          Close ✕
        </button>
        <img
          src={`/api/replies/screenshot?p=${encodeURIComponent(path)}`}
          alt="conversation screenshot"
          className="max-h-[80dvh] w-auto max-w-full rounded-lg object-contain shadow-2xl"
        />
      </div>
    </div>
  )
}

// ─── Conversation Thread + Reply Modal ────────────────────────────────────────

export default function ReplyConversationModal({
  replyId,
  phone,
  storeName,
  incomingBody,
  conversation,
  onClose,
  onRefresh,
}: {
  replyId:       string
  phone:         string
  storeName:     string
  incomingBody:  string
  conversation:  ConversationEntry[] | null
  onClose:       () => void
  onRefresh:     () => void
}) {
  const { toast } = useToast()
  const [body, setBody]         = useState('')
  const [error, setError]       = useState<string | null>(null)
  const [screenshot, setScreenshot] = useState<string | null>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const sendMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ requestId: string; status: string; agentId?: number }>(
        '/api/messages/send',
        {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ phone, body, replyId }),
        },
      ),
    onSuccess: (data) => {
      setBody('')
      setError(null)
      toast({
        title: 'Reply queued',
        description: `${data.agentId ? `Via agent ${data.agentId}. ` : ''}Request: ${data.requestId}`,
        variant: 'success',
      })
      onRefresh()
      // Worker appends the conversation entry asynchronously — refresh again shortly after
      setTimeout(onRefresh, 3000)
    },
    onError: (e) => setError(String(e)),
  })

  const entries = conversation ?? []
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('id-ID', {
      day:    '2-digit',
      month:  'short',
      hour:   '2-digit',
      minute: '2-digit',
    })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col rounded-lg border bg-background shadow-lg sm:max-h-[85vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b px-4 pb-3 pt-4 sm:px-5">
          <div className="min-w-0">
            <h3 className="break-words text-base font-semibold">Conversation — {storeName}</h3>
            <p className="break-all font-mono text-xs text-muted-foreground">{phone}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 break-words sm:mx-5">
            {error}
          </div>
        )}

        {/* Thread */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 px-4 py-4 sm:px-5">
          {/* Incoming (contact) bubble */}
          <div className="flex">
            <div className="max-w-[85%] bg-muted rounded-lg rounded-bl-none px-3 py-2 text-sm shadow-sm">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wide">Reply dari toko</p>
              <p className="whitespace-pre-wrap break-words">{incomingBody}</p>
            </div>
          </div>

          {/* Outbound (operator) bubbles */}
          {entries.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">Belum ada balasan terkirim.</p>
          )}
          {entries.map((e) => (
            <div key={e.requestId ?? `${e.sentAt}-${e.body}`} className="flex justify-end">
              <div className="max-w-[85%] bg-primary/10 rounded-lg rounded-br-none px-3 py-2 text-sm shadow-sm">
                <p className="whitespace-pre-wrap break-words">{e.body}</p>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_STYLES[e.status] ?? 'bg-gray-100 text-gray-600'}`}>
                    {e.status}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{fmt(e.sentAt)}</span>
                  {e.agentId !== undefined && (
                    <span className="text-[10px] text-muted-foreground">agent #{e.agentId}</span>
                  )}
                </div>
                {e.failReason && (
                  <p className="text-[10px] text-red-600 mt-1 break-words" title={e.failReason}>
                    {e.failReason}
                  </p>
                )}
                {e.screenshotPath && (
                  <button
                    type="button"
                    onClick={() => setScreenshot(e.screenshotPath ?? null)}
                    className="mt-1.5 block"
                    title="View screenshot"
                  >
                    <img
                      src={`/api/replies/screenshot?p=${encodeURIComponent(e.screenshotPath)}`}
                      alt="sent reply screenshot"
                      className="h-24 w-auto rounded border cursor-pointer hover:opacity-80 transition-opacity"
                    />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Composer */}
        <div className="space-y-2 border-t px-4 py-4 sm:px-5">
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            maxLength={2048}
            placeholder="Tulis balasan… (bypass daily cap & working hours)"
            className="resize-y"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Kirim sebagai balasan ke {storeName} — lewat agent online.
            </p>
            <div className="flex w-full shrink-0 gap-2 sm:w-auto">
              <button
                type="button"
                onClick={onRefresh}
                className="flex-1 rounded-md border px-3 py-2 text-sm hover:bg-accent sm:flex-none sm:py-1.5"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => { setError(null); sendMutation.mutate() }}
                disabled={sendMutation.isPending || body.trim().length === 0}
                className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50 sm:flex-none sm:py-1.5"
              >
                {sendMutation.isPending ? 'Sending…' : 'Send reply'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {screenshot && <ScreenshotView path={screenshot} onClose={() => setScreenshot(null)} />}
    </div>
  )
}
