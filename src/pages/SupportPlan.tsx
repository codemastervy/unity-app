import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Page } from '../components/Layout'
import { Button, Card, Field, inputClass, Notice, SectionTitle } from '../components/ui'
import { isPhone, PLAN_LIMITS, type Plan } from '../lib/plan'
import { useApp } from '../state/AppContext'

const BOXES: { id: 'signs' | 'helps' | 'reasons'; label: string; placeholder: string }[] = [
  { id: 'signs', label: 'How I can tell I’m having a rough time', placeholder: 'I go quiet, I stop replying, I can’t sleep…' },
  { id: 'helps', label: 'Things that help me', placeholder: 'A walk, that one playlist, cooking with Nan…' },
  { id: 'reasons', label: 'What I want to remember', placeholder: 'It has passed before. People care about me. The dog…' },
]

export function SupportPlan() {
  const { plan, updatePlan } = useApp()
  const [d, setD] = useState<Plan>(plan)
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState('')
  const latest = useRef(d)
  useLayoutEffect(() => {
    latest.current = d
  })
  const change = (p: Partial<Plan>) => {
    setD({ ...d, ...p })
    setSaved(false)
    setErr('')
  }
  const person = (i: number, p: Partial<Plan['people'][number]>) => change({ people: d.people.map((x, j) => (j === i ? { ...x, ...p } : x)) })

  // Leaving without pressing Save keeps what was written, except a half-typed phone number.
  useEffect(() => () => void updatePlan(latest.current), [updatePlan])

  return (
    <Page title="My support plan" subtitle="Write it on a good day, for a hard one." back>
      <Notice>Only on this device, and encrypted. It’s never uploaded, even with an account. Your people show up under the Help button.</Notice>
      <div className="mt-5">
        {BOXES.map((b) => (
          <Field key={b.id} label={b.label} htmlFor={b.id}>
            <textarea id={b.id} rows={3} maxLength={PLAN_LIMITS.text} value={d[b.id]} onChange={(e) => change({ [b.id]: e.target.value })} placeholder={b.placeholder} className={`${inputClass} resize-y`} />
          </Field>
        ))}
      </div>
      <SectionTitle>People I can talk to</SectionTitle>
      <Card>
        {d.people.length === 0 && <p className="text-ink-2">Someone you trust: a parent, an aunty, a coach, a mate, a school counsellor.</p>}
        {d.people.map((p, i) => (
          <div key={i} className="flex items-end gap-2 border-b border-line py-3 last:border-0">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <input aria-label={`Name of person ${i + 1}`} placeholder="Name" maxLength={PLAN_LIMITS.name} value={p.name} onChange={(e) => person(i, { name: e.target.value })} className={inputClass} />
              <input aria-label={`Phone number of person ${i + 1}`} placeholder="Phone number" type="tel" maxLength={20} value={p.phone} onChange={(e) => person(i, { phone: e.target.value })} className={inputClass} />
            </div>
            <button aria-label={`Remove ${p.name || `person ${i + 1}`}`} onClick={() => change({ people: d.people.filter((_, j) => j !== i) })} className="grid h-12 w-11 place-items-center rounded-full text-ink-2">
              <Trash2 size={18} aria-hidden />
            </button>
          </div>
        ))}
        {d.people.length < PLAN_LIMITS.people && (
          <Button variant="ghost" className="mt-2 flex items-center gap-1 !px-0" onClick={() => change({ people: [...d.people, { name: '', phone: '' }] })}>
            <Plus size={18} aria-hidden /> Add someone
          </Button>
        )}
      </Card>
      <div className="mt-5 space-y-3">
        {err && <Notice tone="error">{err}</Notice>}
        {saved && <Notice tone="success">Saved.</Notice>}
        <Button
          className="w-full"
          onClick={async () => {
            const bad = d.people.find((p) => (p.name.trim() || p.phone.trim()) && !(p.name.trim() && isPhone(p.phone)))
            if (bad) return setErr(`${bad.name.trim() || 'One of your people'} needs a name and a phone number.`)
            setD(await updatePlan(d))
            setSaved(true)
          }}
        >
          Save
        </Button>
      </div>
    </Page>
  )
}
