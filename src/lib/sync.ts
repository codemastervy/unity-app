/**
 * Optional account sync. Last-write-wins by `updatedAt`.
 * Only ciphertext is uploaded for one-word / journal fields. Images never leave the device.
 */
import { decryptBytes, decryptString, encryptBytes, encryptString } from './crypto'
import { del, get, getAll, kvGet, put, putMany, writeAll, type DbWrite, type StoredEntry, type StoredFavourite, type StoredHealth, type StoredImage } from './db'
import { backend, type RemoteDoc, type WriteOp } from './backend'
import { adoptDataKey, KEY_NAME } from './keystore'
import { SECRET_KEYS } from './secretKv'

export const ENTRY_FIELDS = ['date', 'mood', 'stars', 'oneWordEnc', 'journalEnc', 'createdAt', 'updatedAt'] as const
export const HEALTH_FIELDS = ['sleepHrs', 'waterGlasses', 'exerciseMins', 'steps', 'energy', 'source', 'updatedAt'] as const

export function pick<T extends object, K extends keyof T>(o: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>
  for (const k of keys) out[k] = o[k]
  return out
}

export async function syncAll(uid: string): Promise<void> {
  await syncEntries(uid)
  await syncHealth(uid)
  await syncFavourites(uid)
}

/** What this device should upload: its own changes, except where another device has changed the same thing since. */
function toPush<T extends { dirty: boolean; updatedAt: number }>(local: T[], remote: Map<string, RemoteDoc>, id: (x: T) => string): T[] {
  return local.filter((x) => x.dirty && !(Number(remote.get(id(x))?.data.updatedAt ?? 0) > x.updatedAt))
}

async function syncEntries(uid: string) {
  const col = `users/${uid}/entries`
  const remote = new Map((await backend.listDocs(col)).map((d) => [d.id, d]))
  const mine = await getAll<StoredEntry>('entries')
  const push = toPush(mine, remote, (e) => e.id)
  await backend.commit(push.map((e): WriteOp => (e.deleted ? { type: 'delete', path: `${col}/${e.id}` } : { type: 'set', path: `${col}/${e.id}`, data: pick(e, ENTRY_FIELDS) })))
  // Mark pushed rows clean, unless they were edited again while we were uploading.
  const pushed = new Set(push.map((e) => e.id))
  for (const e of push) {
    const cur = await get<StoredEntry>('entries', e.id)
    if (!cur) continue
    if (cur.updatedAt !== e.updatedAt) await put<StoredEntry>('entries', { ...cur, synced: true })
    else if (e.deleted) await del('entries', e.id)
    else await put<StoredEntry>('entries', { ...cur, dirty: false, synced: true })
  }

  // Bring in what's newer on the account. Anything touched here since we started is left for next time.
  const before = new Map(mine.map((e) => [e.id, e.updatedAt]))
  const now = new Map((await getAll<StoredEntry>('entries')).map((e) => [e.id, e]))
  const writes: StoredEntry[] = []
  for (const d of remote.values()) {
    if (pushed.has(d.id)) continue
    const r = d.data as Pick<StoredEntry, (typeof ENTRY_FIELDS)[number]>
    const l = now.get(d.id)
    if (!l) {
      if (!before.has(d.id)) writes.push({ id: d.id, ...r, hasImage: false, dirty: false, synced: true, deleted: false })
    } else if (l.updatedAt === before.get(d.id) && r.updatedAt > l.updatedAt) {
      // a photo only survives if it's still on this device
      writes.push({ ...l, ...r, hasImage: !!(await get<StoredImage>('images', l.id)), deleted: false, dirty: false, synced: true })
    }
  }
  await putMany('entries', writes)
  for (const l of now.values()) {
    if (l.synced && !l.dirty && !pushed.has(l.id) && !remote.has(l.id)) {
      await del('entries', l.id)
      await del('images', l.id)
    }
  }
}

async function syncHealth(uid: string) {
  const col = `users/${uid}/health`
  const remote = new Map((await backend.listDocs(col)).map((d) => [d.id, d]))
  const push = toPush(await getAll<StoredHealth>('health'), remote, (h) => h.date)
  await backend.commit(push.map((h): WriteOp => ({ type: 'set', path: `${col}/${h.date}`, data: pick(h, HEALTH_FIELDS) })))
  for (const h of push) {
    const cur = await get<StoredHealth>('health', h.date)
    if (cur && cur.updatedAt === h.updatedAt) await put<StoredHealth>('health', { ...cur, dirty: false })
  }
  const map = new Map((await getAll<StoredHealth>('health')).map((h) => [h.date, h]))
  const writes: StoredHealth[] = []
  for (const d of remote.values()) {
    const r = d.data as Pick<StoredHealth, (typeof HEALTH_FIELDS)[number]>
    if (r.updatedAt > (map.get(d.id)?.updatedAt ?? -1)) writes.push({ date: d.id, ...r, dirty: false })
  }
  await putMany('health', writes)
}

async function syncFavourites(uid: string) {
  const col = `users/${uid}/favourites`
  const dirty = (await getAll<StoredFavourite>('favourites')).filter((f) => f.dirty)
  await backend.commit(dirty.map((f): WriteOp => (f.deleted ? { type: 'delete', path: `${col}/${f.id}` } : { type: 'set', path: `${col}/${f.id}`, data: { addedAt: f.addedAt } })))
  for (const f of dirty) {
    const cur = await get<StoredFavourite>('favourites', f.id)
    if (!cur || cur.addedAt !== f.addedAt || cur.deleted !== f.deleted) continue // tapped again meanwhile
    if (f.deleted) await del('favourites', f.id)
    else await put<StoredFavourite>('favourites', { ...f, dirty: false })
  }
  const remote = new Map((await backend.listDocs(col)).map((d) => [d.id, (d.data as { addedAt: number }).addedAt]))
  const now = await getAll<StoredFavourite>('favourites')
  const localIds = new Set(now.map((f) => f.id))
  for (const [id, addedAt] of remote) if (!localIds.has(id)) await put<StoredFavourite>('favourites', { id, addedAt, deleted: false, dirty: false })
  for (const f of now) if (!f.dirty && !remote.has(f.id)) await del('favourites', f.id)
}

/**
 * Moves everything on this device from one key to another (used when adopting the account key).
 * All of it is worked out first and then saved in one go together with the new key, so closing the
 * app halfway can't leave entries locked with a key that's gone. Anything the old key can't open is
 * left exactly as it was.
 */
export async function rekeyLocalData(oldKey: CryptoKey, newKey: CryptoKey): Promise<void> {
  const writes: DbWrite[] = [{ store: 'kv', value: newKey, key: KEY_NAME }]
  for (const e of await getAll<StoredEntry>('entries')) {
    if (e.deleted) continue
    try {
      const oneWordEnc = await encryptString(newKey, await decryptString(oldKey, e.oneWordEnc))
      const journalEnc = await encryptString(newKey, await decryptString(oldKey, e.journalEnc))
      writes.push({ store: 'entries', value: { ...e, oneWordEnc, journalEnc, dirty: true, updatedAt: Math.max(e.updatedAt, Date.now()) } })
    } catch {
      continue
    }
    const img = e.hasImage ? await get<StoredImage>('images', e.id) : undefined
    if (!img) continue
    try {
      const plain = await decryptBytes(oldKey, new Uint8Array(img.data))
      writes.push({ store: 'images', value: { ...img, data: (await encryptBytes(newKey, plain)).buffer } })
    } catch {
      /* leave the photo as it is */
    }
  }
  for (const k of SECRET_KEYS) {
    const raw = await kvGet<string>(`secret.${k}`)
    if (!raw) continue
    try {
      writes.push({ store: 'kv', value: await encryptString(newKey, await decryptString(oldKey, raw)), key: `secret.${k}` })
    } catch {
      /* leave it */
    }
  }
  await writeAll(writes)
  adoptDataKey(newKey)
}
