// Idempotent auth seeder.
// Creates the initial admin user from env vars:
//   ADMIN_USERNAME (default: admin)
//   ADMIN_PASSWORD (required, min 8 chars)
//   ADMIN_NAME     (default: Administrator)
//   ADMIN_ROLE     (default: ADMIN)
//   ADMIN_RESET_PASSWORD=true → also updates an existing user's password/name/role.
//
// Run:
//   pnpm --filter @aice/api auth:seed:dev
//   pnpm --filter @aice/api auth:seed:prod
// Docker entrypoint runs `node dist/scripts/seed-auth.js` automatically.

import { db } from '../lib/db'
import { hashPassword } from '../lib/password'

async function main() {
  const username = (process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD ?? ''
  const name     = (process.env.ADMIN_NAME ?? 'Administrator').trim() || 'Administrator'
  const role     = (process.env.ADMIN_ROLE ?? 'ADMIN').trim().toUpperCase() || 'ADMIN'

  if (!password) {
    throw new Error('ADMIN_PASSWORD is required to seed the initial auth user')
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters')
  }

  const existing = await db.user.findUnique({ where: { username } })
  if (existing) {
    if (process.env.ADMIN_RESET_PASSWORD === 'true') {
      await db.user.update({
        where: { id: existing.id },
        data: {
          name,
          role,
          isActive: true,
          passwordHash: hashPassword(password),
        },
      })
      console.log(`[seed-auth] updated existing user "${username}" (password reset)`)
    } else {
      console.log(`[seed-auth] user "${username}" already exists — skipped (set ADMIN_RESET_PASSWORD=true to reset)`)
    }
    return
  }

  await db.user.create({
    data: {
      username,
      name,
      role,
      isActive: true,
      passwordHash: hashPassword(password),
    },
  })
  console.log(`[seed-auth] created user "${username}" (${role})`)
}

main()
  .catch((err) => {
    console.error('[seed-auth] failed:', err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(async () => {
    await db.$disconnect().catch(() => {})
  })
