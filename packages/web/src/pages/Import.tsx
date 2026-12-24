import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import { TYPE_BADGE } from '@/lib/typeBadges'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SelectField } from '@/components/ui/select'
import type { AppConfigData, ContactTypeTree, ContactType, ColumnMapping, ParsedSheet, UploadedFileInfo } from '@aice/shared'

// Keep in sync with CONTACT_TYPES in packages/shared/src/index.ts
const CONTACT_TYPES: ContactType[] = ['STIK', 'KARDUS', 'YOYIC', 'CRISPY_BALLS', 'NON_EVENT']

type ImportStep = 'scan' | 'parse' | 'mapping' | 'done'

interface SelectedFile {
  deptName:     string
  areaName:     string
  fileId:       string
  fileName?:    string
  contactType:  string
}

interface ImportState {
  step:              ImportStep
  selectedFile?:     SelectedFile
  parsed?:           ParsedSheet
  confirmedMapping?: ColumnMapping
  result?:           { imported: number; invalid: number; duplicates: number }
}

function FileHeader({ file }: { file: SelectedFile }) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <p className="text-sm font-medium">{file.areaName}</p>
      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_BADGE[file.contactType] ?? ''}`}>
        {file.contactType}
      </span>
      {file.fileName && (
        <span className="max-w-full truncate text-xs text-muted-foreground" title={file.fileName}>
          {file.fileName}
        </span>
      )}
    </div>
  )
}

export default function Import() {
  const queryClient = useQueryClient()
  const [state, setState] = useState<ImportState>({ step: 'scan' })
  const [error, setError] = useState<string | null>(null)
  const [uploadContactType, setUploadContactType] = useState<ContactType>('STIK')
  const [uploadDept, setUploadDept] = useState('')
  const [uploadArea, setUploadArea] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)

  const { data: tree = [] } = useQuery<ContactTypeTree[]>({
    queryKey: ['files-scan'],
    queryFn:  () => apiFetch<ContactTypeTree[]>('/api/files/scan'),
  })

  const uploadMutation = useMutation({
    mutationFn: async ({ file }: { file: File; contactType: ContactType; deptName: string; areaName: string }) => {
      const info = await apiFetch<UploadedFileInfo>(
        `/api/files/upload?filename=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        },
      )
      return info
    },
    onSuccess: (info) => {
      setState((s) => ({
        ...s,
        step: 'parse',
        selectedFile: {
          deptName:    uploadDept.trim(),
          areaName:    uploadArea.trim(),
          fileId:      info.fileId,
          fileName:    info.fileName,
          contactType: uploadContactType,
        },
      }))
      parseMutation.mutate(info.fileId)
      setError(null)
    },
    onError: (e) => setError(String(e instanceof Error ? e.message : e)),
  })

  const parseMutation = useMutation({
    mutationFn: (fileId: string) =>
      apiFetch<ParsedSheet>('/api/files/parse', { method: 'POST', body: JSON.stringify({ fileId }) }),
    onSuccess: (parsed) => { setState((s) => ({ ...s, step: 'parse', parsed })); setError(null) },
    onError:   (e) => {
      setError(String(e instanceof Error ? e.message : e))
      setState((s) => ({ ...s, step: 'scan' }))
    },
  })

  const mappingMutation = useMutation({
    mutationFn: ({ headers, sampleRows }: { headers: string[]; sampleRows: Record<string, unknown>[] }) =>
      apiFetch<ColumnMapping>('/api/analyze/headers', { method: 'POST', body: JSON.stringify({ headers, sampleRows }) }),
    onSuccess: (mapping) => { setState((s) => ({ ...s, step: 'mapping', confirmedMapping: mapping })); setError(null) },
    onError:   (e) => setError(String(e instanceof Error ? e.message : e)),
  })

  const importMutation = useMutation({
    mutationFn: () => {
      const file = state.selectedFile
      if (!file) throw new Error('No file selected')
      return apiFetch<{ imported: number; invalid: number; duplicates: number }>('/api/files/import', {
        method: 'POST',
        body: JSON.stringify({
          fileId:         file.fileId,
          departmentName: file.deptName,
          areaName:       file.areaName,
          contactType:    file.contactType,
          mapping:        state.confirmedMapping,
        }),
      })
    },
    onSuccess: (result) => {
      setState((s) => ({ ...s, step: 'done', result }))
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['contacts'] })
      queryClient.invalidateQueries({ queryKey: ['areas'] })
      queryClient.invalidateQueries({ queryKey: ['files-areas'] })
      queryClient.invalidateQueries({ queryKey: ['files-scan'] })
      queryClient.invalidateQueries({ queryKey: ['validate-wa-count'] })
    },
    onError: (e) => setError(String(e instanceof Error ? e.message : e)),
  })

  const { data: config } = useQuery<AppConfigData>({
    queryKey: ['config'],
    queryFn:  () => apiFetch<AppConfigData>('/api/config'),
  })
  const modelName = config?.llmModelName ?? 'AI'

  const uploading = uploadMutation.isPending
  const isLoading = uploading || parseMutation.isPending || mappingMutation.isPending || importMutation.isPending
  const canUpload = Boolean(uploadFile && uploadDept.trim() && uploadArea.trim())

  function handleUpload() {
    if (!uploadFile || !canUpload) return
    setError(null)
    uploadMutation.mutate({
      file: uploadFile,
      contactType: uploadContactType,
      deptName: uploadDept.trim(),
      areaName: uploadArea.trim(),
    })
  }

  function resetImport() {
    setState({ step: 'scan' })
    setUploadFile(null)
    setFileInputKey((k) => k + 1)
    setError(null)
  }

  return (
    <div className="min-w-0 max-w-2xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Import Contacts</h2>
        <p className="text-muted-foreground">Upload an xlsx/csv file from your computer and confirm the column mapping</p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {state.step === 'scan' && (
        <>
          <div className="rounded-lg border bg-card p-4 space-y-4 sm:p-5">
            <div>
              <h3 className="font-semibold">Upload File</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                File dikirim ke server lalu diproses. Format: .xlsx, .xls, .csv (maks 50 MB).
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="upload-type" className="text-xs">Tipe</Label>
                <SelectField
                  id="upload-type"
                  value={uploadContactType}
                  onValueChange={(v) => setUploadContactType(v as ContactType)}
                  options={CONTACT_TYPES.map((t) => ({ value: t, label: t }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="upload-dept" className="text-xs">Department</Label>
                <Input
                  id="upload-dept"
                  value={uploadDept}
                  onChange={(e) => setUploadDept(e.target.value)}
                  placeholder="Department 1"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="upload-area" className="text-xs">Area</Label>
                <Input
                  id="upload-area"
                  value={uploadArea}
                  onChange={(e) => setUploadArea(e.target.value)}
                  placeholder="Aceh Barat"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="upload-file" className="text-xs">File</Label>
              <Input
                key={fileInputKey}
                id="upload-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                className="w-full min-w-0 max-w-full cursor-pointer text-xs file:mr-2 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:py-1.5 file:text-xs file:font-medium hover:file:bg-accent sm:text-sm sm:file:mr-3 sm:file:px-3 sm:file:text-sm"
              />
              {uploadFile && (
                <p className="text-xs text-muted-foreground">
                  {uploadFile.name} — {(uploadFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleUpload}
              disabled={!canUpload || isLoading}
              className="w-full bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50 sm:w-auto"
            >
              {uploading ? 'Uploading…' : parseMutation.isPending ? 'Parsing…' : 'Upload & Parse'}
            </button>
          </div>

          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold">Or pick a file from server folder</h3>
              <p className="text-xs text-muted-foreground">DATA_FOLDER on the server (admin/legacy)</p>
            </div>
            <div className="rounded-lg border divide-y">
              {tree.length === 0 && (
                <p className="px-4 py-6 text-sm text-muted-foreground text-center">No xlsx files found in DATA_FOLDER</p>
              )}
              {tree.map((typeNode) => (
                <div key={typeNode.contactType}>
                  <div className="px-4 py-2 bg-muted/80 flex items-center gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${TYPE_BADGE[typeNode.contactType] ?? 'bg-gray-100'}`}>
                      {typeNode.contactType}
                    </span>
                  </div>
                  {typeNode.departments.map((dept) => (
                    <div key={dept.name}>
                      <p className="px-4 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider bg-muted/40 break-words sm:px-6">
                        {dept.name}
                      </p>
                      {dept.areas.map((area) => (
                        <button
                          key={area.fileId}
                          type="button"
                          onClick={() => {
                            setState((s) => ({
                              ...s,
                              selectedFile: {
                                deptName: dept.name,
                                areaName: area.name,
                                fileId: area.fileId,
                                fileName: area.fileName,
                                contactType: typeNode.contactType,
                              },
                            }))
                            parseMutation.mutate(area.fileId)
                          }}
                          disabled={isLoading}
                          className="w-full text-left px-4 py-2.5 text-sm hover:bg-accent transition-colors flex justify-between items-center gap-2 sm:px-10"
                        >
                          <span className="truncate min-w-0 flex-1" title={area.name}>{area.name}</span>
                          <span className="shrink-0 max-w-[50%] truncate text-right text-xs text-muted-foreground sm:max-w-[65%]" title={area.fileName}>
                            {area.fileName}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {state.step === 'parse' && state.parsed && state.selectedFile && (
        <div className="space-y-4">
          <div className="rounded-lg border bg-card p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <FileHeader file={state.selectedFile} />
              <button
                type="button"
                onClick={resetImport}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border hover:bg-accent disabled:opacity-50 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {parseMutation.isPending ? 'Parsing file…' : `${state.parsed.totalRows} rows — ${state.parsed.headers.length} columns`}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {state.parsed.headers.map((h) => (
                <span key={h} className="text-xs bg-muted px-2 py-0.5 rounded max-w-full break-all">{h}</span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!state.parsed) return
                mappingMutation.mutate({ headers: state.parsed.headers, sampleRows: state.parsed.sampleRows })
              }}
              disabled={isLoading || parseMutation.isPending}
              className="w-full bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50 sm:w-auto"
            >
              {isLoading ? `Asking ${modelName}…` : `Suggest Column Mapping with ${modelName}`}
            </button>
          </div>
        </div>
      )}

      {state.step === 'mapping' && state.confirmedMapping && state.selectedFile && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <FileHeader file={state.selectedFile} />
            <button
              type="button"
              onClick={() => setState((s) => ({ ...s, step: 'parse', confirmedMapping: undefined }))}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border hover:bg-accent disabled:opacity-50 shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          </div>
          <p className="text-sm font-medium">Confirm column mapping</p>
          <div className="rounded-lg border divide-y">
            {Object.entries(state.confirmedMapping).map(([field, header]) => (
              <div key={field} className="flex items-center gap-3 px-4 py-2.5">
                <span className="text-xs font-mono w-24 shrink-0 break-all text-muted-foreground sm:w-32">{field}</span>
                <span className="text-sm flex-1 min-w-0 break-words">{header ?? '(not mapped)'}</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => importMutation.mutate()}
            disabled={isLoading}
            className="w-full bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50 sm:w-auto"
          >
            {isLoading ? 'Importing…' : 'Confirm and Import'}
          </button>
        </div>
      )}

      {state.step === 'done' && state.result && state.selectedFile && (
        <div className="rounded-lg border p-4 space-y-3 bg-card sm:p-6">
          <FileHeader file={state.selectedFile} />
          <p className="font-semibold">Import complete</p>
          <div className="grid grid-cols-3 gap-2 text-center sm:gap-4">
            <div>
              <p className="text-2xl font-bold text-green-600">{state.result.imported}</p>
              <p className="text-xs text-muted-foreground">Imported</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-red-500">{state.result.invalid}</p>
              <p className="text-xs text-muted-foreground">Invalid phones</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-yellow-500">{state.result.duplicates}</p>
              <p className="text-xs text-muted-foreground">Duplicates</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetImport}
            className="text-sm text-primary underline-offset-2 hover:underline"
          >
            Import another file
          </button>
        </div>
      )}
    </div>
  )
}
