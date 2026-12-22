import path from 'node:path'
import express, { Router } from 'express'
import { z } from 'zod'
import { scanDataFolder, parseSheet, parseSheetWithMapping } from '../lib/excel'
import { normalizePhone } from '../lib/phone'
import { db } from '../lib/db'
import {
  FileRefError,
  resolveFileRef,
  saveUploadedFile,
} from '../lib/file-store'
import type { ContactType } from '@aice/shared'
import { CONTACT_TYPES } from '@aice/shared'

const router: import('express').Router = Router()

const MAX_UPLOAD_MB = Math.max(1, parseInt(process.env.MAX_UPLOAD_MB ?? '50', 10))

function handleFileError(res: import('express').Response, err: unknown): void {
  if (err instanceof FileRefError) {
    res.status(err.status).json({ ok: false, error: err.message })
    return
  }
  res.status(500).json({ ok: false, error: String(err) })
}

// GET /api/files/scan — 3-level tree: type → dept → area (opaque fileId refs)
router.get('/scan', (_req, res) => {
  try {
    const tree = scanDataFolder()
    res.json({ ok: true, data: tree })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

// GET /api/files/areas — imported areas from DB grouped by contactType → department
router.get('/areas', async (_req, res) => {
  try {
    const departments = await db.department.findMany({
      include: {
        areas: {
          orderBy: { name: 'asc' },
          include: { _count: { select: { contacts: true } } },
        },
      },
      orderBy: { name: 'asc' },
    })

    const validCounts = await db.contact.groupBy({
      by: ['areaId'],
      where: { phoneValid: true },
      _count: { _all: true },
    })
    const validMap = new Map(validCounts.map((r) => [r.areaId, r._count._all]))

    const data = departments.map((d) => ({
      ...d,
      areas: d.areas.map((a) => ({
        ...a,
        validContacts: validMap.get(a.id) ?? 0,
      })),
    }))

    res.json({ ok: true, data })
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) })
  }
})

// POST /api/files/upload — browser upload from the user's computer.
// Body: raw file bytes (application/octet-stream), filename in ?filename= or X-File-Name.
const rawBodyParser = express.raw({ type: () => true, limit: `${MAX_UPLOAD_MB}mb` })

router.post(
  '/upload',
  (req, res, next) => {
    rawBodyParser(req, res, (err: unknown) => {
      if (err) {
        const e = err as { type?: string; message?: string }
        if (e.type === 'entity.too.large') {
          res.status(413).json({ ok: false, error: `File is too large (max ${MAX_UPLOAD_MB} MB)` })
          return
        }
        res.status(400).json({ ok: false, error: e.message ?? 'Invalid upload body' })
        return
      }
      next()
    })
  },
  (req, res) => {
    try {
      const queryName = typeof req.query.filename === 'string' ? req.query.filename : ''
      const headerName = req.headers['x-file-name']
      const originalName = queryName || (typeof headerName === 'string' ? decodeURIComponent(headerName) : '')
      if (!originalName) {
        res.status(400).json({ ok: false, error: 'filename is required' })
        return
      }
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ ok: false, error: 'File body is required' })
        return
      }
      const info = saveUploadedFile(originalName, req.body)
      res.status(201).json({ ok: true, data: info })
    } catch (err) {
      handleFileError(res, err)
    }
  },
)

// POST /api/files/parse — accepts opaque fileId (upload:... or data:...)
const ParseBody = z.object({ fileId: z.string().min(1) })

router.post('/parse', (req, res) => {
  const parsed = ParseBody.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'fileId is required' })
    return
  }
  try {
    const ref = resolveFileRef(parsed.data.fileId)
    res.json({ ok: true, data: parseSheet(ref.absPath) })
  } catch (err) {
    handleFileError(res, err)
  }
})

// POST /api/files/import
const ImportBody = z.object({
  fileId:         z.string().min(1),
  departmentName: z.string().min(1),
  areaName:       z.string().min(1),
  contactType:    z.enum(CONTACT_TYPES),
  mapping: z.object({
    phone:          z.string().nullable(),
    store_name:     z.string().nullable(),
    seq_no:         z.string().nullable(),
    freezer_id:     z.string().nullable(),
    exchange_count: z.string().nullable(),
    award_count:    z.string().nullable(),
    total_count:    z.string().nullable(),
  }),
})

router.post('/import', async (req, res) => {
  const parsed = ImportBody.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: parsed.error.message })
    return
  }

  const { fileId, departmentName, areaName, contactType, mapping } = parsed.data

  try {
    const ref = resolveFileRef(fileId)
    const storedPath = ref.kind === 'data'
      ? fileId.slice('data:'.length)
      : ref.displayName
    const sourcePath = ref.kind === 'data'
      ? path.dirname(storedPath).replace(/\\/g, '/')
      : 'uploads'

    const department = await db.department.upsert({
      where:  { name: departmentName },
      update: {},
      create: { name: departmentName, path: sourcePath },
    })

    const area = await db.area.upsert({
      where: {
        departmentId_name_contactType: {
          departmentId: department.id,
          name:         areaName,
          contactType,
        },
      },
      update: { columnMapping: mapping, filePath: storedPath },
      create: {
        name:         areaName,
        contactType,
        fileName:     ref.displayName,
        filePath:     storedPath,
        columnMapping: mapping,
        departmentId:  department.id,
      },
    })

    const rows = parseSheetWithMapping(ref.absPath, mapping as Record<string, string>)

    let imported = 0, invalid = 0, duplicates = 0

    for (const row of rows) {
      const rawPhones = String(row.phone ?? '').trim()
      if (!rawPhones) { invalid++; continue }

      const phones = rawPhones.split('/').map((s) => s.trim()).filter(Boolean)

      for (const rawPhone of phones) {
        // Guard: rows above the real table (title/instruction/header rows) can
        // still slip through — skip values that contain no digits at all.
        if (!/\d/.test(rawPhone)) { invalid++; continue }

        const { normalized, valid } = normalizePhone(rawPhone)

        const contactData = {
          seqNo:         row.seq_no    ? String(row.seq_no)    : null,
          storeName:     String(row.store_name ?? ''),
          freezerId:     row.freezer_id ? String(row.freezer_id) : null,
          phoneRaw:      rawPhone,
          contactType:   contactType as ContactType,
          exchangeCount: row.exchange_count ? Number(row.exchange_count) : null,
          awardCount:    row.award_count    ? Number(row.award_count)    : null,
          totalCount:    row.total_count    ? Number(row.total_count)    : null,
        }

        try {
          await db.contact.upsert({
            where: { areaId_phoneNorm: { areaId: area.id, phoneNorm: normalized } },
            update: { ...contactData, phoneValid: valid, waChecked: !valid },
            create: {
              ...contactData,
              phoneNorm:    normalized,
              phoneValid:   valid,
              waChecked:    !valid,
              areaId:       area.id,
              departmentId: department.id,
            },
          })
          if (valid) imported++; else invalid++
        } catch (e: unknown) {
          if (e instanceof Error && e.message.includes('Unique constraint')) duplicates++
          else invalid++
        }
      }
    }

    res.json({ ok: true, data: { imported, invalid, duplicates } })
  } catch (err) {
    handleFileError(res, err)
  }
})

export default router
