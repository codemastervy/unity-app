/** NZ Privacy Act 2020 user rights: export everything, delete everything. */
import { getAll, wipeAll, type StoredFavourite, type StoredHealth } from './db'
import { getEntry, listEntries } from './entries'
import { deleteDataKey } from './keystore'
import { loadSettings } from './settings'

export async function buildExport() {
  const settings = await loadSettings()
  const list = await listEntries()
  const entries = []
  for (const e of list) {
    const full = await getEntry(e.id)
    if (full) entries.push({ date: full.date, mood: full.mood, stars: full.stars, oneWord: full.oneWord, journal: full.journal, createdAt: new Date(full.createdAt).toISOString(), updatedAt: new Date(full.updatedAt).toISOString() })
  }
  const health = (await getAll<StoredHealth>('health')).map((h) => ({ date: h.date, sleepHrs: h.sleepHrs, waterGlasses: h.waterGlasses, exerciseMins: h.exerciseMins, steps: h.steps, energy: h.energy, source: h.source }))
  const favourites = (await getAll<StoredFavourite>('favourites')).filter((f) => !f.deleted).map((f) => f.id)
  return {
    app: 'Unity',
    exportedAt: new Date().toISOString(),
    note: 'Photos stay on your device and are not included in this export.',
    profile: { nickname: settings.nickname },
    settings: { theme: settings.theme, textScale: settings.textScale },
    entries,
    health,
    favouriteAffirmations: favourites,
  }
}

export async function downloadExport(): Promise<void> {
  const data = JSON.stringify(await buildExport(), null, 2)
  const filename = `unity-export-${new Date().toISOString().slice(0, 10)}.json`
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** Wipes all on-device data and keys. */
/** `keepAccounts` leaves the demo's pretend accounts, which stand in for the ones on a real server. */
export async function wipeLocalData({ keepAccounts = false } = {}): Promise<void> {
  await deleteDataKey().catch(() => undefined)
  await wipeAll()
  try {
    // Only Unity's own: other sites can share this address (they do on GitHub Pages).
    for (const st of [localStorage, sessionStorage]) {
      const keys = Array.from({ length: st.length }, (_, i) => st.key(i)!)
      for (const k of keys) if (/^(unity|firebase)/.test(k) && !(keepAccounts && k === 'unity-demo-auth')) st.removeItem(k)
    }
  } catch {
    /* ignore */
  }
  if ('caches' in globalThis) {
    const mine = new URL(import.meta.env.BASE_URL, location.href).href
    for (const k of await caches.keys()) if (k.endsWith(mine)) await caches.delete(k)
  }
}
