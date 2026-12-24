import { useEffect, useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import ReplyConversationModal from '@/components/ReplyConversationModal'
import TableScroll from '@/components/TableScroll'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { SelectField } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { useToast } from '@/lib/toast'
import { useConfirm, usePrompt } from '@/lib/confirm'
import type { CampaignStatus, MessageStatus, AreaEnqueuePreview, ConversationEntry } from '@aice/shared'

// ─── Fail-reason modal ────────────────────────────────────────────────────────

function FailReasonModal({ reason, onClose }: { reason: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md mx-4 p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 className="font-semibold text-sm">Pesan gagal dikirim</h3>
        <p className="text-sm text-muted-foreground break-words">{reason}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground">
            Tutup
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Screenshot Modal ─────────────────────────────────────────────────────────

function ScreenshotModal({ path, onClose }: { path: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <button
        type="button"
        aria-label="Close screenshot"
        className="absolute inset-0 w-full h-full cursor-default"
        onClick={onClose}
      />
      <div className="relative max-w-2xl w-full mx-4 z-10">
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-8 right-0 text-white text-sm opacity-80 hover:opacity-100"
        >
          Close ✕
        </button>
        <img
          src={`/api/replies/screenshot?p=${encodeURIComponent(path)}`}
          alt="reply screenshot"
          className="w-full max-h-[80dvh] object-contain rounded-lg shadow-2xl"
        />
      </div>
    </div>
  )
}

// ─── Mark Invalid Modal ────────────────────────────────────────────────────────

function MarkInvalidModal({
  replyBody,
  onConfirm,
  onClose,
  loading,
}: {
  replyBody: string
  onConfirm: () => void
  onClose: () => void
  loading: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md mx-4 p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 className="font-semibold text-sm">Mark reply as invalid?</h3>
        <p className="text-sm text-muted-foreground break-words">Reply: <span className="font-mono text-xs break-all">{replyBody.slice(0, 60)}{replyBody.length > 60 ? '…' : ''}</span></p>
        <p className="text-xs text-muted-foreground">This will set the category to "Invalid" while keeping the answer.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={loading} className="px-4 py-2 text-sm rounded-md border hover:bg-accent disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 text-sm rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            {loading ? 'Marking…' : 'Mark Invalid'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Enqueue modal (two tabs: Preview + Select Contacts) ─────────────────────

interface PickerContact {
  id:                   string
  storeName:            string
  phoneNorm:            string
  seqNo:                string | null
  alreadyReplied:       boolean
  previousCampaignName: string | null
}

interface PickerArea {
  areaId:   string
  areaName: string
  contacts: PickerContact[]
}

function EnqueueModal({
  campaignId,
  preview,
  onConfirm,
  onClose,
  loading,
}: {
  campaignId: string
  preview:    AreaEnqueuePreview[]
  onConfirm:  (contactIds?: string[]) => void
  onClose:    () => void
  loading:    boolean
}) {
  const [tab, setTab]               = useState<'preview' | 'contacts'>('preview')
  const [pickerData, setPickerData] = useState<PickerArea[] | null>(null)
  const [pickerLoading, setPickerLoading] = useState(false)
  const [selected, setSelected]     = useState<Set<string>>(new Set())
  const [search, setSearch]         = useState('')

  // Load contacts when switching to the contacts tab
  async function loadContacts() {
    if (pickerData) return
    setPickerLoading(true)
    try {
      const data = await apiFetch<PickerArea[]>(`/api/campaigns/${campaignId}/contacts`)
      setPickerData(data)
      // Pre-select all non-already-replied contacts
      const ids = data.flatMap((a) => a.contacts.filter((c) => !c.alreadyReplied).map((c) => c.id))
      setSelected(new Set(ids))
    } catch (err) { console.error(err) }
    setPickerLoading(false)
  }

  function handleTabChange(t: 'preview' | 'contacts') {
    setTab(t)
    if (t === 'contacts') loadContacts()
  }

  function toggleContact(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function toggleArea(area: PickerArea) {
    const enabled = area.contacts.filter((c) => !c.alreadyReplied)
    const allSel  = enabled.every((c) => selected.has(c.id))
    setSelected((prev) => {
      const next = new Set(prev)
      for (const c of enabled) allSel ? next.delete(c.id) : next.add(c.id)
      return next
    })
  }

  const totalEligible = pickerData?.flatMap((a) => a.contacts.filter((c) => !c.alreadyReplied)).length ?? 0
  const totalReplied  = pickerData?.flatMap((a) => a.contacts.filter((c) => c.alreadyReplied)).length ?? 0

  const filteredData = pickerData?.map((area) => ({
    ...area,
    contacts: search
      ? area.contacts.filter((c) => c.storeName.toLowerCase().includes(search.toLowerCase()) || c.phoneNorm.includes(search))
      : area.contacts,
  })).filter((a) => a.contacts.length > 0)

  function handleConfirm() {
    if (tab === 'contacts' && pickerData) {
      onConfirm(Array.from(selected))
    } else {
      onConfirm()
    }
  }

  const confirmCount = tab === 'contacts'
    ? selected.size
    : preview.reduce((s, r) => s + r.willSend, 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-2xl mx-4 flex flex-col max-h-[90dvh]">
        {/* Header + tabs */}
        <div className="px-4 sm:px-6 pt-5 pb-0 border-b">
          <h3 className="font-semibold mb-3">Start Campaign</h3>
          <div className="flex gap-1 overflow-x-auto">
            {(['preview', 'contacts'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTabChange(t)}
                className={`text-sm px-4 py-1.5 rounded-t-md border-b-2 transition-colors ${
                  tab === t
                    ? 'border-primary text-primary font-medium'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {t === 'preview' ? 'Preview' : 'Select Contacts'}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 space-y-4">

          {/* ── Preview tab ── */}
          {tab === 'preview' && (
            <>
              <TableScroll className="rounded-lg border">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-muted text-xs uppercase text-muted-foreground">
                    <tr>
                      {['Area', 'Total', 'Wrong Type', 'Not Validated', 'Ready', 'Will Send', 'Target'].map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {preview.map((row) => (
                      <tr key={row.areaId} className={row.available === 0 ? 'bg-red-50/50' : row.warning ? 'bg-yellow-50/50' : ''}>
                        <td className="px-3 py-2 font-medium">{row.areaName}</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">{row.totalInArea}</td>
                        <td className="px-3 py-2 text-center">
                          {row.wrongType > 0 ? <span className="text-xs text-orange-600">{row.wrongType}</span> : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.notValidated > 0 ? <span className="text-xs text-yellow-600 font-medium">{row.notValidated} need WA check</span> : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-2 text-center font-semibold">
                          <span className={row.available === 0 ? 'text-red-600' : 'text-green-700'}>{row.available}</span>
                        </td>
                        <td className="px-3 py-2 text-center font-bold">{row.willSend}</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">{row.target}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              {preview.some((r) => r.notValidated > 0) && (
                <p className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded px-3 py-2">
                  Some contacts haven't been WA-validated yet. Go to <strong>Contacts → Validasi WA</strong> first.
                </p>
              )}
            </>
          )}

          {/* ── Select Contacts tab ── */}
          {tab === 'contacts' && (
            <>
              {pickerLoading && <p className="text-sm text-muted-foreground text-center py-8">Loading contacts…</p>}

              {pickerData && (
                <>
                  {/* Search + counter */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <Input
                      type="text"
                      placeholder="Search store name or phone…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="flex-1"
                    />
                    <span className="text-xs text-muted-foreground shrink-0">
                      <span className="font-semibold text-foreground">{selected.size}</span> / {totalEligible} selected
                      {totalReplied > 0 && <span className="ml-1">({totalReplied} already replied)</span>}
                    </span>
                  </div>

                  {/* Contact list grouped by area */}
                  <div className="rounded-lg border divide-y overflow-y-auto max-h-96">
                    {filteredData?.length === 0 && (
                      <p className="px-4 py-6 text-sm text-muted-foreground text-center">No contacts match</p>
                    )}
                    {filteredData?.map((area) => {
                      const enabled  = area.contacts.filter((c) => !c.alreadyReplied)
                      const allSel   = enabled.length > 0 && enabled.every((c) => selected.has(c.id))
                      const someSel  = enabled.some((c) => selected.has(c.id))
                      return (
                        <div key={area.areaId}>
                          {/* Area header with select-all toggle */}
                          <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 sticky top-0">
                            <Checkbox
                              checked={allSel ? true : someSel ? 'indeterminate' : false}
                              onCheckedChange={() => toggleArea(area)}
                              disabled={enabled.length === 0}
                            />
                            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-1">{area.areaName}</span>
                            <span className="text-xs text-muted-foreground">
                              {enabled.filter((c) => selected.has(c.id)).length}/{enabled.length}
                            </span>
                          </div>
                          {/* Contacts */}
                          {area.contacts.map((c) => (
                            <div
                              key={c.id}
                              className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 sm:px-6 py-2 text-sm ${c.alreadyReplied ? 'opacity-50' : 'hover:bg-accent/50'}`}
                            >
                              <Checkbox
                                checked={!c.alreadyReplied && selected.has(c.id)}
                                disabled={c.alreadyReplied}
                                onCheckedChange={() => toggleContact(c.id)}
                              />
                              <span className="flex-1 min-w-0 break-words">{c.storeName}</span>
                              <span className="text-xs text-muted-foreground font-mono break-all">{c.phoneNorm}</span>
                              {c.alreadyReplied && (
                                <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">Replied</span>
                              )}
                              {!c.alreadyReplied && c.previousCampaignName && (
                                <span
                                  className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-1.5 py-0.5 rounded-full shrink-0"
                                  title={`Previously sent in: ${c.previousCampaignName}`}
                                >
                                  {c.previousCampaignName}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-4 border-t flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="border text-sm px-4 py-2 rounded-md">Cancel</button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading || (tab === 'contacts' && selected.size === 0)}
            className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
          >
            {loading ? 'Starting…' : `Confirm — send to ${confirmCount} contact${confirmCount !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Complete campaign modal ─────────────────────────────────────────────────

function CompleteCampaignModal({
  campaignName,
  onClose,
  onConfirm,
  loading,
}: {
  campaignName: string
  onClose: () => void
  onConfirm: () => void
  loading: boolean
}) {
  const [step, setStep] = useState<'confirm' | 'verify'>('confirm')
  const [nameInput, setNameInput] = useState('')
  const nameMatches = nameInput === campaignName

  function handleContinue() {
    setStep('verify')
    setNameInput('')
  }

  function handleConfirm() {
    if (nameMatches) {
      onConfirm()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md mx-4 p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-5">
        {step === 'confirm' && (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold text-base">Mark Campaign as Completed?</h3>
                <p className="text-xs text-muted-foreground mt-1 break-words">Campaign: <span className="font-medium break-all">{campaignName}</span></p>
              </div>
              <button type="button" onClick={onClose} className="text-muted-foreground text-sm shrink-0">×</button>
            </div>

            <div className="bg-yellow-50 border border-yellow-200 rounded px-3 py-2 space-y-2">
              <p className="text-sm font-medium text-yellow-800">⚠ Warning</p>
              <p className="text-xs text-yellow-700">
                This action is <strong>irreversible</strong>. All remaining unsent and queued messages will be marked as completed. The campaign status will change to COMPLETED and cannot be resumed.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="border text-sm px-4 py-2 rounded-md">Cancel</button>
              <button
                type="button"
                onClick={handleContinue}
                className="bg-yellow-500 text-white text-sm px-4 py-2 rounded-md hover:bg-yellow-600"
              >
                Continue
              </button>
            </div>
          </>
        )}

        {step === 'verify' && (
          <>
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold text-base">Type campaign name to confirm</h3>
              <button type="button" onClick={onClose} className="text-muted-foreground text-sm shrink-0">×</button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                To prevent accidental completion, enter the campaign name exactly:
              </p>
              <div className="relative">
                <Input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={campaignName}
                  className="pr-24 font-mono"
                />
                <div className="absolute right-3 top-2.5 text-xs">
                  {nameInput.length > 0 && (
                    <span className={nameMatches ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                      {nameMatches ? '✓ Match' : '✗ No match'}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground text-center break-all">
                Expected: <span className="font-mono font-medium">{campaignName}</span>
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => { setStep('confirm'); setNameInput('') }}
                className="border text-sm px-4 py-2 rounded-md"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setNameInput('')}
                disabled={nameInput.length === 0}
                className="border text-sm px-4 py-2 rounded-md disabled:opacity-50"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!nameMatches || loading}
                className="bg-red-600 text-white text-sm px-4 py-2 rounded-md disabled:opacity-50 hover:bg-red-700"
              >
                {loading ? 'Completing…' : 'Complete Campaign'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Manual send modal ───────────────────────────────────────────────────────

function ManualSendModal({
  template,
  onClose,
  agents,
  prefilledPhone,
  prefilledBody,
  messageId,
  campaignId,
}: {
  template:       string
  onClose:        () => void
  agents:         AgentSummary[]
  prefilledPhone?: string
  prefilledBody?:  string
  messageId?:      string
  campaignId:      string
}) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [phone, setPhone]     = useState(prefilledPhone ?? '')
  const [body, setBody]       = useState(prefilledBody ?? template)
  const [agentId, setAgentId] = useState('')
  const [error, setError]     = useState<string | null>(null)

  useEffect(() => {
    setPhone(prefilledPhone ?? '')
  }, [prefilledPhone])

  useEffect(() => {
    setBody(prefilledBody ?? template)
  }, [prefilledBody, template])

  const normalizedPhone = phone.trim().replace(/[^\d+]/g, '')
  const disabled        = !normalizedPhone || body.trim().length === 0

  const mutation = useMutation({
    mutationFn: () => apiFetch<{ requestId: string; status: string; agentId?: number }>(
      '/api/messages/send',
      {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          phone: normalizedPhone,
          body,
          ...(agentId ? { agentId: Number(agentId) } : {}),
          ...(messageId ? { messageId } : {}),
        }),
      },
    ),
    onSuccess: (data) => {
      toast({
        title: 'Manual send queued',
        description: `${data.agentId ? `Via agent ${data.agentId}. ` : ''}Request: ${data.requestId}`,
        variant: 'success',
      })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', campaignId] })
      onClose()
    },
    onError: (e) => setError(String(e)),
  })

  const onlineAgents = agents.filter((a) => a.status === 'ONLINE' && !a.validationOnly)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-lg mx-4 p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold text-base">Manual send</h3>
            <p className="text-xs text-muted-foreground">Bypasses campaign queue; sends immediately via an online agent.</p>
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground text-sm shrink-0">×</button>
        </div>

        {error && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 break-words">{error}</div>
        )}

        <div className="space-y-3">
          {messageId && (
            <p className="text-xs text-muted-foreground">Manual resend for message ID: {messageId}</p>
          )}
          <div className="space-y-1">
            <Label htmlFor="manual-send-phone" className="text-muted-foreground">Phone</Label>
            <Input
              id="manual-send-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))}
              placeholder="62xxxxxxxxxx"
              readOnly={!!messageId}
              className={messageId ? 'bg-muted/40 cursor-not-allowed' : ''}
            />
            <p className="text-xs text-muted-foreground">Digits only, include country code.</p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="manual-send-body" className="text-muted-foreground">Body</Label>
            <Textarea
              id="manual-send-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              maxLength={2048}
            />
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span>{messageId ? 'Prefilled from message; editable.' : 'Prefilled from campaign template; editable.'}</span>
              <span>{body.length}/2048</span>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="manual-send-agent" className="text-muted-foreground">Agent (optional)</Label>
            <SelectField
              id="manual-send-agent"
              value={agentId}
              onValueChange={setAgentId}
              options={[
                { value: '', label: 'Auto-pick online agent' },
                ...agents.map((a) => ({
                  value: String(a.id),
                  label: `${a.name} ${a.status !== 'ONLINE' ? '(offline)' : ''}${a.validationOnly ? ' (validation-only)' : ''}`,
                  disabled: a.status !== 'ONLINE' || a.validationOnly,
                })),
              ]}
            />
            {onlineAgents.length === 0 && (
              <span className="text-xs text-red-600">No online agents available.</span>
            )}
          </div>

          <p className="text-xs text-muted-foreground">Manual send respects working hours; offline/validation agents are disabled.</p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="border text-sm px-4 py-2 rounded-md">Cancel</button>
          <button
            type="button"
            onClick={() => { setError(null); mutation.mutate() }}
            disabled={disabled || mutation.isPending || onlineAgents.length === 0}
            className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
          >
            {mutation.isPending ? 'Sending…' : 'Send now'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface CampaignArea {
  areaId:        string
  sendLimit:     number | null
  sentCount:     number
  replyCount:    number
  targetReached: boolean
  qualifyingReplyCount?: number
  area:          { name: string; department: { name: string } }
}

interface Campaign {
  id:           string
  name:         string
  bulan:        string
  campaignType: string
  status:       CampaignStatus
  template:     string
  totalCount:     number
  sentCount:      number
  deliveredCount: number
  readCount:      number
  failedCount:    number
  replyCount:     number
  cancelledCount: number
  expiredCount:   number
  targetRepliesPerArea: number | null
  targetReplyMode?:     'ALL' | 'YES' | 'YES_NO'
  areas:        CampaignArea[]
}

interface MessageMetadata {
  pollDiagnostics?: Array<{ detectedAt: string; reason: string; phone: string }>
  staleDetectionCount?: number
  reanalyzedBy?: string
  reanalyzedAt?: string
  [key: string]: unknown
}

interface Message {
  id:         string
  phone:      string
  status:     MessageStatus
  sentAt:     string | null
  failReason: string | null
  contact:    { storeName: string }
  reply:      {
    id: string
    body: string
    claudeCategory: string | null
    jawaban: number | null
    screenshotPath: string | null
    conversation: ConversationEntry[] | null
  } | null
  agent:      { name: string } | null
  body?:      string
  metadata:   MessageMetadata | null
}

interface AgentSummary {
  id:             number
  name:           string
  status:         string
  validationOnly: boolean
}

interface AppConfigData {
  defaultTargetRepliesPerArea: number
}

const STATUS_COLORS: Record<CampaignStatus, string> = {
  DRAFT:     'bg-gray-100 text-gray-600',
  RUNNING:   'bg-green-100 text-green-700',
  PAUSED:    'bg-yellow-100 text-yellow-700',
  COMPLETED: 'bg-blue-100 text-blue-700',
  CANCELLED: 'bg-red-100 text-red-600',
}

const MSG_STATUS_COLORS: Record<string, string> = {
  READ:      'bg-green-100 text-green-700',
  DELIVERED: 'bg-blue-100 text-blue-700',
  SENT:      'bg-indigo-100 text-indigo-700',
  FAILED:    'bg-red-100 text-red-600',
  CANCELLED: 'bg-gray-100 text-gray-500',
  QUEUED:    'bg-purple-100 text-purple-700',
  PENDING:   'bg-gray-100 text-gray-500',
  EXPIRED:   'bg-orange-100 text-orange-600',
}

function MetadataCell({ metadata }: { metadata: MessageMetadata | null }) {
  if (!metadata) return <span className="text-muted-foreground/40 text-xs">—</span>
  return (
    <pre className="text-[10px] font-mono whitespace-pre-wrap break-all w-64 sm:w-96 max-w-full max-h-48 overflow-auto bg-muted/30 rounded p-2">
      {JSON.stringify(metadata, null, 2)}
    </pre>
  )
}

export default function CampaignDetail() {
  const { id }        = useParams<{ id: string }>()
  const queryClient   = useQueryClient()
  const { toast }     = useToast()
  const confirm       = useConfirm()
  const prompt        = usePrompt()
  const [page, setPage]           = useState(1)
  const [failModal, setFailModal] = useState<string | null>(null)
  const [preview, setPreview]     = useState<AreaEnqueuePreview[] | null>(null)
  const [manualCtx, setManualCtx] = useState<{ phone?: string; body?: string; messageId?: string } | null>(null)
  const [completeModal, setCompleteModal] = useState(false)
  const [screenshot, setScreenshot] = useState<string | null>(null)
  const [invalidReplyId, setInvalidReplyId] = useState<string | null>(null)
  const [viewReplyMsgId, setViewReplyMsgId] = useState<string | null>(null)
  const eventSourceRef            = useRef<EventSource | null>(null)

  const { data: campaign } = useQuery<Campaign>({
    queryKey: ['campaign', id],
    queryFn:  () => apiFetch<Campaign>(`/api/campaigns/${id}`),
    enabled:  !!id,
  })

  const { data: agents = [] } = useQuery<AgentSummary[]>({
    queryKey: ['agents'],
    queryFn:  () => apiFetch<AgentSummary[]>('/api/agents'),
    refetchInterval: 10000,
  })

  const { data: config } = useQuery<AppConfigData>({
    queryKey: ['config'],
    queryFn:  () => apiFetch<AppConfigData>('/api/config'),
  })

  const { data: messagesData } = useQuery<{ messages: Message[]; total: number }>({
    queryKey: ['campaign-messages', id, page],
    queryFn:  () => apiFetch(`/api/campaigns/${id}/messages?page=${page}&limit=50`),
    enabled:  !!id,
  })
  const messages   = messagesData?.messages ?? []
  const total      = messagesData?.total ?? 0

  // SSE — invalidate queries on any event
  useEffect(() => {
    if (!id) return
    const es = new EventSource(`/api/campaigns/${id}/events`)
    es.onmessage = () => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    }
    eventSourceRef.current = es
    return () => es.close()
  }, [id, queryClient])

  const previewMutation = useMutation({
    mutationFn: () => apiFetch<AreaEnqueuePreview[]>(`/api/campaigns/${id}/enqueue?preview=true`, { method: 'POST' }),
    onSuccess:  (rows) => setPreview(rows),
    onError:    (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const enqueueMutation = useMutation({
    mutationFn: (contactIds?: string[]) =>
      apiFetch(`/api/campaigns/${id}/enqueue`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(contactIds ? { contactIds } : {}),
      }),
    onSuccess: () => {
      setPreview(null)
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const actionMutation = useMutation({
    mutationFn: (verb: 'pause' | 'resume' | 'cancel') =>
      apiFetch(`/api/campaigns/${id}/${verb}`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
    },
  })

  const completeMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/campaigns/${id}/complete`, { method: 'POST' }),
    onSuccess: () => {
      toast({ title: 'Campaign marked as completed', variant: 'success' })
      setCompleteModal(false)
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const topupMutation = useMutation({
    mutationFn: ({ areaId, count }: { areaId?: string; count?: number }) =>
      apiFetch<{ totalEnqueued: number; areas: { areaName: string; enqueued: number; skipped: string | null }[] }>(
        `/api/campaigns/${id}/topup`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(areaId ? { areaId } : {}), ...(count ? { count } : {}) }) },
      ),
    onSuccess: (result) => {
      const summary = result.areas.filter((a) => a.enqueued > 0).map((a) => `${a.areaName}: +${a.enqueued}`).join(', ')
      const skipped = result.areas
        .filter((a) => a.enqueued === 0 && a.skipped)
        .map((a) => `${a.areaName}: ${a.skipped}`)
        .join(' · ')
      toast(summary
        ? { title: 'Top-up queued', description: skipped ? `${summary} · Skipped: ${skipped}` : summary, variant: 'success' }
        : { title: 'No contacts topped up', description: skipped || 'No fresh contacts available to top up' })
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const promptTopup = async (areaId?: string) => {
    const input = await prompt({
      title: 'Top up contacts per area',
      description: 'How many contacts to top up per area? Leave empty to use the default formula.',
      placeholder: 'Leave empty for default',
      validate: (value) => {
        if (value.trim() === '') return null
        const n = parseInt(value, 10)
        return Number.isNaN(n) || n <= 0 ? 'Please enter a valid positive number.' : null
      },
    })
    if (input === null) return
    const count = input.trim() === '' ? undefined : parseInt(input, 10)
    topupMutation.mutate({ areaId, count })
  }

  const deleteMessageMutation = useMutation({
    mutationFn: (messageId: string) =>
      apiFetch(`/api/campaigns/${id}/messages/${messageId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const retryFailedMutation = useMutation({
    mutationFn: (messageIds?: string[]) =>
      apiFetch<{ retried: number; skipped: number }>(
        `/api/campaigns/${id}/retry-failed`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(messageIds ? { messageIds } : {}) },
      ),
    onSuccess: (result) => {
      const msg = result.retried > 0
        ? `${result.retried} message${result.retried !== 1 ? 's' : ''} re-queued${result.skipped > 0 ? `, ${result.skipped} skipped (invalid phone)` : ''}.`
        : result.skipped > 0 ? 'All failed messages have invalid phone numbers and cannot be retried.' : 'No failed messages to retry.'
      toast({ title: 'Retry failed', description: msg })
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const unexpireMutation = useMutation({
    mutationFn: (messageIds?: string[]) =>
      apiFetch<{ unexpired: number }>(
        `/api/campaigns/${id}/unexpire`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(messageIds ? { messageIds } : {}) },
      ),
    onSuccess: (result) => {
      toast(result.unexpired > 0
        ? {
            title: 'Messages unexpired',
            description: `${result.unexpired} message${result.unexpired !== 1 ? 's' : ''} moved back to SENT for reply polling.`,
            variant: 'success',
          }
        : { title: 'No expired messages to unexpire' })
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
      queryClient.invalidateQueries({ queryKey: ['campaign', id] })
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  const updateReplyMutation = useMutation({
    mutationFn: ({ replyId, category, jawaban }: { replyId: string; category: string; jawaban: string }) =>
      apiFetch(`/api/replies/${replyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, jawaban: jawaban === 'null' ? null : (jawaban === '1' ? 1 : 0) }),
      }),
    onSuccess: () => {
      setInvalidReplyId(null)
      queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })
    },
    onError: (e) => toast({ title: 'Request failed', description: String(e), variant: 'destructive' }),
  })

  if (!campaign) return <div className="text-muted-foreground py-8 text-center">Loading…</div>

  const totalPages = Math.ceil(total / 50)

  return (
    <>
      {failModal && <FailReasonModal reason={failModal} onClose={() => setFailModal(null)} />}
      {preview && id && (
        <EnqueueModal
          campaignId={id}
          preview={preview}
          onConfirm={(contactIds) => enqueueMutation.mutate(contactIds)}
          onClose={() => setPreview(null)}
          loading={enqueueMutation.isPending}
        />
      )}
      {manualCtx && campaign && (
        <ManualSendModal
          template={campaign.template}
          agents={agents}
          prefilledPhone={manualCtx.phone}
          prefilledBody={manualCtx.body}
          messageId={manualCtx.messageId}
          campaignId={campaign.id}
          onClose={() => setManualCtx(null)}
        />
      )}
      {completeModal && campaign && (
        <CompleteCampaignModal
          campaignName={campaign.name}
          onClose={() => setCompleteModal(false)}
          onConfirm={() => completeMutation.mutate()}
          loading={completeMutation.isPending}
        />
      )}
      {screenshot && <ScreenshotModal path={screenshot} onClose={() => setScreenshot(null)} />}
      {invalidReplyId && messages.length > 0 && (
        (() => {
            const msg = messages.find((m) => m.reply?.id === invalidReplyId)
            if (!msg?.reply) return null
            const currentJawaban = msg.reply.jawaban === null ? 'null' : String(msg.reply.jawaban)
            return (
              <MarkInvalidModal
                replyBody={msg.reply.body}
                onConfirm={() => updateReplyMutation.mutate({ replyId: invalidReplyId, category: 'invalid', jawaban: currentJawaban })}
                onClose={() => setInvalidReplyId(null)}
                loading={updateReplyMutation.isPending}
              />
            )
          })()
      )}
      {viewReplyMsgId && (() => {
        const msg = messages.find((m) => m.id === viewReplyMsgId)
        if (!msg?.reply) return null
        return (
          <ReplyConversationModal
            replyId={msg.reply.id}
            phone={msg.phone}
            storeName={msg.contact.storeName}
            incomingBody={msg.reply.body}
            conversation={msg.reply.conversation}
            onClose={() => setViewReplyMsgId(null)}
            onRefresh={() => queryClient.invalidateQueries({ queryKey: ['campaign-messages', id] })}
          />
        )
      })()}

      <div className="min-w-0 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold tracking-tight break-words">{campaign.name}</h2>
            <p className="text-muted-foreground">
              {campaign.bulan} — <span className="font-medium">{campaign.campaignType}</span>
            </p>
          </div>
          <span className={`text-sm px-3 py-1 rounded-full font-medium shrink-0 ${STATUS_COLORS[campaign.status]}`}>
            {campaign.status}
          </span>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-8">
          {[
            { label: 'Total',     value: campaign.totalCount,     color: 'text-foreground' },
            { label: 'Sent',      value: campaign.sentCount,      color: 'text-blue-600' },
            { label: 'Delivered', value: campaign.deliveredCount, color: 'text-indigo-600' },
            { label: 'Read',      value: campaign.readCount,      color: 'text-green-600' },
            { label: 'Failed',    value: campaign.failedCount,    color: 'text-red-500' },
            { label: 'Cancelled', value: campaign.cancelledCount, color: 'text-orange-500' },
            { label: 'Expired',   value: campaign.expiredCount,   color: 'text-orange-600' },
            { label: 'Replies',   value: campaign.replyCount,     color: 'text-purple-600' },
          ].map(({ label, value, color }) => (
            <div key={label} className="min-w-0 rounded-lg border bg-card p-3 text-center sm:p-4">
              <p className={`text-xl sm:text-2xl font-bold ${color}`}>{value}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>

        {/* Progress bar */}
        {campaign.totalCount > 0 && (
          <div className="space-y-1">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${(campaign.sentCount / campaign.totalCount) * 100}%` }} />
            </div>
            <p className="text-xs text-muted-foreground text-right">
              {Math.round((campaign.sentCount / campaign.totalCount) * 100)}% sent
            </p>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setManualCtx({ body: campaign.template })}
            disabled={campaign.status === 'CANCELLED'}
            className="border text-sm px-4 py-2 rounded-md hover:bg-accent disabled:opacity-50"
          >
            Manual send
          </button>
          {campaign.status === 'DRAFT' && (
            <button
              type="button"
              onClick={() => previewMutation.mutate()}
              disabled={previewMutation.isPending}
              className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
            >
              {previewMutation.isPending ? 'Loading preview…' : 'Start Campaign'}
            </button>
          )}
          {campaign.status === 'RUNNING' && (
            <button type="button" onClick={() => actionMutation.mutate('pause')} className="bg-yellow-500 text-white text-sm px-4 py-2 rounded-md">Pause</button>
          )}
          {campaign.status === 'PAUSED' && (
            <button type="button" onClick={() => actionMutation.mutate('resume')} className="bg-green-600 text-white text-sm px-4 py-2 rounded-md">Resume</button>
          )}
          {['RUNNING', 'PAUSED', 'DRAFT'].includes(campaign.status) && (
            <button type="button" onClick={() => actionMutation.mutate('cancel')} className="bg-destructive text-destructive-foreground text-sm px-4 py-2 rounded-md">Cancel</button>
          )}
          {['RUNNING', 'PAUSED'].includes(campaign.status) && (
            <button
              type="button"
              onClick={() => setCompleteModal(true)}
              disabled={completeMutation.isPending}
              className="bg-blue-600 text-white text-sm px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {completeMutation.isPending ? 'Completing…' : 'Mark Complete'}
            </button>
          )}
          {campaign.failedCount > 0 && campaign.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => retryFailedMutation.mutate(undefined)}
              disabled={retryFailedMutation.isPending}
              className="border text-sm px-4 py-2 rounded-md hover:bg-accent disabled:opacity-50"
            >
              {retryFailedMutation.isPending ? 'Retrying…' : `Retry Failed (${campaign.failedCount})`}
            </button>
          )}
          {campaign.expiredCount > 0 && !['CANCELLED', 'DRAFT'].includes(campaign.status) && (
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: `Unexpire ${campaign.expiredCount} expired message(s)?`,
                  description: 'They will be moved back to SENT for reply polling.',
                  confirmLabel: 'Unexpire',
                })
                if (ok) unexpireMutation.mutate(undefined)
              }}
              disabled={unexpireMutation.isPending}
              className="border text-sm px-4 py-2 rounded-md hover:bg-accent disabled:opacity-50"
            >
              {unexpireMutation.isPending ? 'Unexpiring…' : `Unexpire (${campaign.expiredCount})`}
            </button>
          )}
        </div>

        {/* Per-area progress */}
        {campaign.areas.length > 0 && (
          <div className="rounded-lg border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-sm">Per-area progress</h3>
              {['RUNNING', 'PAUSED'].includes(campaign.status) && (
                <button
                   type="button"
                   onClick={() => promptTopup(undefined)}
                   disabled={topupMutation.isPending}
                   className="text-xs border px-2.5 py-1 rounded-md hover:bg-accent disabled:opacity-50"
                 >
                   Top-up all areas
                 </button>
              )}
            </div>
            <TableScroll>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  {['Area', 'Department', 'Sent', 'Replies', 'Target', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-2 text-left font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {campaign.areas.map((ca) => {
                  const target        = campaign.targetRepliesPerArea ?? config?.defaultTargetRepliesPerArea ?? 20
                  const mode          = campaign.targetReplyMode ?? 'ALL'
                  const modeLabel     = mode === 'YES' ? 'Only YES' : mode === 'YES_NO' ? 'YES or NO' : 'Any reply'
                  const qualifies    = ca.qualifyingReplyCount ?? ca.replyCount
                  const reached       = ca.targetReached
                  const allSent       = ca.sendLimit !== null && ca.sentCount >= ca.sendLimit
                  const shortfall     = target - qualifies
                  const needsTopup    = allSent && !reached && shortfall > 0

                  return (
                    <tr key={ca.areaId} className={needsTopup ? 'bg-yellow-50/50' : ''}>
                      <td className="px-4 py-2.5">{ca.area.name}</td>
                      <td className="px-4 py-2.5 text-muted-foreground text-xs">{ca.area.department.name}</td>
                      <td className="px-4 py-2.5 text-center">{ca.sentCount} / {ca.sendLimit ?? '?'}</td>
                      <td className="px-4 py-2.5 text-center font-semibold">
                        {ca.replyCount}
                        {mode !== 'ALL' && (
                          <span className="ml-1 text-xs font-normal text-muted-foreground">({qualifies})</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="text-muted-foreground">{target}</span>
                          {mode !== 'ALL' && (
                            <span className="text-[10px] uppercase tracking-wide text-muted-foreground border rounded-full px-1.5 py-0.5" title={`Count ${modeLabel} replies`}>
                              {modeLabel}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {reached ? (
                          <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Target reached</span>
                        ) : needsTopup ? (
                          <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-medium">Short by {shortfall}</span>
                        ) : (
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Running</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {needsTopup && ['RUNNING', 'PAUSED'].includes(campaign.status) && (
                          <button
                            type="button"
                            onClick={() => promptTopup(ca.areaId)}
                            disabled={topupMutation.isPending}
                            className="text-xs border px-2 py-0.5 rounded hover:bg-accent disabled:opacity-50"
                          >
                            Top-up
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </TableScroll>
          </div>
        )}

        {/* Message table */}
        <div className="rounded-lg border overflow-hidden">
          <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm">Messages</h3>
            <span className="text-xs text-muted-foreground">{total} total</span>
          </div>
          <TableScroll>
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                {['Store', 'Phone', 'Agent', 'Status', 'Sent At', 'Reply'].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left font-medium whitespace-nowrap">{h}</th>
                ))}
                <th className="px-4 py-2.5 text-left font-medium w-32">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {messages.map((m) => (
                <tr key={m.id} className={`hover:bg-accent/50 ${m.status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                  <td className="px-4 py-2.5">{m.contact.storeName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{m.phone}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{m.agent?.name ?? '—'}</td>
                   <td className="px-4 py-2.5">
                    {m.status === 'FAILED' ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setFailModal(m.failReason)}
                          disabled={!m.failReason}
                          className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-600 hover:bg-red-200 disabled:opacity-50 cursor-help"
                          title={m.failReason ? 'Click to view fail reason' : 'No fail reason available'}
                        >
                          FAILED
                        </button>
                        <button
                          type="button"
                          onClick={() => retryFailedMutation.mutate([m.id])}
                          disabled={retryFailedMutation.isPending || deleteMessageMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-gray-300 hover:bg-accent disabled:opacity-50"
                          title="Retry this message"
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => setManualCtx({ phone: m.phone, body: m.body ?? campaign.template, messageId: m.id })}
                          disabled={deleteMessageMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                          title="Manual send for this contact"
                        >
                          Manual send
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Cancel this message?',
                              description: 'This message will be cancelled and not sent.',
                              confirmLabel: 'Cancel message',
                              destructive: true,
                            })
                            if (ok) deleteMessageMutation.mutate(m.id)
                          }}
                          disabled={deleteMessageMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-gray-300 text-gray-500 hover:bg-accent disabled:opacity-50"
                          title="Cancel this message"
                        >
                          &#x2715;
                        </button>
                      </div>
                    ) : m.status === 'EXPIRED' ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-600">EXPIRED</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Unexpire this message?',
                              description: 'It will be moved back to SENT for reply polling.',
                              confirmLabel: 'Unexpire',
                            })
                            if (ok) unexpireMutation.mutate([m.id])
                          }}
                          disabled={unexpireMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-gray-300 hover:bg-accent disabled:opacity-50"
                          title="Unexpire — move back to SENT for reply polling"
                        >
                          Unexpire
                        </button>
                        <button
                          type="button"
                          onClick={() => setManualCtx({ phone: m.phone, body: m.body ?? campaign.template, messageId: m.id })}
                          disabled={unexpireMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                          title="Manual send for this contact"
                        >
                          Manual send
                        </button>
                      </div>
                    ) : m.status === 'QUEUED' ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-100 text-purple-700">QUEUED</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Cancel this message?',
                              description: 'This message will be cancelled and not sent.',
                              confirmLabel: 'Cancel message',
                              destructive: true,
                            })
                            if (ok) deleteMessageMutation.mutate(m.id)
                          }}
                          disabled={deleteMessageMutation.isPending}
                          className="text-xs px-1.5 py-0.5 rounded border border-gray-300 text-gray-500 hover:bg-accent disabled:opacity-50"
                          title="Cancel this message"
                        >
                          &#x2715;
                        </button>
                      </div>
                    ) : (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${MSG_STATUS_COLORS[m.status] ?? 'bg-gray-100 text-gray-600'}`}>
                        {m.status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground text-xs">
                    {m.sentAt ? new Date(m.sentAt).toLocaleTimeString() : '—'}
                  </td>
                   <td className="px-4 py-2.5 text-xs max-w-xs">
                    {m.reply ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex-1 truncate">
                          <span title={m.reply.body}>
                            <span className={`text-muted-foreground mr-1 ${m.reply.claudeCategory === 'invalid' ? 'bg-red-100 text-red-700 px-1.5 py-0.5 rounded' : ''}`}>
                              [{m.reply.claudeCategory ?? 'pending'}]
                            </span>{' '}
                            {m.reply.body.slice(0, 40)}{m.reply.body.length > 40 ? '…' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {/* Conversation badge / view */}
                          {(m.reply.conversation?.length ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => setViewReplyMsgId(m.id)}
                              title="View conversation"
                              className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium hover:bg-blue-200"
                            >
                              → {m.reply.conversation?.length ?? 0}
                            </button>
                          )}
                          {/* Screenshot button */}
                          {m.reply.screenshotPath ? (
                            <button
                              type="button"
                              onClick={() => setScreenshot(m.reply?.screenshotPath ?? null)}
                              aria-label="View screenshot"
                              className="text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                              </svg>
                            </button>
                          ) : (
                            <span aria-hidden="true" className="text-muted-foreground/20">
                              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                              </svg>
                            </span>
                          )}
                          {/* Mark Invalid button */}
                          {m.reply.claudeCategory !== 'invalid' && (
                            <button
                              type="button"
                              onClick={() => m.reply && setInvalidReplyId(m.reply.id)}
                              aria-label="Mark as invalid"
                              className="text-muted-foreground hover:text-red-600 transition-colors"
                              title="Mark this reply as invalid"
                            >
                              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : '—'}
                   </td>
                  <td className="px-4 py-2.5 align-top">
                    <MetadataCell metadata={m.metadata} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableScroll>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t text-sm">
              <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="px-3 py-1 rounded border disabled:opacity-40">Previous</button>
              <span className="text-muted-foreground">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="px-3 py-1 rounded border disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
