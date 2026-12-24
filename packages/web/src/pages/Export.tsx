import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { AppConfigData } from '@aice/shared'
import { apiFetch } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SelectField } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/lib/toast'

interface Campaign {
  id: string
  name: string
  bulan: string
  campaignType: string
}

interface OutputFileInfo {
  path:       string
  name:       string
  size:       number
  modifiedAt: string
}

const CATEGORIES = ['confirmed', 'denied', 'question', 'unclear', 'invalid', 'other', '']
const CATEGORY_LABELS: Record<string, string> = {
  confirmed: 'Confirmed',
  denied: 'Denied',
  question: 'Question',
  unclear: 'Unclear',
  invalid: 'Invalid',
  other: 'Other',
  '': 'No Reply',
}
const JAWABANS = ['1', '0', 'null']
const JAWABAN_LABELS: Record<string, string> = {
  '1': 'Ya (1)',
  '0': 'Tidak (0)',
  'null': 'Tidak Jelas',
}

const CAMPAIGN_EXPORT_COLUMNS = [
  { key: 'no', label: 'No' },
  { key: 'storeName', label: 'Nama Toko' },
  { key: 'phone', label: 'Nomor HP' },
  { key: 'dept', label: 'Department' },
  { key: 'area', label: 'Area' },
  { key: 'agentPhone', label: 'Agent Phone' },
  { key: 'jawaban', label: 'Jawaban' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'status', label: 'Status' },
  { key: 'dikirimPada', label: 'Dikirim Pada' },
  { key: 'dibalasPada', label: 'Dibalas Pada' },
  { key: 'rawResponse', label: 'Raw Response' },
  { key: 'screenshot', label: 'Screenshot' },
]

const DEPT_EXPORT_COLUMNS = [
  { key: 'no', label: 'No' },
  { key: 'market', label: 'Market' },
  { key: 'storeName', label: 'Nama Toko' },
  { key: 'phone', label: 'No HP' },
  { key: 'owner', label: 'Pemilik Toko' },
  { key: 'agentPhone', label: 'Agent Phone' },
  { key: 'jawaban', label: 'Jawaban' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'status', label: 'Status' },
  { key: 'dikirimPada', label: 'Dikirim Pada' },
  { key: 'dibalasPada', label: 'Dibalas Pada' },
  { key: 'rawResponse', label: 'Raw Response' },
  { key: 'screenshot', label: 'Screenshot' },
]

const ALL_EXPORT_COLUMN_KEYS = [...new Set([...CAMPAIGN_EXPORT_COLUMNS, ...DEPT_EXPORT_COLUMNS].map((c) => c.key))]
const EXPORT_COLUMNS_KEY = 'export-columns-v1'

function loadSelectedColumns(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPORT_COLUMNS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as string[]
      const valid = parsed.filter((k) => ALL_EXPORT_COLUMN_KEYS.includes(k))
      if (valid.length > 0) return new Set(valid)
    }
  } catch {
    // Corrupt prefs — fall through to defaults.
  }
  return new Set(ALL_EXPORT_COLUMN_KEYS)
}

export default function Export() {
  const { toast } = useToast()
  const { data: config } = useQuery<AppConfigData>({
    queryKey: ['config'],
    queryFn:  () => apiFetch<AppConfigData>('/api/config'),
  })
  const modelName = config?.llmModelName ?? 'AI'

  const [selectedMonth, setSelectedMonth] = useState<string>('')
  const [selectedType, setSelectedType] = useState<string>('')
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<Set<string>>(new Set())
  const [campaignSearch, setCampaignSearch] = useState<string>('')
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    new Set(CATEGORIES)
  )
  const [selectedJawabans, setSelectedJawabans] = useState<Set<string>>(
    new Set(JAWABANS)
  )
  const [exportType, setExportType] = useState<'campaign' | 'department'>('campaign')
  const [fileFormat, setFileFormat] = useState<'xlsx' | 'zip'>('xlsx')
  const [downloading, setDownloading] = useState(false)
  const [selectedColumns, setSelectedColumns] = useState<Set<string>>(loadSelectedColumns)

  useEffect(() => {
    try {
      localStorage.setItem(EXPORT_COLUMNS_KEY, JSON.stringify([...selectedColumns]))
    } catch {
      // Storage unavailable — selection just won't persist.
    }
  }, [selectedColumns])

  const visibleColumns = exportType === 'campaign' ? CAMPAIGN_EXPORT_COLUMNS : DEPT_EXPORT_COLUMNS
  const visibleSelectedCount = visibleColumns.filter((c) => selectedColumns.has(c.key)).length

  const { data: campaigns = [] } = useQuery<Campaign[]>({
    queryKey: ['campaigns'],
    queryFn: () => apiFetch<Campaign[]>('/api/campaigns'),
  })

  const { data: outputFiles = [], refetch: refetchOutputFiles } = useQuery<OutputFileInfo[]>({
    queryKey: ['output-files'],
    queryFn:  () => apiFetch<OutputFileInfo[]>('/api/export/output-files'),
  })
  const [regeneratingReports, setRegeneratingReports] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)

  async function handleRegenerateReports() {
    setRegeneratingReports(true)
    setReportError(null)
    try {
      await apiFetch('/api/export/report', { method: 'POST', body: JSON.stringify({}) })
      await refetchOutputFiles()
    } catch (err) {
      setReportError(err instanceof Error ? err.message : String(err))
    } finally {
      setRegeneratingReports(false)
    }
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }

  // Get unique months and types from campaigns
  const months = Array.from(new Set(campaigns.map((c) => c.bulan))).sort()
  const types = Array.from(new Set(campaigns.map((c) => c.campaignType))).sort()

  // Filter campaigns based on selections
  const filteredCampaigns = campaigns.filter((c) => {
    if (selectedMonth && c.bulan !== selectedMonth) return false
    if (selectedType && c.campaignType !== selectedType) return false
    return true
  })

  // Default to all filtered campaigns selected whenever bulan/type/campaign list changes
  const filteredIdKey = filteredCampaigns.map((c) => c.id).sort().join(',')
  useEffect(() => {
    setSelectedCampaignIds(new Set(filteredIdKey ? filteredIdKey.split(',') : []))
  }, [filteredIdKey])

  // Explicitly chosen campaigns to export (subset of filtered)
  const exportCampaigns = filteredCampaigns.filter((c) => selectedCampaignIds.has(c.id))
  const isCampaignSubset = exportCampaigns.length < filteredCampaigns.length

  // Search within bulan/type-filtered campaigns (name, bulan, type)
  const campaignQuery = campaignSearch.trim().toLowerCase()
  const visibleCampaigns = campaignQuery
    ? filteredCampaigns.filter((c) =>
        c.name.toLowerCase().includes(campaignQuery)
        || c.bulan.toLowerCase().includes(campaignQuery)
        || c.campaignType.toLowerCase().includes(campaignQuery)
      )
    : filteredCampaigns

  const toggleCategory = (category: string) => {
    const newSet = new Set(selectedCategories)
    if (newSet.has(category)) {
      newSet.delete(category)
    } else {
      newSet.add(category)
    }
    setSelectedCategories(newSet)
  }

  const toggleJawaban = (jawaban: string) => {
    const newSet = new Set(selectedJawabans)
    if (newSet.has(jawaban)) {
      newSet.delete(jawaban)
    } else {
      newSet.add(jawaban)
    }
    setSelectedJawabans(newSet)
  }

  const toggleColumn = (key: string) => {
    const newSet = new Set(selectedColumns)
    if (newSet.has(key)) {
      newSet.delete(key)
    } else {
      newSet.add(key)
    }
    setSelectedColumns(newSet)
  }

  const toggleCampaign = (id: string) => {
    const newSet = new Set(selectedCampaignIds)
    if (newSet.has(id)) {
      newSet.delete(id)
    } else {
      newSet.add(id)
    }
    setSelectedCampaignIds(newSet)
  }

  const selectAllCampaigns = () => {
    setSelectedCampaignIds((prev) => new Set([...prev, ...visibleCampaigns.map((c) => c.id)]))
  }

  const clearCampaigns = () => {
    const visibleIds = new Set(visibleCampaigns.map((c) => c.id))
    setSelectedCampaignIds((prev) => new Set([...prev].filter((id) => !visibleIds.has(id))))
  }

  const selectVisibleColumns = () => {
    setSelectedColumns((prev) => new Set([...prev, ...visibleColumns.map((c) => c.key)]))
  }

  const clearVisibleColumns = () => {
    const visible = new Set(visibleColumns.map((c) => c.key))
    setSelectedColumns((prev) => new Set([...prev].filter((k) => !visible.has(k))))
  }

  const handleDownloadFiltered = async () => {
    setDownloading(true)
    try {
      const params = new URLSearchParams()
      if (selectedMonth) params.append('bulan', selectedMonth)
      if (selectedType) params.append('campaignType', selectedType)

      // Explicit campaign selection (omit when all filtered are selected)
      if (isCampaignSubset && exportCampaigns.length > 0) {
        exportCampaigns.forEach((c) => {
          params.append('campaignIds', c.id)
        })
      }

      // Add category filters
      if (selectedCategories.size > 0 && selectedCategories.size < CATEGORIES.length) {
        selectedCategories.forEach((cat) => {
          params.append('categories', cat)
        })
      }

      // Add jawaban filters
      if (selectedJawabans.size > 0 && selectedJawabans.size < JAWABANS.length) {
        selectedJawabans.forEach((jawaban) => {
          params.append('jawabans', jawaban)
        })
      }

      // File format (zip = xlsx + screenshots folder)
      if (fileFormat === 'zip') params.append('format', 'zip')

      // Column selection (omit when everything is selected)
      if (selectedColumns.size < ALL_EXPORT_COLUMN_KEYS.length) {
        params.append('columns', [...selectedColumns].join(','))
      }

      const endpoint =
        exportType === 'campaign'
          ? `/api/export/report-xlsx-filtered?${params}`
          : `/api/export/report-xlsx-dept?${params}`

      const res = await fetch(endpoint)
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }))
        toast({ title: 'Download failed', description: (err as { error: string }).error, variant: 'destructive' })
        return
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const filename = buildFilename(selectedMonth, selectedType, exportType, fileFormat, exportCampaigns)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      toast({ title: 'Download failed', description: String(err), variant: 'destructive' })
    } finally {
      setDownloading(false)
    }
  }

  const buildFilename = (
    month?: string,
    type?: string,
    exportTypeParam?: string,
    format: 'xlsx' | 'zip' = 'xlsx',
    selected?: Campaign[]
  ): string => {
    const date = new Date().toISOString().slice(0, 10)
    const ext = format === 'zip' ? 'zip' : 'xlsx'
    const prefix = exportTypeParam === 'department' ? 'laporan_departemen_' : 'laporan_'

    if (selected && selected.length === 1) {
      const slug = selected[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'campaign'
      return `${prefix}${slug}_${date}.${ext}`
    }
    if (selected && selected.length > 1 && filteredCampaigns.length > selected.length) {
      const base = month && type ? `${month}_${type}` : (month ?? type ?? 'campaign')
      return `${prefix}${base}_${selected.length}campaigns_${date}.${ext}`
    }

    if (!month && !type) return `${prefix}semua_campaign_${date}.${ext}`
    if (month && !type) return `${prefix}${month}_${date}.${ext}`
    if (!month && type) return `${prefix}${type}_${date}.${ext}`
    return `${prefix}${month}_${type}_${date}.${ext}`
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Export Reports</h2>
        <p className="text-muted-foreground">Download campaign reports with advanced filtering</p>
      </div>

      {/* Export Type Selection */}
      <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
        <div>
          <p className="text-sm font-medium">Export Format</p>
        </div>
        <RadioGroup value={exportType} onValueChange={(v) => setExportType(v as 'campaign' | 'department')} className="space-y-2">
          <div className="flex items-start gap-3">
            <RadioGroupItem value="campaign" id="export-type-campaign" className="mt-0.5 shrink-0" />
            <Label htmlFor="export-type-campaign" className="font-normal cursor-pointer min-w-0 break-words">
              Campaign-Based (one sheet per campaign)
            </Label>
          </div>
          <div className="flex items-start gap-3">
            <RadioGroupItem value="department" id="export-type-department" className="mt-0.5 shrink-0" />
            <Label htmlFor="export-type-department" className="font-normal cursor-pointer min-w-0 break-words">
              Department-Based (one sheet per department)
            </Label>
          </div>
        </RadioGroup>
      </div>

      {/* File Format Selection */}
      <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
        <div>
          <p className="text-sm font-medium">File Format</p>
        </div>
        <RadioGroup value={fileFormat} onValueChange={(v) => setFileFormat(v as 'xlsx' | 'zip')} className="space-y-2">
          <div className="flex items-start gap-3">
            <RadioGroupItem value="xlsx" id="format-xlsx" className="mt-0.5 shrink-0" />
            <Label htmlFor="format-xlsx" className="font-normal cursor-pointer min-w-0 break-words">
              XLSX — screenshots embedded in the report (legacy)
            </Label>
          </div>
          <div className="flex items-start gap-3">
            <RadioGroupItem value="zip" id="format-zip" className="mt-0.5 shrink-0" />
            <Label htmlFor="format-zip" className="font-normal cursor-pointer min-w-0 break-words">
              ZIP — report + screenshots in separate folders
            </Label>
          </div>
        </RadioGroup>
      </div>

      {/* Basic Filters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Month Filter */}
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div>
            <label htmlFor="month-select" className="text-sm font-medium">
              Filter by Month (Optional)
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">Leave empty to include all months</p>
          </div>
          <SelectField
            id="month-select"
            value={selectedMonth}
            onValueChange={setSelectedMonth}
            options={[
              { value: '', label: '— All Months —' },
              ...months.map((month) => ({ value: month, label: month })),
            ]}
          />
        </div>

        {/* Campaign Type Filter */}
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div>
            <label htmlFor="type-select" className="text-sm font-medium">
              Filter by Type (Optional)
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">Leave empty to include both STIK & KARDUS</p>
          </div>
          <SelectField
            id="type-select"
            value={selectedType}
            onValueChange={setSelectedType}
            options={[
              { value: '', label: '— All Types —' },
              ...types.map((type) => ({ value: type, label: type })),
            ]}
          />
        </div>
      </div>

      {/* Campaign Selection */}
      {filteredCampaigns.length > 0 && (
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium">Select Campaigns (Optional)</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {exportCampaigns.length} of {filteredCampaigns.length} selected
                {campaignQuery ? ` — ${visibleCampaigns.length} shown` : ''}
                {isCampaignSubset ? ' — only checked campaigns will be exported' : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={selectAllCampaigns}
                className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent"
              >
                {campaignQuery ? `Select visible (${visibleCampaigns.length})` : 'Select all'}
              </button>
              <button
                type="button"
                onClick={clearCampaigns}
                className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent"
              >
                {campaignQuery ? 'Clear visible' : 'Clear'}
              </button>
            </div>
          </div>
          <div className="relative">
            <Input
              type="text"
              value={campaignSearch}
              onChange={(e) => setCampaignSearch(e.target.value)}
              placeholder="Cari nama campaign…"
              className="pr-9"
            />
            {campaignSearch && (
              <button
                type="button"
                onClick={() => setCampaignSearch('')}
                aria-label="Clear campaign search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-sm px-1"
              >
                ✕
              </button>
            )}
          </div>
          {visibleCampaigns.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
              {visibleCampaigns.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs p-2 bg-muted/30 rounded">
                  <Checkbox
                    id={`export-campaign-${c.id}`}
                    checked={selectedCampaignIds.has(c.id)}
                    onCheckedChange={() => toggleCampaign(c.id)}
                    className="shrink-0"
                  />
                  <Label htmlFor={`export-campaign-${c.id}`} className="font-medium truncate cursor-pointer min-w-0 flex-1">
                    {c.name}
                  </Label>
                  <span className="text-muted-foreground ml-auto shrink-0">
                    {c.bulan} · {c.campaignType}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-4">
              Tidak ada campaign cocok dengan “{campaignSearch.trim()}”
            </p>
          )}
        </div>
      )}

      {/* Advanced Filters */}
      <div className="space-y-4">
        {/* Category Filter */}
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div>
            <p className="text-sm font-medium">{modelName} Category (Optional)</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select which response categories to include in the report
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {CATEGORIES.map((category) => (
              <div key={category} className="flex items-center gap-2">
                <Checkbox
                  id={`export-category-${category || 'none'}`}
                  checked={selectedCategories.has(category)}
                  onCheckedChange={() => toggleCategory(category)}
                />
                <Label htmlFor={`export-category-${category || 'none'}`} className="font-normal cursor-pointer min-w-0 break-words">
                  {CATEGORY_LABELS[category]}
                </Label>
              </div>
            ))}
          </div>
        </div>

        {/* Jawaban Filter */}
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div>
            <p className="text-sm font-medium">Jawaban Value (Optional)</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select which jawaban values to include (customer responses)
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {JAWABANS.map((jawaban) => (
              <div key={jawaban} className="flex items-center gap-2">
                <Checkbox
                  id={`export-jawaban-${jawaban}`}
                  checked={selectedJawabans.has(jawaban)}
                  onCheckedChange={() => toggleJawaban(jawaban)}
                />
                <Label htmlFor={`export-jawaban-${jawaban}`} className="font-normal cursor-pointer min-w-0 break-words">
                  {JAWABAN_LABELS[jawaban]}
                </Label>
              </div>
            ))}
          </div>
        </div>

        {/* Columns to Include */}
        <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium">Columns to Include</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedColumns.size} of {ALL_EXPORT_COLUMN_KEYS.length} selected
                {exportType === 'department' ? ' — Market / Pemilik Toko only apply to department reports' : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={selectVisibleColumns}
                className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={clearVisibleColumns}
                className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {visibleColumns.map((col) => (
              <div key={col.key} className="flex items-center gap-2">
                <Checkbox
                  id={`export-column-${col.key}`}
                  checked={selectedColumns.has(col.key)}
                  onCheckedChange={() => toggleColumn(col.key)}
                />
                <Label htmlFor={`export-column-${col.key}`} className="font-normal cursor-pointer min-w-0 break-words">
                  {col.label}
                </Label>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Preview */}
      <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
        <div>
          <h3 className="font-semibold text-sm mb-3">Export Preview</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <div className="p-3 rounded border bg-muted/50 min-w-0">
              <p className="text-xs text-muted-foreground">Campaigns</p>
              <p className="text-lg font-semibold break-words">{exportCampaigns.length}</p>
            </div>
            <div className="p-3 rounded border bg-muted/50 min-w-0">
              <p className="text-xs text-muted-foreground">Month(s)</p>
              <p className="text-lg font-semibold break-words">{selectedMonth || 'All'}</p>
            </div>
            <div className="p-3 rounded border bg-muted/50 min-w-0">
              <p className="text-xs text-muted-foreground">Type(s)</p>
              <p className="text-lg font-semibold break-words">{selectedType || 'All'}</p>
            </div>
            <div className="p-3 rounded border bg-muted/50 min-w-0">
              <p className="text-xs text-muted-foreground">Format</p>
              <p className="text-lg font-semibold capitalize break-words">{exportType}</p>
            </div>
          </div>
        </div>

        {exportCampaigns.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-2">Campaigns to export:</p>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {exportCampaigns.map((c) => (
                <div key={c.id} className="text-xs flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 p-2 bg-muted/30 rounded">
                  <span className="font-medium break-words min-w-0">{c.name}</span>
                  <span className="text-muted-foreground shrink-0">
                    {c.bulan} · {c.campaignType}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {exportCampaigns.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-4">
            {filteredCampaigns.length === 0
              ? 'No campaigns match the selected filters'
              : 'No campaigns selected — check at least one campaign above'}
          </p>
        )}
      </div>

      {/* Download Button */}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleDownloadFiltered}
          disabled={downloading || exportCampaigns.length === 0 || visibleSelectedCount === 0}
          className="flex-1 px-6 py-3 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
        >
          {downloading ? 'Generating…' : fileFormat === 'zip' ? 'Download ZIP Report' : 'Download XLSX Report'}
        </button>
      </div>

      {/* Generated server files */}
      <div className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="font-semibold text-sm">Generated Report Files (Server)</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              CSV/XLSX yang dibuat otomatis oleh worker. Semua bisa diunduh dari browser ini.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={handleRegenerateReports}
              disabled={regeneratingReports}
              className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent disabled:opacity-50"
            >
              {regeneratingReports ? 'Regenerating…' : 'Regenerate CSV reports'}
            </button>
            <button
              type="button"
              onClick={() => { void refetchOutputFiles() }}
              className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent"
            >
              Refresh
            </button>
            <a
              href="/api/export/output-files/download-all"
              className={`text-xs px-3 py-1.5 rounded-md border hover:bg-accent ${outputFiles.length === 0 ? 'pointer-events-none opacity-50' : ''}`}
            >
              Download all (.zip)
            </a>
          </div>
        </div>
        {reportError && (
          <p className="text-xs text-destructive">{reportError}</p>
        )}
        {outputFiles.length === 0 ? (
          <p className="text-xs text-muted-foreground">Belum ada file report yang dihasilkan.</p>
        ) : (
          <div className="rounded-md border divide-y max-h-72 overflow-y-auto">
            {outputFiles.map((f) => (
              <div key={f.path} className="flex items-start gap-3 px-3 py-2 text-xs sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-all sm:truncate" title={f.path}>{f.path}</p>
                  <p className="text-muted-foreground break-words">
                    {formatSize(f.size)} · {new Date(f.modifiedAt).toLocaleString()}
                  </p>
                </div>
                <a
                  href={`/api/export/output-files/download?path=${encodeURIComponent(f.path)}`}
                  className="shrink-0 whitespace-nowrap px-3 py-1 rounded-md border hover:bg-accent"
                >
                  Download
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Export Info */}
      <div className="rounded-lg border bg-muted/20 p-4 space-y-2 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Export Details:</p>
        <ul className="list-disc list-inside space-y-1 text-xs break-words">
          {exportType === 'campaign' ? (
            <>
              <li>Each campaign gets its own sheet in the Excel file</li>
              <li>Sheet names include campaign name and export date</li>
              <li>Organized by area within each campaign sheet</li>
            </>
          ) : (
            <>
              <li>Each department gets its own sheet in the Excel file</li>
              <li>Multiple campaigns appear in each department sheet (separated by empty row)</li>
              <li>Filtered by selected {modelName.toLocaleLowerCase()} categories and jawaban values</li>
            </>
          )}
          {fileFormat === 'zip' ? (
            <li>Screenshots bundled in <code>screenshots/&lt;campaign&gt;/</code> folders inside the ZIP</li>
          ) : (
            <li>All screenshots are embedded in the file</li>
          )}
          <li>Summary sheet shows global statistics</li>
          <li>Data includes: store name, phone, area, department, message, reply, category</li>
        </ul>
      </div>
    </div>
  )
}
