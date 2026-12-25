/**
 * A backup file for people without an account: everything, photos included, locked with a
 * passphrase. Restoring adds to what's on the device and never replaces something newer.
 */
import { decryptBytes, decryptString, encryptBytes, encryptString, fromBase64, generateDataKey, toBase64, unwrapDataKey, wrapDataKey, type KeyWrap } from './crypto'
import { isValidISODate } from './dates'
import { get, getAll, writeAll, type DbWrite, type StoredEntry, type StoredFavourite, type StoredHealth, type StoredImage } from './db'
import { clampHealth, emptyHealth, type HealthField } from './health'
import { getDataKey } from './keystore'
import { getMood } from './moods'
import { cleanPlan, hasPlan, loadPlan, savePlan, type Plan } from './plan'

export const BACKUP_MIN = 8
/** What the account accepts as an entry's id: anything else would stop the whole journal from syncing. */
const ENTRY_ID = /^[\w-]{1,64}$/

interface PlainEntry {
  id: string
  date: string
  mood: string
  stars: number
  oneWord: string
  journal: string
  createdAt: number
  updatedAt: number
  image?: { type: string; data: string }
}
interface Plain {
  entries: PlainEntry[]
  health: StoredHealth[]
  favourites: string[]
  plan: Plan
}
interface BackupFile {
  app: 'Unity backup'
  version: 1
  createdAt: string
  key: KeyWrap
  data: string
}

export async function makeBackup(passphrase: string, iterations?: number): Promise<{ file: string; skipped: number }> {
  if (passphrase.length < BACKUP_MIN) throw new Error(`Use at least ${BACKUP_MIN} characters.`)
  const key = await getDataKey()
  const entries: PlainEntry[] = []
  let skipped = 0
  for (const e of await getAll<StoredEntry>('entries')) {
    if (e.deleted) continue
    try {
      const { id, date, mood, stars, createdAt, updatedAt } = e
      const out: PlainEntry = { id, date, mood, stars, createdAt, updatedAt, oneWord: await decryptString(key, e.oneWordEnc), journal: await decryptString(key, e.journalEnc) }
      const img = e.hasImage ? await get<StoredImage>('images', id) : undefined
      if (img) out.image = { type: img.type, data: toBase64(await decryptBytes(key, new Uint8Array(img.data))) }
      entries.push(out)
    } catch {
      skipped++
    }
  }
  const plain: Plain = { entries, health: await getAll<StoredHealth>('health'), favourites: (await getAll<StoredFavourite>('favourites')).filter((f) => !f.deleted).map((f) => f.id), plan: await loadPlan() }
  const fileKey = await generateDataKey()
  const file: BackupFile = { app: 'Unity backup', version: 1, createdAt: new Date().toISOString(), key: await wrapDataKey(fileKey, passphrase, iterations), data: await encryptString(fileKey, JSON.stringify(plain)) }
  return { file: JSON.stringify(file), skipped }
}

export async function restoreBackup(text: string, passphrase: string): Promise<{ added: number; updated: number }> {
  let f: Partial<BackupFile>
  try {
    f = JSON.parse(text) as Partial<BackupFile>
  } catch {
    throw new Error('That isn’t a Unity backup file.')
  }
  const k = f?.key
  if (f?.app !== 'Unity backup' || typeof f.data !== 'string' || typeof k?.salt !== 'string' || typeof k.wrapped !== 'string' || !Number.isInteger(k.iter) || k.iter < 1 || k.iter > 5_000_000) throw new Error('That isn’t a Unity backup file.')
  if (f.version !== 1) throw new Error('That backup was made by a newer version of Unity.')
  let plain: Partial<Plain>
  try {
    plain = JSON.parse(await decryptString(await unwrapDataKey(k, passphrase), f.data)) as Partial<Plain>
  } catch {
    throw new Error('That passphrase doesn’t match this backup.')
  }

  const key = await getDataKey()
  const writes: DbWrite[] = []
  let added = 0
  let updated = 0
  for (const e of Array.isArray(plain.entries) ? plain.entries : []) {
    if (typeof e?.id !== 'string' || !ENTRY_ID.test(e.id) || !isValidISODate(String(e.date)) || !getMood(e.mood) || typeof e.oneWord !== 'string' || typeof e.journal !== 'string' || !Number.isFinite(e.createdAt) || !Number.isFinite(e.updatedAt)) continue
    const cur = await get<StoredEntry>('entries', e.id)
    if (cur && !cur.deleted && cur.updatedAt >= e.updatedAt) continue
    if (cur && !cur.deleted) updated++
    else added++
    const image = e.image && typeof e.image.data === 'string' && /^image\/[\w.+-]+$/.test(String(e.image.type)) ? e.image : null
    if (image) writes.push({ store: 'images', value: { id: e.id, type: image.type, data: (await encryptBytes(key, fromBase64(image.data))).buffer } satisfies StoredImage })
    const row: StoredEntry = {
      id: e.id,
      date: e.date,
      mood: e.mood as StoredEntry['mood'],
      stars: Math.min(5, Math.max(0, Math.round(Number(e.stars) || 0))),
      oneWordEnc: await encryptString(key, e.oneWord),
      journalEnc: await encryptString(key, e.journal),
      hasImage: !!image || (cur?.hasImage ?? false),
      createdAt: e.createdAt,
      // it has to look new, or a synced account would take it for something already deleted
      updatedAt: Date.now(),
      dirty: true,
      synced: cur?.synced ?? false,
      deleted: false,
    }
    writes.push({ store: 'entries', value: row })
  }
  for (const h of Array.isArray(plain.health) ? plain.health : []) {
    if (!isValidISODate(String(h?.date)) || (await get('health', h.date))) continue
    const row = { ...emptyHealth(h.date), updatedAt: Date.now(), dirty: true }
    for (const x of ['sleepHrs', 'waterGlasses', 'exerciseMins', 'steps', 'energy'] as HealthField[]) row[x] = clampHealth(x, typeof h[x] === 'number' ? h[x] : null)
    writes.push({ store: 'health', value: row })
  }
  for (const id of Array.isArray(plain.favourites) ? plain.favourites : [])
    if (typeof id === 'string' && id.length <= 64) writes.push({ store: 'favourites', value: { id, addedAt: Date.now(), deleted: false, dirty: true } satisfies StoredFavourite })
  await writeAll(writes)
  if (!hasPlan(await loadPlan())) await savePlan(cleanPlan(plain.plan))
  return { added, updated }
}
