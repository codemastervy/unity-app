import { Calendar, ImagePlus, Lightbulb, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Page } from '../components/Layout'
import { Button, Field, inputClass, Notice, Sheet, Stars } from '../components/ui'
import { PROMPTS } from '../data/prompts'
import { clearDraft, isEmptyDraft, loadDraft, saveDraft, type Draft } from '../lib/draft'
import { isValidISODate, todayISO } from '../lib/dates'
import { getEntry, getEntryImageUrl, LIMITS, prepareImage, saveEntry } from '../lib/entries'
import { MOODS, type MoodId } from '../lib/moods'
import { useApp } from '../state/AppContext'

/** The parts of an entry that count as "changed". */
const words = (d: Draft) => JSON.stringify([d.date, d.mood, d.stars, d.oneWord, d.journal])

export function JournalForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { refreshData, requestSync } = useApp()
  const initialDate = params.get('date')
  const [journal, setJournal] = useState('')
  const [oneWord, setOneWord] = useState('')
  const [date, setDate] = useState(initialDate && isValidISODate(initialDate) && initialDate <= todayISO() ? initialDate : todayISO())
  const initialMood = params.get('mood')
  const [mood, setMood] = useState<MoodId | ''>(MOODS.some((m) => m.id === initialMood) ? (initialMood as MoodId) : '')
  const [stars, setStars] = useState(0)
  const [image, setImage] = useState<Blob | null | undefined>(undefined)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [restored, setRestored] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [prompt, setPrompt] = useState('')
  const draftId = id ?? null
  const draft: Draft = { id: draftId, date, mood, stars, oneWord, journal }
  const latest = useRef(draft)
  useLayoutEffect(() => {
    latest.current = draft
  })
  /** How the form started out. Null until it's loaded; "done" once saved or thrown away. */
  const start = useRef<string | null>(null)
  const changed = () => start.current !== null && start.current !== 'done' && start.current !== words(latest.current)

  const use = (d: Draft) => {
    setJournal(d.journal)
    setOneWord(d.oneWord)
    setDate(d.date)
    setMood(d.mood)
    setStars(d.stars)
    setRestored(true)
  }
  // Keep what's being written: shortly after each pause, when Unity goes to the background, and on leaving.
  useEffect(() => {
    if (!changed()) return
    const t = setTimeout(() => {
      if (changed()) void saveDraft(latest.current).catch(() => undefined)
    }, 700)
    return () => clearTimeout(t)
  }, [journal, oneWord, date, mood, stars])
  useEffect(() => {
    const keep = () => {
      if (changed()) void saveDraft(latest.current).catch(() => undefined)
    }
    document.addEventListener('visibilitychange', keep)
    return () => {
      document.removeEventListener('visibilitychange', keep)
      keep()
    }
  }, [])
  useEffect(() => {
    if (id) return
    start.current = words(latest.current)
    void loadDraft(null).then((d) => d && !isEmptyDraft(d) && isEmptyDraft(latest.current) && use(d))
  }, [id])

  useEffect(() => {
    if (!id) return
    let url: string | null = null
    ;(async () => {
      const e = await getEntry(id)
      if (!e || e.unreadable) return navigate('/entries', { replace: true })
      setJournal(e.journal)
      setOneWord(e.oneWord)
      setDate(e.date)
      setMood(e.mood)
      setStars(e.stars)
      start.current = words({ id, date: e.date, mood: e.mood, stars: e.stars, oneWord: e.oneWord, journal: e.journal })
      const d = await loadDraft(id)
      if (d) use(d)
      if (e.hasImage) {
        url = await getEntryImageUrl(e.id).catch(() => null)
        setPreview(url)
      }
    })()
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, navigate])

  const canSubmit = oneWord.trim().length > 0 && !!mood && isValidISODate(date) && !saving

  async function onPickImage(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Please pick an image file.')
    setError('')
    let blob: Blob
    try {
      blob = await prepareImage(file)
    } catch {
      return setError('That picture can’t be opened here. Try a JPEG or PNG.')
    }
    setImage(blob)
    if (preview) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(blob))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit || !mood) return
    setSaving(true)
    setError('')
    try {
      const savedId = await saveEntry({ date, mood, stars, oneWord, journal, image }, id)
      start.current = 'done'
      await clearDraft()
      await refreshData()
      requestSync()
      navigate(`/entries/${savedId}`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save. Please try again.')
      setSaving(false)
    }
  }

  return (
    <Page title={id ? 'Edit your entry' : 'Add to your journal'} subtitle={id ? undefined : 'Only you can read this. It’s locked on your device.'} back>
      {restored && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 rounded-2xl bg-cream-t px-4 py-2 text-sm text-ink" role="status">
          <span>We kept what you were writing.</span>
          <button
            type="button"
            className="min-h-11 font-semibold text-accent"
            onClick={async () => {
              await clearDraft()
              setRestored(false)
              if (start.current) {
                const [d, m, s, w, j] = JSON.parse(start.current) as [string, MoodId | '', number, string, string]
                setDate(d)
                setMood(m)
                setStars(s)
                setOneWord(w)
                setJournal(j)
              }
            }}
          >
            {id ? 'Go back to the saved one' : 'Start again'}
          </button>
        </div>
      )}
      <form onSubmit={onSubmit} noValidate className="space-y-1">
        <Field label="Scribble pad. Type away here:" htmlFor="journal">
          <textarea id="journal" value={journal} onChange={(e) => setJournal(e.target.value)} maxLength={LIMITS.journal} rows={7} className={`${inputClass} resize-y`} placeholder={prompt || 'Whatever’s on your mind…'} aria-describedby={prompt ? 'prompt' : undefined} />
          <button
            type="button"
            onClick={() => setPrompt((p) => PROMPTS[(PROMPTS.indexOf(p) + 1 + (p ? 0 : Math.floor(Math.random() * PROMPTS.length))) % PROMPTS.length])}
            className="mt-1 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent"
          >
            <Lightbulb size={16} aria-hidden /> {prompt ? 'Another idea' : 'Not sure what to write?'}
          </button>
          {prompt && (
            <p id="prompt" className="text-ink" aria-live="polite">
              {prompt}
            </p>
          )}
        </Field>

        <Field label="One word to remember today:" hint="Required" htmlFor="oneword">
          <input id="oneword" value={oneWord} onChange={(e) => setOneWord(e.target.value)} maxLength={LIMITS.oneWord} required aria-required className={inputClass} autoComplete="off" />
        </Field>

        <Field label="Date" htmlFor="date">
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-2" size={20} aria-hidden />
            <input id="date" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value || todayISO())} className={`${inputClass} pl-11`} />
          </div>
        </Field>

        <fieldset className="mb-5">
          <div className="mb-2 flex items-baseline justify-between">
            <legend className="font-semibold text-ink">Pick an emoji that describes today</legend>
            <span className="text-sm text-ink-2">Required</span>
          </div>
          <div role="radiogroup" aria-label="Mood" className="grid grid-cols-4 gap-2">
            {MOODS.map((m) => {
              const on = mood === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setMood(m.id)}
                  className={`flex flex-col items-center gap-1 rounded-2xl py-3 transition active:scale-95 ${on ? 'shadow-soft ring-[3px] ring-[var(--accent-ink)]' : 'bg-surface-2'}`}
                  style={on ? { background: m.color } : undefined}
                >
                  <span className="text-3xl" aria-hidden>
                    {m.emoji}
                  </span>
                  <span className={`text-xs font-semibold ${on ? 'text-[#2b1d14]' : 'text-ink'}`}>{m.label}</span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-2">
          <span className="font-semibold text-ink" id="rate-label">
            Rate today
          </span>
          <Stars value={stars} onChange={setStars} />
        </div>

        <Field label="Pick an image" hint="Stays on this device" htmlFor="image">
          {preview ? (
            <div className="relative">
              <img src={preview} alt="Your chosen image" className="max-h-64 w-full rounded-xl object-cover" />
              <button type="button" onClick={() => { setImage(null); setPreview(null) }} className="absolute top-2 right-2 flex min-h-11 items-center gap-1 rounded-full bg-black/70 px-3 text-sm text-white">
                <Trash2 size={16} aria-hidden /> Remove
              </button>
            </div>
          ) : (
            <label htmlFor="image" className={`${inputClass} flex cursor-pointer items-center gap-3 text-ink-2`}>
              <ImagePlus size={20} aria-hidden /> Choose an image…
            </label>
          )}
          <input id="image" type="file" accept="image/*" className="sr-only" onChange={(e) => {
              void onPickImage(e.target.files?.[0])
              e.target.value = '' // so the same picture can be picked again after removing it
            }} />
        </Field>

        {error && <Notice tone="error">{error}</Notice>}

        <div className="sticky bottom-24 z-10 mt-6 grid grid-cols-2 gap-3 rounded-[24px] bg-[var(--bg)]/90 p-2 backdrop-blur-xl">
          <Button type="button" variant="secondary" onClick={() => (changed() || restored ? setLeaving(true) : navigate(-1))}>
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            {saving ? 'Saving…' : 'Submit'}
          </Button>
        </div>
        {!canSubmit && !saving && <p className="text-center text-sm text-ink-2">Add one word and pick an emoji to submit.</p>}
      </form>
      <Sheet open={leaving} onClose={() => setLeaving(false)} title="Finish this later?">
        <p className="mb-4 text-ink-2">Unity can keep what you’ve written for two weeks, locked on this device. Photos aren’t kept.</p>
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="secondary"
            onClick={async () => {
              start.current = 'done'
              await clearDraft()
              navigate(-1)
            }}
          >
            Throw it away
          </Button>
          <Button onClick={() => navigate(-1)}>Keep it</Button>
        </div>
      </Sheet>
    </Page>
  )
}
