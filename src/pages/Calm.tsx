import { useEffect, useState } from 'react'
import { Page } from '../components/Layout'
import { Button, Card, SectionTitle } from '../components/ui'

/** In for 4, hold for 4, out for 6: the longer breath out is the part that settles you. */
const STEPS = [
  { label: 'Breathe in', secs: 4, scale: 1 },
  { label: 'Hold', secs: 4, scale: 1 },
  { label: 'Breathe out', secs: 6, scale: 0.6 },
]
const ROUNDS = 5

function Breathing() {
  const [at, setAt] = useState<{ round: number; step: number; left: number } | null>(null)
  const [done, setDone] = useState(false)
  const running = !!at

  useEffect(() => {
    if (!running) return
    const t = setInterval(() => {
      setAt((a) => {
        if (!a) return a
        if (a.left > 1) return { ...a, left: a.left - 1 }
        const step = (a.step + 1) % STEPS.length
        const round = step ? a.round : a.round + 1
        return round >= ROUNDS ? null : { round, step, left: STEPS[step].secs }
      })
    }, 1000)
    return () => clearInterval(t)
  }, [running])
  useEffect(() => {
    if (running) return () => setDone(true)
  }, [running])

  const step = at && STEPS[at.step]
  return (
    <Card className="text-center">
      <div className="relative mx-auto grid h-56 w-56 place-items-center">
        <div
          className="absolute inset-0 rounded-full bg-sunrise opacity-80 ease-in-out"
          style={{ transform: `scale(${step ? step.scale : 0.6})`, transition: `transform ${step ? step.secs : 1}s ease-in-out` }}
          aria-hidden
        />
        <p className="relative text-[#2b1d14]">
          <span className="block font-display text-xl font-bold" aria-live="polite">
            {step ? step.label : done ? 'Nice work' : 'Ready?'}
          </span>
          {at && (
            <span className="font-display text-3xl font-extrabold" aria-hidden>
              {at.left}
            </span>
          )}
        </p>
      </div>
      <p className="mt-3 text-sm text-ink-2">{at ? `Breath ${at.round + 1} of ${ROUNDS}` : 'In for 4, hold for 4, out for 6. Takes about a minute.'}</p>
      <Button
        className="mt-4 w-full"
        variant={at ? 'secondary' : 'primary'}
        onClick={() => {
          setDone(false)
          setAt(at ? null : { round: 0, step: 0, left: STEPS[0].secs })
        }}
      >
        {at ? 'Stop' : done ? 'Go again' : 'Start'}
      </Button>
      <p className="mt-3 text-sm text-ink-2">If it makes you dizzy, go back to breathing normally.</p>
    </Card>
  )
}

const SENSES = [
  { n: 5, what: 'things you can see', hint: 'Look for small ones: a crack, a shadow, a colour.' },
  { n: 4, what: 'things you can feel', hint: 'Your feet on the floor, your sleeve, the air.' },
  { n: 3, what: 'things you can hear', hint: 'Near and far.' },
  { n: 2, what: 'things you can smell', hint: 'Or two smells you like.' },
  { n: 1, what: 'thing you can taste', hint: 'Or take a sip of water.' },
]

function Grounding() {
  const [i, setI] = useState(0)
  const s = SENSES[i]
  return (
    <Card>
      {s ? (
        <div aria-live="polite">
          <p className="font-display text-2xl font-bold text-ink">
            {s.n} {s.what}
          </p>
          <p className="mt-1 text-ink-2">{s.hint}</p>
        </div>
      ) : (
        <div aria-live="polite">
          <p className="font-display text-2xl font-bold text-ink">You’re here, right now.</p>
          <p className="mt-1 text-ink-2">Do it again if your head is still busy. If things feel too big, the Help button is always at the top.</p>
        </div>
      )}
      <Button className="mt-4 w-full" onClick={() => setI(s ? i + 1 : 0)}>
        {s ? (i < SENSES.length - 1 ? 'Next' : 'Done') : 'Start again'}
      </Button>
    </Card>
  )
}

export function Calm() {
  return (
    <Page title="Take a minute" subtitle="Two quick ways to slow things down." back>
      <SectionTitle className="!mt-2">Breathe</SectionTitle>
      <Breathing />
      <SectionTitle>5, 4, 3, 2, 1</SectionTitle>
      <p className="mb-3 text-ink-2">For when your thoughts are racing. Name each one, out loud or in your head.</p>
      <Grounding />
    </Page>
  )
}
