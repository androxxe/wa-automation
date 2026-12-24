import { useState, useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import { CONTACT_TYPE_OPTIONS } from '@/lib/typeBadges'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'

interface AreaInfo {
  areaId:       string
  name:         string
  contactType:  string
  departmentId: string
  department:   string
  unchecked:    number
  validated:    number
  registered:   number
  invalid:      number
  total:        number
}

interface CountData {
  unchecked: number
  areaCount: number
  areas:     AreaInfo[]
}

interface ValidasiModalProps {
  open:      boolean
  onClose:   () => void
  /** Called with normal areaIds, recheckAreaIds (fully validated areas), and limitPerArea */
  onConfirm: (areaIds: string[], recheckAreaIds: string[], limitPerArea: number | null) => void
}

export default function ValidasiModal({ open, onClose, onConfirm }: ValidasiModalProps) {
  const [inputValue, setInputValue]     = useState('60')
  const [noLimit, setNoLimit]           = useState(false)
  const [selectedIds, setSelectedIds]   = useState<Set<string>>(new Set())
  const [search, setSearch]             = useState('')

  const { data, isLoading } = useQuery<CountData>({
    queryKey: ['validate-wa-count'],
    queryFn:  () => apiFetch<CountData>('/api/contacts/validate-wa/count'),
    enabled:  open,
    staleTime: 0,
  })

  const areas     = data?.areas ?? []

  // Group areas by contactType — ordered by CONTACT_TYPE_OPTIONS, unknown types appended
  const typeGroups = useMemo(() => {
    const byType = new Map<string, AreaInfo[]>()
    for (const a of areas) {
      const list = byType.get(a.contactType)
      if (list) list.push(a)
      else byType.set(a.contactType, [a])
    }
    const known = CONTACT_TYPE_OPTIONS.filter((t) => byType.has(t))
    const extra = [...byType.keys()]
      .filter((t) => !(CONTACT_TYPE_OPTIONS as readonly string[]).includes(t))
      .sort()
    return [...known, ...extra].map((type) => ({ type, areas: byType.get(type) ?? [] }))
  }, [areas])

  // Filter by search — matches area name or department name
  const filteredGroups = useMemo(() => {
    const q = search.toLowerCase()
    const matches = (a: AreaInfo) =>
      !search ||
      a.name.toLowerCase().includes(q) ||
      a.department.toLowerCase().includes(q)
    return typeGroups.map((g) => ({ ...g, filtered: g.areas.filter(matches) }))
  }, [typeGroups, search])

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setInputValue('60')
      setNoLimit(false)
      setSelectedIds(new Set())
      setSearch('')
    }
  }, [open])

  if (!open) return null

  const parsed     = parseInt(inputValue, 10)
  const limitValid = noLimit || (!Number.isNaN(parsed) && parsed > 0)
  const hasSelection = selectedIds.size > 0
  const isValid    = limitValid && hasSelection

  // Compute total contacts that will be queued
  // For areas with unchecked > 0: queue min(unchecked, limitPerArea)
  // For areas with unchecked === 0 (recheck): queue min(total, limitPerArea)
  const totalToQueue = areas
    .filter((a) => selectedIds.has(a.areaId))
    .reduce((sum, a) => {
      const count = a.unchecked > 0 ? a.unchecked : a.total
      return sum + (noLimit ? count : Math.min(count, parsed || 0))
    }, 0)

  function toggleArea(areaId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(areaId)) next.delete(areaId)
      else next.add(areaId)
      return next
    })
  }

  function toggleGroup(groupAreas: AreaInfo[]) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      const allSelected = groupAreas.every((a) => prev.has(a.areaId))
      for (const a of groupAreas) {
        if (allSelected) next.delete(a.areaId)
        else next.add(a.areaId)
      }
      return next
    })
  }

  function handleConfirm() {
    if (!isValid) return
    // Split selected areas into normal (unchecked > 0) and recheck (unchecked === 0)
    const normalIds:  string[] = []
    const recheckIds: string[] = []
    for (const id of selectedIds) {
      const area = areas.find((a) => a.areaId === id)
      if (!area) continue
      if (area.unchecked > 0) normalIds.push(id)
      else recheckIds.push(id)
    }
    onConfirm(normalIds, recheckIds, noLimit ? null : parsed)
  }

  function renderGroup(label: string, groupAreas: AreaInfo[], filtered: AreaInfo[]) {
    if (groupAreas.length === 0) return null
    const allSelected   = groupAreas.length > 0 && groupAreas.every((a) => selectedIds.has(a.areaId))

    return (
      <div key={label} className="space-y-1">
        {/* Group header */}
        <div className="flex items-center justify-between border-b pb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</span>
          <button
            type="button"
            onClick={() => toggleGroup(groupAreas)}
            className="text-xs text-primary hover:underline"
          >
            {allSelected ? 'Hapus Semua' : 'Pilih Semua'}
          </button>
        </div>

        {/* Area checkboxes */}
        {filtered.map((area) => {
          const hasValidated = area.validated > 0
          return (
            <div
              key={area.areaId}
              className={`flex items-start gap-2 py-1 select-none ${hasValidated ? 'opacity-60' : ''}`}
            >
              <Checkbox
                id={`validasi-area-${area.areaId}`}
                checked={selectedIds.has(area.areaId)}
                onCheckedChange={() => toggleArea(area.areaId)}
                className="mt-0.5 shrink-0"
              />
              <Label htmlFor={`validasi-area-${area.areaId}`} className="flex-1 min-w-0 font-normal cursor-pointer">
                <span className="text-sm block truncate">{area.name}</span>
                <span className="text-xs text-muted-foreground block truncate">{area.department}</span>
              </Label>
              {hasValidated ? (
                <span className="flex max-w-[55%] shrink-0 flex-col items-end text-right text-xs tabular-nums leading-tight">
                  <span className="flex flex-wrap items-center justify-end gap-x-1 text-green-600 sm:whitespace-nowrap">
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" role="img">
                      <title>Validated</title>
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                    {area.validated.toLocaleString('id-ID')} dicek
                    {area.unchecked > 0 && (
                      <span className="text-muted-foreground">&middot; {area.unchecked.toLocaleString('id-ID')} belum</span>
                    )}
                  </span>
                  <span className="text-muted-foreground sm:whitespace-nowrap">
                    {area.registered.toLocaleString('id-ID')} terdaftar / {area.invalid.toLocaleString('id-ID')} tidak valid
                  </span>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {area.unchecked.toLocaleString('id-ID')}
                </span>
              )}
            </div>
          )
        })}

        {/* No results for search */}
        {filtered.length === 0 && search && (
          <p className="text-xs text-muted-foreground italic pl-5">Tidak ditemukan</p>
        )}
      </div>
    )
  }

  // Count how many selected areas are recheck vs normal
  const selectedRecheckCount = areas.filter((a) => selectedIds.has(a.areaId) && a.unchecked === 0).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col space-y-4 rounded-lg border bg-background p-4 shadow-lg sm:max-h-[85vh] sm:p-6">
        <h3 className="font-semibold text-base">Validasi WA</h3>

        {/* Limit per area input */}
        <div className="space-y-2">
          <Label htmlFor="validasi-limit" className="block text-muted-foreground">
            Limit per area
          </Label>
          <Input
            id="validasi-limit"
            type="number"
            min={1}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={isLoading || noLimit}
            onKeyDown={(e) => { if (e.key === 'Enter') handleConfirm() }}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id="validasi-no-limit"
              checked={noLimit}
              onCheckedChange={(v) => setNoLimit(v === true)}
              disabled={isLoading}
            />
            <Label htmlFor="validasi-no-limit" className="font-normal cursor-pointer">
              Tanpa limit per area
            </Label>
          </div>
        </div>

        {/* Area selection */}
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Memuat data area...</p>
        ) : areas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tidak ada area dengan kontak.</p>
        ) : (
          <>
            {/* Search */}
            <Input
              type="text"
              placeholder="Cari area / department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {/* Scrollable area list */}
            <div className="max-h-[35dvh] min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 sm:max-h-[40vh]">
              {filteredGroups.map((g) => renderGroup(g.type, g.areas, g.filtered))}
            </div>

            {/* Summary */}
            <div className="text-xs text-muted-foreground border-t pt-2 space-y-0.5">
              {hasSelection ? (
                <>
                  <span>
                    Total: <strong>{totalToQueue.toLocaleString('id-ID')}</strong> nomor dari{' '}
                    <strong>{selectedIds.size}</strong> area
                  </span>
                  {selectedRecheckCount > 0 && (
                    <p className="text-green-600">
                      {selectedRecheckCount} area akan dicek ulang
                    </p>
                  )}
                </>
              ) : (
                <span>Pilih minimal satu area untuk memulai validasi</span>
              )}
            </div>
          </>
        )}

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isValid || isLoading}
            className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors disabled:opacity-50"
          >
            Mulai Validasi
          </button>
        </div>
      </div>
    </div>
  )
}
