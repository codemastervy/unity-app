/** App lock: PIN with brute-force protection. */
import { constantTimeEqual, hashPin } from './crypto'
import { kvGet, kvSet } from './db'

export const PIN_RE = /^\d{4,6}$/

export async function makePin(pin: string) {
  if (!PIN_RE.test(pin)) throw new Error('PIN must be 4–6 digits.')
  return hashPin(pin)
}

export async function checkPin(pin: string, hash: string, salt: string): Promise<boolean> {
  const { hash: h } = await hashPin(pin, salt)
  return constantTimeEqual(h, hash)
}

// Brute-force protection: escalating wait after 5 wrong attempts.
const MAX_WAIT = 30 * 60_000
const ATTEMPTS_KEY = 'lock.attempts'
interface Attempts {
  count: number
  until: number
}

export async function lockoutRemainingMs(): Promise<number> {
  const a = (await kvGet<Attempts>(ATTEMPTS_KEY)) ?? { count: 0, until: 0 }
  // capped, so putting the clock back can't lock someone out for years
  return Math.min(MAX_WAIT, Math.max(0, a.until - Date.now()))
}

export async function recordAttempt(ok: boolean): Promise<void> {
  if (ok) return kvSet<Attempts>(ATTEMPTS_KEY, { count: 0, until: 0 })
  const a = (await kvGet<Attempts>(ATTEMPTS_KEY)) ?? { count: 0, until: 0 }
  const count = a.count + 1
  const wait = count >= 5 ? Math.min(30_000 * 2 ** (count - 5), MAX_WAIT) : 0
  await kvSet<Attempts>(ATTEMPTS_KEY, { count, until: Date.now() + wait })
}

/** One try at the lock screen. The stored wait is read again each time, so reloading the page can't skip it. */
export async function tryPin(pin: string, hash: string, salt: string): Promise<{ ok: boolean; wait: number }> {
  const wait = await lockoutRemainingMs()
  if (wait > 0) return { ok: false, wait }
  const ok = await checkPin(pin, hash, salt)
  await recordAttempt(ok)
  return { ok, wait: ok ? 0 : await lockoutRemainingMs() }
}
