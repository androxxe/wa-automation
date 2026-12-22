import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const DATA_FOLDER = process.env.DATA_FOLDER ? path.resolve(process.env.DATA_FOLDER) : ''
export const UPLOADS_FOLDER = path.resolve(
  process.env.UPLOADS_FOLDER ?? path.resolve(process.cwd(), 'uploads'),
)

const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv'])
const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(xlsx|xls|csv)$/i

export class FileRefError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = 'FileRefError'
    this.status = status
  }
}

export interface ResolvedFileRef {
  fileId:      string
  absPath:     string
  displayName: string
  kind:        'upload' | 'data'
}

export interface UploadedFileInfo {
  fileId:   string
  fileName: string
  size:     number
}

function isInside(base: string, target: string): boolean {
  const baseAbs = path.resolve(base)
  const targetAbs = path.resolve(target)
  const rel = path.relative(baseAbs, targetAbs)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export function sanitizeOriginalName(name: string): string {
  const normalized = name.replace(/\\/g, '/')
  const base = path.basename(normalized)
  let cleaned = ''
  for (const ch of base) {
    if (ch.charCodeAt(0) >= 32) cleaned += ch
  }
  return (cleaned.trim() || 'upload').slice(0, 180)
}

export function ensureUploadsFolder(): string {
  fs.mkdirSync(UPLOADS_FOLDER, { recursive: true })
  return UPLOADS_FOLDER
}

/**
 * Store an uploaded workbook in UPLOADS_FOLDER under an opaque UUID filename.
 * Returns a fileId that can later be used by /parse and /import.
 */
export function saveUploadedFile(originalName: string, buffer: Buffer): UploadedFileInfo {
  const safeName = sanitizeOriginalName(originalName)
  const ext = path.extname(safeName).toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new FileRefError('Only .xlsx, .xls, or .csv files are allowed')
  }
  if (!buffer || buffer.length === 0) {
    throw new FileRefError('Uploaded file is empty')
  }

  ensureUploadsFolder()
  const id = `${randomUUID()}${ext}`
  const absPath = path.join(UPLOADS_FOLDER, id)
  const tmpPath = `${absPath}.tmp`
  fs.writeFileSync(tmpPath, buffer)
  fs.renameSync(tmpPath, absPath)
  fs.writeFileSync(
    path.join(UPLOADS_FOLDER, `${id}.meta.json`),
    JSON.stringify({ originalName: safeName, size: buffer.length, uploadedAt: new Date().toISOString() }),
    'utf-8',
  )
  return { fileId: `upload:${id}`, fileName: safeName, size: buffer.length }
}

/**
 * Resolve an opaque fileId (upload:<uuid.ext> or data:<relative-path>) to a
 * safe absolute path. Rejects raw paths and directory traversal.
 */
export function resolveFileRef(fileId: string): ResolvedFileRef {
  if (typeof fileId !== 'string' || !fileId.trim()) {
    throw new FileRefError('fileId is required')
  }

  if (fileId.startsWith('upload:')) {
    const id = fileId.slice('upload:'.length)
    if (!UPLOAD_ID_RE.test(id)) {
      throw new FileRefError('Invalid upload fileId')
    }
    const absPath = path.join(UPLOADS_FOLDER, id)
    if (!isInside(UPLOADS_FOLDER, absPath) || !fs.existsSync(absPath)) {
      throw new FileRefError('Uploaded file not found', 404)
    }
    let displayName = id
    try {
      const meta = JSON.parse(
        fs.readFileSync(path.join(UPLOADS_FOLDER, `${id}.meta.json`), 'utf-8'),
      ) as { originalName?: string }
      if (meta.originalName) displayName = sanitizeOriginalName(meta.originalName)
    } catch {
      // Metadata missing — fall back to the opaque filename.
    }
    return { fileId, absPath, displayName, kind: 'upload' }
  }

  if (fileId.startsWith('data:')) {
    const relRaw = fileId.slice('data:'.length).replace(/\\/g, '/')
    if (!DATA_FOLDER) throw new FileRefError('DATA_FOLDER is not configured', 500)
    if (!relRaw || relRaw.startsWith('/') || relRaw.split('/').includes('..')) {
      throw new FileRefError('Invalid data fileId')
    }
    const ext = path.extname(relRaw).toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new FileRefError('Invalid file type')
    }
    const absPath = path.resolve(DATA_FOLDER, relRaw)
    if (!isInside(DATA_FOLDER, absPath) || !fs.existsSync(absPath)) {
      throw new FileRefError('Data file not found', 404)
    }
    return { fileId, absPath, displayName: path.basename(absPath), kind: 'data' }
  }

  throw new FileRefError('Invalid fileId — upload the file or pick one from DATA_FOLDER')
}
