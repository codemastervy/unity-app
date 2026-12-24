import { useCallback, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { HelpSheet } from './components/HelpSheet'
import { AccountPage } from './pages/Account'
import { AllAffirmations } from './pages/AllAffirmations'
import { Calm } from './pages/Calm'
import { EntryDetail } from './pages/EntryDetail'
import { Health } from './pages/Health'
import { About, Privacy } from './pages/Info'
import { JournalForm } from './pages/JournalForm'
import { LockScreen } from './pages/Lock'
import { MoodTracker } from './pages/MoodTracker'
import { Onboarding } from './pages/Onboarding'
import { RequestAffirmation } from './pages/RequestAffirmation'
import { Resources } from './pages/Resources'
import { SettingsPage } from './pages/Settings'
import { SupportPlan } from './pages/SupportPlan'
import { Welcome } from './pages/Welcome'
import { AppProvider, useApp } from './state/AppContext'

function useAppLock() {
  const { ready, settings } = useApp()
  const [locked, setLocked] = useState(true)
  const hiddenAt = useRef<number | null>(null)
  const initialised = useRef(false)

  useEffect(() => {
    if (!ready || initialised.current) return
    initialised.current = true
    setLocked(settings.lock.enabled)
  }, [ready, settings.lock.enabled])

  useEffect(() => {
    if (!settings.lock.enabled) return setLocked(false)
    const onVis = () => {
      // blank the page while it's away, so the app switcher doesn't show the journal
      document.documentElement.classList.toggle('covered', document.visibilityState === 'hidden')
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current >= settings.lock.timeoutMins * 60_000) setLocked(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      document.documentElement.classList.remove('covered')
    }
  }, [settings.lock.enabled, settings.lock.timeoutMins])

  return { locked: ready && settings.lock.enabled && locked, unlock: useCallback(() => setLocked(false), []) }
}

function Shell() {
  const { ready, settings } = useApp()
  const { locked, unlock } = useAppLock()
  const loc = useLocation()
  // Once unlocked, the page stays (hidden) behind the lock, so locking can't lose what's being written.
  const [opened, setOpened] = useState(false)
  if (ready && !locked && !opened) setOpened(true)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])

  if (!ready) return <div className="bg-app min-h-dvh" aria-busy="true" />
  let content
  if (locked && !opened) content = null
  else if (!settings.consentVersion && loc.pathname !== '/privacy') content = <Onboarding />
  else
    content = (
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/affirmations" element={<AllAffirmations />} />
        <Route path="/request" element={<RequestAffirmation />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/entries" element={<MoodTracker />} />
        <Route path="/entries/:id" element={<EntryDetail />} />
        <Route path="/journal/new" element={<JournalForm />} />
        <Route path="/journal/:id/edit" element={<JournalForm />} />
        <Route path="/health" element={<Health />} />
        <Route path="/calm" element={<Calm />} />
        <Route path="/plan" element={<SupportPlan />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/about" element={<About />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  return (
    <>
      <div hidden={locked}>{content}</div>
      {locked && <LockScreen onUnlock={unlock} />}
      <HelpSheet locked={locked} />
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
        <Shell />
      </BrowserRouter>
    </AppProvider>
  )
}
