import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { SelectField } from '@/components/ui/select'

interface UnrepliedPhone {
  phone: string
  campaignId: string
  campaignName: string
  areaName: string
  messageBody: string
  sentAt: string | null
}

const CATEGORIES = ['confirmed', 'denied', 'question', 'unclear', 'invalid', 'other'] as const
const JAWABAN_OPTIONS = [
  { value: 1, label: 'Ya' },
  { value: 0, label: 'Tidak' },
] as const

export default function NewReply() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)

  const [phone, setPhone] = useState('')
  const [body, setBody] = useState('')
  const [jawaban, setJawaban] = useState<number>(1)
  const [category, setCategory] = useState<string>('')
  const [photoBase64, setPhotoBase64] = useState('')
  const [photoName, setPhotoName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [lookupResult, setLookupResult] = useState<UnrepliedPhone | null>(null)
  const [lookupPending, setLookupPending] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const lookupPhone = useCallback(async (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) { setLookupResult(null); setLookupError(null); return }
    setLookupPending(true)
    setLookupError(null)
    try {
      const res = await apiFetch<UnrepliedPhone[]>(`/api/replies/unreplied-phones?phone=${encodeURIComponent(trimmed)}`)
      if (res.length > 0) {
        setLookupResult(res[0])
      } else {
        setLookupResult(null)
        setLookupError('No unreplied message found for this phone')
      }
    } catch (e) {
      setLookupResult(null)
      setLookupError(String(e))
    } finally {
      setLookupPending(false)
    }
  }, [])

  const selectedPhone = lookupResult

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<{ created: string[]; count: number }>('/api/replies', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['replies'] })
      setError(null)
      if (data.count > 0) {
        setSuccess(`Reply recorded for ${selectedPhone?.campaignName ?? phone} (${data.count} message(s))`)
        setPhone('')
        setBody('')
        setCategory('')
        setPhotoBase64('')
        setPhotoName('')
        setLookupResult(null)
        setLookupError(null)
        setJawaban(1)
        if (fileRef.current) fileRef.current.value = ''
      } else {
        setError('No replies created — message may already have a reply')
      }
    },
    onError: (e) => setError(String(e)),
  })

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoName(file.name)
    const reader = new FileReader()
    reader.onload = () => setPhotoBase64(reader.result as string)
    reader.readAsDataURL(file)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!phone || !body || !category || !photoBase64) {
      setError('All fields are required')
      return
    }
    setError(null)
    createMutation.mutate({
      phone,
      body,
      source: 'manual',
      jawaban,
      category,
      photo: photoBase64,
    })
  }

  return (
    <div className="max-w-lg mx-auto py-8 px-4">
      <h2 className="text-lg font-semibold mb-6">New Reply</h2>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Success */}
        {success && (
          <div className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-700 flex items-center justify-between gap-2">
            <span className="min-w-0 break-words">{success}</span>
            <button type="button" onClick={() => setSuccess(null)} className="text-green-500 hover:text-green-700 text-lg leading-none shrink-0">&times;</button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/30 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {/* Phone input */}
        <div className="space-y-1.5">
          <Label htmlFor="reply-phone">
            Phone <span className="text-destructive">*</span>
          </Label>
          <div className="flex gap-2">
            <Input
              type="text"
              id="reply-phone"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setLookupResult(null); setLookupError(null); setSuccess(null) }}
              onBlur={() => lookupPhone(phone)}
              placeholder="+6289673681925"
              className="flex-1 min-w-0 font-mono"
              required
            />
            <button
              type="button"
              onClick={() => lookupPhone(phone)}
              disabled={lookupPending}
              className="shrink-0 whitespace-nowrap text-sm px-3 py-2 rounded-md border hover:bg-accent disabled:opacity-50"
            >
              {lookupPending ? '…' : 'Lookup'}
            </button>
          </div>
          {lookupError && (
            <p className="text-xs text-destructive">{lookupError}</p>
          )}
          {selectedPhone && !lookupPending && (
            <p className="text-xs text-muted-foreground break-words">
              Campaign: {selectedPhone.campaignName} · Area:{' '}
              {selectedPhone.areaName} · Sent:{' '}
              {selectedPhone.sentAt
                ? new Date(selectedPhone.sentAt).toLocaleString()
                : '-'}
            </p>
          )}
        </div>

        {/* Campaign (readonly) */}
        <div className="space-y-1.5">
          <Label htmlFor="reply-campaign" className="text-muted-foreground">Campaign</Label>
          <Input
            type="text"
            id="reply-campaign"
            value={selectedPhone?.campaignName ?? ''}
            readOnly
            className="bg-muted/50 text-muted-foreground"
          />
        </div>

        {/* Reply text */}
        <div className="space-y-1.5">
          <Label htmlFor="reply-body">
            Reply Text <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="reply-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            className="resize-y"
            placeholder="Type the reply message from WhatsApp…"
            required
          />
        </div>

        {/* Jawaban + Category row */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="reply-jawaban">
              Jawaban <span className="text-destructive">*</span>
            </Label>
            <SelectField
              id="reply-jawaban"
              value={String(jawaban)}
              onValueChange={(v) => setJawaban(Number(v))}
              options={JAWABAN_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }))}
            />
          </div>
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="reply-category">
              Category <span className="text-destructive">*</span>
            </Label>
            <SelectField
              id="reply-category"
              value={category}
              onValueChange={setCategory}
              options={[
                { value: '', label: 'Select…', disabled: true },
                ...CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        {/* Photo upload */}
        <div className="space-y-1.5">
          <Label htmlFor="reply-photo">
            Proof Photo <span className="text-destructive">*</span>
          </Label>
          <p className="text-xs text-muted-foreground">
            Screenshot WhatsApp dari HP yang menunjukkan balasan
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <Input
              ref={fileRef}
              id="reply-photo"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="w-full min-w-0 max-w-full cursor-pointer text-xs file:mr-2 file:py-1.5 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-primary file:text-primary-foreground sm:text-sm sm:file:mr-3 sm:file:px-3 sm:file:text-sm"
            />
            {photoName && (
              <span className="max-w-full truncate text-sm text-muted-foreground sm:max-w-[200px]">
                {photoName}
              </span>
            )}
          </div>
          {photoBase64 && (
            <img
              src={photoBase64}
              alt="Preview"
              className="mt-2 rounded-md border max-h-40 max-w-full object-contain"
            />
          )}
        </div>

        {/* Submit */}
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="bg-primary text-primary-foreground text-sm px-5 py-2 rounded-md disabled:opacity-50 whitespace-nowrap"
          >
            {createMutation.isPending ? 'Submitting…' : 'Submit Reply'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/responses')}
            className="text-sm px-5 py-2 rounded-md border whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
