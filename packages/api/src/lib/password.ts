import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const KEY_LEN = 64
const SALT_LEN = 16

/**
 * Hash a plaintext password with scrypt. Format: scrypt$<salt hex>$<hash hex>
 * Uses Node's built-in crypto so no native bcrypt dependency is needed.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LEN)
  const hash = scryptSync(password, salt, KEY_LEN)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  try {
    const salt = Buffer.from(parts[1], 'hex')
    const expected = Buffer.from(parts[2], 'hex')
    if (salt.length === 0 || expected.length !== KEY_LEN) return false
    const actual = scryptSync(password, salt, KEY_LEN)
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

// Used to keep login timing roughly constant when the username does not exist.
export const DUMMY_PASSWORD_HASH = hashPassword('dummy-password-for-timing')
