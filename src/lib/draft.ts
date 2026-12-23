/** What you were writing, kept (encrypted) until it's saved or thrown away, so a phone call or a flat battery can't lose it. */
import { secretDel, secretGet, secretSet } from './secretKv'
import type { MoodId } from './moods'

export interface Draft {
  /** The entry being edited, or null for a new one. */
  id: string | null
  date: string
  mood: MoodId | ''
  stars: number
  oneWord: string
  journal: string
}

const MAX_AGE = 14 * 86_400_000

export const isEmptyDraft = (d: Draft) => !d.oneWord.trim() && !d.journal.trim()

export async function saveDraft(d: Draft): Promise<void> {
  if (isEmptyDraft(d)) return
  await secretSet('draft', { ...d, at: Date.now() })
}

export async function loadDraft(id: string | null): Promise<Draft | null> {
  const d = await secretGet<Draft & { at: number }>('draft')
  if (!d || d.id !== id || Date.now() - d.at > MAX_AGE) return null
  return { id: d.id, date: d.date, mood: d.mood, stars: d.stars, oneWord: d.oneWord, journal: d.journal }
}

export const clearDraft = () => secretDel('draft')
