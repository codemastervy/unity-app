import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatLong, todayISO, yearGrid } from '../lib/dates'
import type { Entry } from '../lib/entries'
import { latestByDate } from '../lib/insights'
import { getMood, MOODS } from '../lib/moods'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A year at a glance: one small square a day, in the mood's colour. */
export function YearView({ entries }: { entries: Entry[] }) {
  const now = Number(todayISO().slice(0, 4))
  const [year, setYear] = useState(now)
  const byDate = useMemo(() => latestByDate(entries), [entries])
  const first = Math.min(now, ...entries.map((e) => Number(e.date.slice(0, 4))))
  const days = [...byDate.values()].filter((e) => e.date.startsWith(`${year}-`))
  const summary = MOODS.map((m) => [m.label, days.filter((e) => e.mood === m.id).length] as const).filter(([, n]) => n)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setYear(year - 1)} disabled={year <= first} aria-label="Previous year" className="grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-ink disabled:opacity-30">
          <ChevronLeft size={20} aria-hidden />
        </button>
        <p className="font-display text-lg font-bold text-ink" aria-live="polite">
          {year} · {days.length} day{days.length === 1 ? '' : 's'}
        </p>
        <button onClick={() => setYear(year + 1)} disabled={year >= now} aria-label="Next year" className="grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-ink disabled:opacity-30">
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>
      <p className="sr-only">{summary.length ? `Moods in ${year}: ${summary.map(([l, n]) => `${l} ${n}`).join(', ')}.` : `Nothing logged in ${year}.`}</p>
      <div aria-hidden className="space-y-[3px]">
        {yearGrid(year).map((row, m) => (
          <div key={m} className="flex items-center gap-1">
            <span className="w-8 shrink-0 text-[0.65rem] text-ink-2">{MONTHS[m]}</span>
            <div className="grid flex-1 grid-cols-[repeat(31,minmax(0,1fr))] gap-[2px]">
              {row.map((date, d) => {
                const e = date ? byDate.get(date) : undefined
                if (!date) return <span key={d} />
                const cls = 'block aspect-square rounded-[3px]'
                return e ? (
                  <Link key={d} tabIndex={-1} to={`/entries/${e.id}`} title={formatLong(date)} className={cls} style={{ background: getMood(e.mood)?.color }} />
                ) : (
                  <span key={d} className={cls} style={{ background: 'var(--empty-day)' }} />
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
