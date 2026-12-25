import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lockoutRemainingMs, makePin, tryPin } from './applock'
import { wipeAll } from './db'

beforeEach(async () => {
  await wipeAll()
})

describe('app lock', () => {
  it('unlocks with the right PIN only', async () => {
    const { hash, salt } = await makePin('2468')
    expect(await tryPin('0000', hash, salt)).toEqual({ ok: false, wait: 0 })
    expect(await tryPin('2468', hash, salt)).toEqual({ ok: true, wait: 0 })
  })

  it('makes even the right PIN wait after five wrong ones, whatever the screen shows', async () => {
    const { hash, salt } = await makePin('2468')
    for (let i = 0; i < 4; i++) expect((await tryPin('0000', hash, salt)).wait).toBe(0)
    expect((await tryPin('0000', hash, salt)).wait).toBeGreaterThan(29_000)
    const early = await tryPin('2468', hash, salt)
    expect(early.ok).toBe(false)
    expect(early.wait).toBeGreaterThan(29_000)

    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31_000)
    expect((await tryPin('2468', hash, salt)).ok).toBe(true)
    expect(await lockoutRemainingMs()).toBe(0)
    vi.restoreAllMocks()
  })
})
