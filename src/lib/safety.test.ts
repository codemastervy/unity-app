import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HELP_NOW_IDS, helpNow, isOpen, SEED_RESOURCES } from '../data/resources'
import { resolveStatus, setupPassphrase, startFresh, unlockWithPassphrase } from './account'
import { backend } from './backend'
import { makeBackup, restoreBackup } from './backup'
import { encryptString, generateDataKey } from './crypto'
import { wipeLocalData } from './dataExport'
import { get, getAll, put, wipeAll, type StoredEntry, type StoredFavourite, type StoredHealth } from './db'
import { clearDraft, loadDraft, saveDraft } from './draft'
import { setFavourite } from './content'
import { deleteEntry, getEntry, getEntryImageUrl, listEntries, saveEntry, searchEntries } from './entries'
import { saveHealth } from './health'
import { healthAverages, lookBack, sleepNote } from './insights'
import { _resetKeyCacheForTests, getDataKey, setDataKey } from './keystore'
import { cleanPlan, isPhone, loadPlan, savePlan } from './plan'
import { reminderIcs } from './reminder'
import { DEFAULT_SETTINGS } from './settings'
import { rekeyLocalData, syncAll } from './sync'

const base = { date: '2026-11-13', mood: 'good' as const, stars: 4, oneWord: 'Sunny', journal: 'At the beach with whānau' }
const plan = { signs: 'quiet', helps: 'music', reasons: '', people: [{ name: 'Aunty', phone: '021 555 0100' }] }

/** Like picking up a different phone: this device forgets everything, the account doesn't. */
async function newDevice() {
  await wipeAll()
  _resetKeyCacheForTests()
}
async function signUp(email: string) {
  await backend.signUp(email, 'password123')
  await backend.reloadVerified()
  return (await backend.currentUser())!
}
beforeEach(async () => {
  vi.useRealTimers()
  await newDevice()
  localStorage.clear()
  sessionStorage.clear()
})

describe('helpline hours', () => {
  const nz = (iso: string) => new Date(iso) // given with NZ's own offset
  it('never sends anyone to a line that’s closed first', () => {
    const night = helpNow(SEED_RESOURCES, nz('2026-12-24T03:00:00+13:00')).map((r) => r.id)
    expect(night).toEqual(['1737', 'youthline', 'depression', 'samaritans', 'suicide-crisis', 'lifeline'])
    expect(helpNow(SEED_RESOURCES, nz('2026-12-24T12:00:00+13:00')).map((r) => r.id)).toEqual(HELP_NOW_IDS)
  })
  it('goes by New Zealand time, in summer and winter', () => {
    const l = SEED_RESOURCES.find((r) => r.id === 'lifeline')!
    expect(isOpen(l, nz('2026-12-24T06:59:00+13:00'))).toBe(false)
    expect(isOpen(l, nz('2026-12-24T07:00:00+13:00'))).toBe(true)
    expect(isOpen(l, nz('2026-07-01T23:59:00+12:00'))).toBe(true)
    expect(isOpen(l, nz('2026-07-01T00:00:00+12:00'))).toBe(false)
  })
})

describe('changing to the account key', () => {
  it('moves entries, photos, drafts and the plan together', async () => {
    const id = await saveEntry({ ...base, image: new Blob(['pic'], { type: 'image/png' }) })
    await savePlan(plan)
    const next = await generateDataKey()
    await rekeyLocalData(await getDataKey(), next)
    _resetKeyCacheForTests() // as if the app was closed straight afterwards
    expect((await getEntry(id))?.journal).toBe(base.journal)
    expect(await getEntryImageUrl(id)).toMatch(/^blob:/)
    expect(await loadPlan()).toEqual(plan)
  })
  it('isn’t stopped by an entry that can’t be opened, and leaves it alone', async () => {
    const ok = await saveEntry(base)
    const bad = await saveEntry(base)
    const lost = await encryptString(await generateDataKey(), 'lost')
    await put('entries', { ...(await get<StoredEntry>('entries', bad))!, oneWordEnc: lost })
    await rekeyLocalData(await getDataKey(), await generateDataKey())
    expect((await getEntry(ok))?.oneWord).toBe('Sunny')
    expect((await get<StoredEntry>('entries', bad))?.oneWordEnc).toBe(lost)
  })
  it('won’t save over words it couldn’t open', async () => {
    const id = await saveEntry(base)
    await setDataKey(await generateDataKey())
    expect(await getEntry(id)).toMatchObject({ unreadable: true })
    await expect(saveEntry({ ...base, oneWord: 'Locked entry' }, id)).rejects.toThrow(/can’t be opened/)
  })
})

describe('sync between devices', () => {
  it('unlocks on a new device, and keeps the newest of two changes', async () => {
    const me = await signUp('a@example.com')
    await setupPassphrase(me.uid, 'long passphrase', DEFAULT_SETTINGS)
    const id = await saveEntry(base)
    await syncAll(me.uid)
    // this phone edits it offline, then another device edits it later
    await saveEntry({ ...base, oneWord: 'Older' }, id)
    const [row] = await backend.listDocs(`users/${me.uid}/entries`)
    const theirs = { ...row.data, oneWordEnc: await encryptString(await getDataKey(), 'Newer'), updatedAt: Date.now() + 1000 }
    await backend.setDoc(`users/${me.uid}/entries/${id}`, theirs)
    await syncAll(me.uid)
    expect((await getEntry(id))?.oneWord).toBe('Newer')

    await newDevice()
    expect(await resolveStatus(me)).toBe('needs-unlock')
    await unlockWithPassphrase(me.uid, 'long passphrase')
    await syncAll(me.uid)
    expect((await getEntry(id))?.oneWord).toBe('Newer')
    await deleteEntry(id)
    await syncAll(me.uid)
    expect(await backend.listDocs(`users/${me.uid}/entries`)).toEqual([])
  })
  it('keeps a heart tapped while the last one was uploading', async () => {
    const me = await signUp('b@example.com')
    await setFavourite('x', true)
    const going = syncAll(me.uid)
    await new Promise((r) => setTimeout(r, 300))
    await setFavourite('x', false)
    await going
    expect((await getAll<StoredFavourite>('favourites')).filter((f) => !f.deleted)).toEqual([])
  })
  it('doesn’t put one person’s journal into another’s account', async () => {
    const a = await signUp('c@example.com')
    await setupPassphrase(a.uid, 'long passphrase', DEFAULT_SETTINGS)
    await saveEntry(base)
    await backend.signOut()
    const b = await signUp('d@example.com')
    expect(await resolveStatus(b)).toBe('other-account')
    await startFresh()
    expect(await listEntries()).toEqual([])
    expect(await resolveStatus(b)).toBe('needs-setup')
  })
})

describe('unfinished entries', () => {
  it('come back for the right entry only, and are encrypted', async () => {
    const d = { id: null, date: '2026-11-13', mood: '' as const, stars: 0, oneWord: '', journal: 'half a thou' }
    await saveDraft(d)
    expect(await loadDraft(null)).toEqual(d)
    expect(await loadDraft('other')).toBeNull()
    expect(JSON.stringify(await getAll('kv'))).not.toContain('half')
    await clearDraft()
    expect(await loadDraft(null)).toBeNull()
  })
})

describe('backup file', () => {
  it('brings everything back on another device, photos included', async () => {
    const id = await saveEntry({ ...base, image: new Blob(['pic'], { type: 'image/png' }) })
    await saveHealth('2026-11-13', { sleepHrs: 8 })
    await setFavourite('x', true)
    await savePlan(plan)
    const { file } = await makeBackup('long passphrase', 1000)
    expect(file).not.toContain('Sunny')
    expect(file).not.toContain('Aunty')
    await newDevice()
    await expect(restoreBackup(file, 'wrong passphrase')).rejects.toThrow(/doesn’t match/)
    expect(await restoreBackup(file, 'long passphrase')).toEqual({ added: 1, updated: 0 })
    expect(await getEntry(id)).toMatchObject({ ...base, hasImage: true })
    expect((await get<StoredHealth>('health', '2026-11-13'))?.sleepHrs).toBe(8)
    expect(await loadPlan()).toEqual(plan)
    expect(await restoreBackup(file, 'long passphrase')).toEqual({ added: 0, updated: 0 })
  })
  it('never replaces something newer', async () => {
    const id = await saveEntry(base)
    const { file } = await makeBackup('long passphrase', 1000)
    await new Promise((r) => setTimeout(r, 5))
    await saveEntry({ ...base, oneWord: 'Edited' }, id)
    await restoreBackup(file, 'long passphrase')
    expect((await getEntry(id))?.oneWord).toBe('Edited')
  })
  it('skips entries whose id could never sync', async () => {
    const id = await saveEntry(base)
    const row = (await get<StoredEntry>('entries', id))!
    for (const bad of ['a/b', '..', 'x'.repeat(65)]) await put('entries', { ...row, id: bad })
    const { file } = await makeBackup('long passphrase', 1000)
    await newDevice()
    expect(await restoreBackup(file, 'long passphrase')).toEqual({ added: 1, updated: 0 })
    expect((await getAll<StoredEntry>('entries')).map((e) => e.id)).toEqual([id])
  })
  it('refuses other files', async () => {
    for (const f of ['nope', '{}', '[]', 'null', '{"app":"Unity backup","version":1,"data":"x","key":{"salt":"","wrapped":"","iter":99999999}}']) await expect(restoreBackup(f, 'long passphrase')).rejects.toThrow(/isn’t a Unity backup/)
  })
})

describe('support plan', () => {
  it('only keeps numbers that can be called', () => {
    expect(['021 555 0100', '+64 21 555 0100', '111'].every(isPhone)).toBe(true)
    expect(['', 'mum', 'javascript:1', '---'].some(isPhone)).toBe(false)
    expect(cleanPlan({ people: [{ name: 'A', phone: 'x' }, { name: 'B', phone: '1737' }, null], helps: 5 })).toEqual({ signs: '', helps: '', reasons: '', people: [{ name: 'B', phone: '1737' }] })
  })
})

describe('entries', () => {
  it('searches the journal, with or without macrons', async () => {
    const id = await saveEntry(base)
    await saveEntry({ ...base, journal: '', oneWord: 'Rain' })
    expect([...(await searchEntries('whanau'))]).toEqual([id])
    expect((await searchEntries('RAIN')).size).toBe(1)
  })
  it('refuses days that haven’t happened', async () => {
    await expect(saveEntry({ ...base, date: '2999-01-01' })).rejects.toThrow(/hasn’t happened/)
    expect(await listEntries()).toEqual([])
  })
})

describe('gentle patterns', () => {
  const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`
  const e = (n: number, mood: string) => ({ id: String(n), date: day(n), mood, stars: 3, updatedAt: n })
  it('only mentions sleep when it’s a clear, kind thing to say', () => {
    const entries = Array.from({ length: 12 }, (_, i) => e(i + 1, i < 6 ? 'great' : 'meh'))
    const sleep = (good: number, bad: number) => entries.map((x, i) => ({ date: x.date, sleepHrs: i < 6 ? good : bad }))
    expect(sleepNote(entries, sleep(9, 5))).toMatch(/brighter/)
    expect(sleepNote(entries, sleep(5, 9))).toBeNull()
    expect(sleepNote(entries.slice(3, 9), sleep(9, 5))).toBeNull()
  })
  it('looks back, but not at a rough day', () => {
    expect(lookBack([e(13, 'good')], '2026-12-13')?.when).toBe('A month ago today')
    expect(lookBack([e(13, 'good')], '2027-11-13')?.when).toBe('A year ago today')
    expect(lookBack([e(13, 'sad')], '2026-12-13')).toBeNull()
    expect(lookBack([e(30, 'good')], '2026-12-31')).toBeNull()
  })
  it('averages only the days that were logged', () => {
    const r = (n: number, sleepHrs: number | null) => ({ date: day(n), sleepHrs, waterGlasses: null, exerciseMins: 30 })
    expect(healthAverages([r(1, 2), r(12, 8), r(13, 6), r(14, null)], 7, day(14))).toEqual({ sleepHrs: 7, waterGlasses: null, exerciseMins: 30 })
  })
})

describe('reminder', () => {
  it('starts at the next time it comes round and gives nothing away', () => {
    const ics = reminderIcs(20, 5, new Date(2026, 11, 24, 21, 0))
    expect(ics).toContain('DTSTART:20261225T200500')
    expect(ics).toContain('SUMMARY:Check in')
    expect(ics.split('\r\n').filter((l) => !/^(PRODID|UID)/.test(l)).join()).not.toMatch(/unity|mental/i)
  })
})

describe('deleting everything', () => {
  it('leaves other apps on the same address alone', async () => {
    const gone: string[] = []
    vi.stubGlobal('location', { href: 'https://codemastervy.github.io/unity-app/settings' })
    vi.stubEnv('BASE_URL', '/unity-app/')
    const caches = ['workbox-precache-v2-https://codemastervy.github.io/unity-app/', 'workbox-precache-v2-https://codemastervy.github.io/bills/', 'split-v1']
    vi.stubGlobal('caches', { keys: async () => caches, delete: async (k: string) => gone.push(k) })
    localStorage.setItem('bills.v1', 'mine')
    localStorage.setItem('unity-demo-auth', '{}')
    await wipeLocalData()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    expect(localStorage.getItem('bills.v1')).toBe('mine')
    expect(localStorage.getItem('unity-demo-auth')).toBeNull()
    expect(gone).toEqual([caches[0]])
  })
})

describe('sign out when I close Unity (demo)', () => {
  it('stays signed in until then', async () => {
    const me = await signUp('e@example.com')
    await backend.setSessionOnly(true)
    expect((await backend.currentUser())?.uid).toBe(me.uid)
    sessionStorage.clear() // closing the browser
    expect(await backend.currentUser()).toBeNull()
    await backend.setSessionOnly(false)
  })
})
