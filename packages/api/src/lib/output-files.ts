import fs from 'node:fs'
import path from 'node:path'
import archiver from 'archiver'
import type { Response } from 'express'

const OUTPUT_FOLDER = process.env.OUTPUT_FOLDER ? path.resolve(process.env.OUTPUT_FOLDER) : ''

const GENERATED_EXTENSIONS = new Set(['.csv', '.xlsx'])
const MAX_LIST_FILES = 500

export interface OutputFileInfo {
  path:       string
  name:       string
  size:       number
  modifiedAt: string
}

export class OutputFileError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.name = 'OutputFileError'
    this.status = status
  }
}

function isInside(base: string, target: string): boolean {
  const rel = path.relative(path.resolve(base), path.resolve(target))
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

function walkGeneratedFiles(dir: string, base: string, out: OutputFileInfo[], depth = 0): void {
  if (depth > 5 || out.length >= MAX_LIST_FILES) return
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'screenshots' || entry.name === 'uploads') continue
      walkGeneratedFiles(abs, base, out, depth + 1)
      continue
    }
    if (!entry.isFile()) continue
    if (!GENERATED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue
    try {
      const stat = fs.statSync(abs)
      out.push({
        path: path.relative(base, abs).replace(/\\/g, '/'),
        name: entry.name,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      })
    } catch {
      // Skip files that disappear during listing.
    }
  }
}

export function listOutputFiles(): OutputFileInfo[] {
  if (!OUTPUT_FOLDER || !fs.existsSync(OUTPUT_FOLDER)) return []
  const files: OutputFileInfo[] = []
  walkGeneratedFiles(OUTPUT_FOLDER, OUTPUT_FOLDER, files)
  files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
  return files
}

export function resolveOutputFile(relPath: string): string {
  if (!OUTPUT_FOLDER) throw new OutputFileError('OUTPUT_FOLDER is not configured', 500)
  const rel = (relPath ?? '').replace(/\\/g, '/')
  if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) {
    throw new OutputFileError('Invalid file path')
  }
  const abs = path.resolve(OUTPUT_FOLDER, rel)
  if (!isInside(OUTPUT_FOLDER, abs)) throw new OutputFileError('Invalid file path')
  if (rel.split('/')[0] === 'screenshots') throw new OutputFileError('Forbidden', 403)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new OutputFileError('File not found', 404)
  }
  return abs
}

export async function sendOutputFilesZip(res: Response): Promise<void> {
  const files = listOutputFiles()
  if (files.length === 0) {
    res.status(404).json({ ok: false, error: 'No generated files to download yet' })
    return
  }
  const filename = `aice-output-${new Date().toISOString().slice(0, 10)}.zip`
  res.setHeader('Content-Type', 'application/zip')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)

  const archive = archiver('zip', { zlib: { level: 6 } })
  archive.on('error', (err) => {
    console.error('[output-files] zip failed:', err)
    res.destroy(err)
  })
  archive.pipe(res)
  for (const file of files) {
    const abs = path.join(OUTPUT_FOLDER, file.path)
    if (fs.existsSync(abs)) archive.file(abs, { name: file.path })
  }
  await archive.finalize()
}

/** Delete old generated CSV/XLSX reports. Never touches screenshots. */
export function cleanupOldOutputFiles(maxAgeDays: number): number {
  if (!OUTPUT_FOLDER || !fs.existsSync(OUTPUT_FOLDER)) return 0
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
  const files = listOutputFiles()
  let removed = 0
  for (const file of files) {
    const mtime = new Date(file.modifiedAt).getTime()
    if (Number.isNaN(mtime) || mtime >= cutoff) continue
    try {
      fs.unlinkSync(path.join(OUTPUT_FOLDER, file.path))
      removed++
    } catch {
      // Best effort cleanup.
    }
  }
  return removed
}

export function startOutputCleanup(): void {
  const days = parseInt(process.env.OUTPUT_RETENTION_DAYS ?? '30', 10)
  if (!Number.isFinite(days) || days <= 0) return
  const run = () => {
    try {
      const removed = cleanupOldOutputFiles(days)
      if (removed > 0) console.log(`[output-cleanup] removed ${removed} generated file(s) older than ${days} day(s)`)
    } catch (err) {
      console.error('[output-cleanup] failed:', err)
    }
  }
  const initial = setTimeout(run, 60_000)
  initial.unref?.()
  const timer = setInterval(run, 6 * 60 * 60 * 1000)
  timer.unref?.()
}
