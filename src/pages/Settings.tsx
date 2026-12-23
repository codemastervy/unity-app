import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Page } from '../components/Layout'
import { Button, Card, Field, inputClass, Notice, SectionTitle, Sheet, Toggle } from '../components/ui'
import { deleteRemoteAccount, friendlyAuthError, reauthenticate, setSessionOnly, signOut } from '../lib/account'
import { makePin, PIN_RE } from '../lib/applock'
import { BACKUP_MIN, makeBackup, restoreBackup } from '../lib/backup'
import { downloadExport, wipeLocalData } from '../lib/dataExport'
import { pad, todayISO } from '../lib/dates'
import { downloadFile, reminderIcs } from '../lib/reminder'
import type { TextScale, Theme } from '../lib/settings'
import { useApp } from '../state/AppContext'

export function SettingsPage() {
  const { settings, updateSettings, user } = useApp()
  const [pinOpen, setPinOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [backup, setBackup] = useState<'save' | 'restore' | null>(null)
  const [nick, setNick] = useState(settings.nickname)

  return (
    <Page title="Settings" back>
      <SectionTitle>You</SectionTitle>
      <Card>
        <Field label="Nickname" hint="Optional — no real names needed" htmlFor="nick">
          <input id="nick" value={nick} maxLength={30} onChange={(e) => setNick(e.target.value)} onBlur={() => void updateSettings({ nickname: nick.trim() })} className={inputClass} autoComplete="nickname" />
        </Field>
      </Card>

      <SectionTitle>Look & feel</SectionTitle>
      <Card>
        <Field label="Theme" htmlFor="theme">
          <select id="theme" value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as Theme })} className={inputClass}>
            <option value="system">Match my phone</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Field>
        <Field label="Text size" htmlFor="tsize">
          <select id="tsize" value={settings.textScale} onChange={(e) => void updateSettings({ textScale: Number(e.target.value) as TextScale })} className={inputClass}>
            <option value={1}>Default</option>
            <option value={1.125}>Large</option>
            <option value={1.25}>Larger</option>
            <option value={1.4}>Largest</option>
          </select>
        </Field>
      </Card>

      <SectionTitle>Daily check-in reminder</SectionTitle>
      <Card>
        <Toggle label="Remind me to check in" description="A gentle daily nudge at a time you choose" checked={false} disabled onChange={() => undefined} />
        <Notice>
          <strong>Coming later.</strong> Reminders for the web app need push notifications, which require Firebase’s paid <strong>Blaze</strong> plan. They’ll be switched on once Unity moves to Blaze.
        </Notice>
        <div className="mt-4 border-t border-line pt-4">
          <Field label="For now, use your phone’s calendar" htmlFor="rtime">
            <input
              id="rtime"
              type="time"
              value={`${pad(settings.reminder.hour)}:${pad(settings.reminder.minute)}`}
              onChange={(e) => {
                const [hour, minute] = e.target.value.split(':').map(Number)
                if (Number.isInteger(hour) && Number.isInteger(minute)) void updateSettings({ reminder: { ...settings.reminder, hour, minute } })
              }}
              className={inputClass}
            />
          </Field>
          <Button variant="secondary" className="w-full" onClick={() => downloadFile(reminderIcs(settings.reminder.hour, settings.reminder.minute), 'check-in.ics', 'text/calendar')}>
            Add a daily reminder
          </Button>
          <p className="mt-2 text-sm text-ink-2">It just says “Check in”, so nobody can tell what it’s for.</p>
        </div>
      </Card>

      <SectionTitle>Privacy & security</SectionTitle>
      <Card>
        <Toggle
          label="App lock"
          description="Ask for a PIN when you open Unity"
          checked={settings.lock.enabled}
          onChange={(v) => (v ? setPinOpen(true) : void updateSettings({ lock: { ...settings.lock, enabled: false, pinHash: '', pinSalt: '' } }))}
        />
        {settings.lock.enabled && (
          <>
            <Field label="Lock again after" htmlFor="lockto">
              <select id="lockto" value={settings.lock.timeoutMins} onChange={(e) => void updateSettings({ lock: { ...settings.lock, timeoutMins: Number(e.target.value) } })} className={inputClass}>
                <option value={0}>Straight away</option>
                <option value={1}>1 minute</option>
                <option value={5}>5 minutes</option>
                <option value={15}>15 minutes</option>
              </select>
            </Field>
          </>
        )}
        {user && (
          <Toggle
            label="Sign out when I close Unity"
            description="Your entries stay on this device. On a shared one, use “Sign out and clear” under Account."
            checked={settings.signOutOnClose}
            onChange={async (v) => {
              await setSessionOnly(v).catch(() => undefined)
              await updateSettings({ signOutOnClose: v })
            }}
          />
        )}
        <Link to="/privacy" className="mt-2 block min-h-11 py-2 font-semibold text-accent">
          Read the privacy policy
        </Link>
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-ink-2">Without an account, your journal lives only on this device. A backup file is the way to keep it safe or move it to a new phone.</p>
        <Button variant="secondary" className="mb-3 w-full" onClick={() => setBackup('save')}>
          Save a locked backup
        </Button>
        <Button variant="secondary" className="mb-3 w-full" onClick={() => setBackup('restore')}>
          Restore from a backup
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => void downloadExport()}>
          Export my data to read (JSON, not locked)
        </Button>
        <Button variant="danger" className="mt-3 w-full" onClick={() => setDeleteOpen(true)}>
          {user ? 'Delete my account and all data' : 'Delete all my data'}
        </Button>
      </Card>

      <PinSheet open={pinOpen} onClose={() => setPinOpen(false)} />
      <BackupSheet key={backup} mode={backup} onClose={() => setBackup(null)} />
      <DeleteSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </Page>
  )
}

function PinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, updateSettings } = useApp()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [err, setErr] = useState('')
  return (
    <Sheet open={open} onClose={onClose} title="Set a PIN">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!PIN_RE.test(pin)) return setErr('Use 4–6 numbers.')
          if (pin !== pin2) return setErr('Those PINs don’t match.')
          const { hash, salt } = await makePin(pin)
          await updateSettings({ lock: { ...settings.lock, enabled: true, pinHash: hash, pinSalt: salt } })
          setPin('')
          setPin2('')
          onClose()
        }}
      >
        <Field label="New PIN" htmlFor="pin1">
          <input id="pin1" inputMode="numeric" type="password" autoComplete="new-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className={inputClass} />
        </Field>
        <Field label="Type it again" htmlFor="pin2">
          <input id="pin2" inputMode="numeric" type="password" autoComplete="new-password" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} className={inputClass} />
        </Field>
        <p className="mb-3 text-sm text-ink-2">If you forget your PIN, the only way back in is to erase Unity’s data on this device (you can restore it if you use an account).</p>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" className="mt-3 w-full">
          Turn on app lock
        </Button>
      </form>
    </Sheet>
  )
}

function BackupSheet({ mode, onClose }: { mode: 'save' | 'restore' | null; onClose: () => void }) {
  const { refreshData, requestSync } = useApp()
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const saving = mode === 'save'
  return (
    <Sheet open={!!mode} onClose={onClose} title={saving ? 'Save a backup' : 'Restore a backup'}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setMsg(null)
          if (saving && pass !== again) return setMsg({ tone: 'error', text: 'Those don’t match.' })
          const picked = file.current?.files?.[0]
          if (!saving && !picked) return setMsg({ tone: 'error', text: 'Choose your backup file first.' })
          setBusy(true)
          try {
            if (saving) {
              const { file: data, skipped } = await makeBackup(pass)
              downloadFile(data, `unity-backup-${todayISO()}.json`, 'application/json')
              setMsg({ tone: 'success', text: `Saved to your downloads.${skipped ? ` ${skipped} locked entries couldn’t be included.` : ''}` })
            } else {
              const { added, updated } = await restoreBackup(await picked!.text(), pass)
              await refreshData()
              requestSync()
              setMsg({ tone: 'success', text: added || updated ? `Done: ${added} added, ${updated} updated.` : 'Everything in that backup is already here.' })
            }
          } catch (err) {
            setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'That didn’t work. Please try again.' })
          }
          setBusy(false)
        }}
      >
        <p className="mb-4 text-ink-2">{saving ? 'Everything, photos and support plan included, locked with a passphrase you choose.' : 'Adds to what’s here. Nothing newer on this device is replaced.'}</p>
        {!saving && (
          <Field label="Backup file" htmlFor="bfile">
            <input id="bfile" ref={file} type="file" accept=".json,application/json" className={inputClass} />
          </Field>
        )}
        <Field label="Passphrase" hint={saving ? `At least ${BACKUP_MIN} characters` : undefined} htmlFor="bpass">
          <input id="bpass" type="password" autoComplete={saving ? 'new-password' : 'off'} value={pass} onChange={(e) => setPass(e.target.value)} className={inputClass} />
        </Field>
        {saving && (
          <Field label="Type it again" htmlFor="bpass2">
            <input id="bpass2" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
          </Field>
        )}
        {saving && <p className="mb-3 text-sm text-ink-2">Nobody can open the backup without it, including us.</p>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Button type="submit" className="mt-3 w-full" disabled={busy || pass.length < (saving ? BACKUP_MIN : 1)}>
          {busy ? 'Working…' : saving ? 'Save backup' : 'Restore'}
        </Button>
      </form>
    </Sheet>
  )
}

function DeleteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useApp()
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    setErr('')
    try {
      if (user) {
        await reauthenticate(user, password)
        await deleteRemoteAccount(user.uid)
        await signOut().catch(() => undefined)
      }
      await wipeLocalData()
      window.location.replace(import.meta.env.BASE_URL)
    } catch (e) {
      setErr(e instanceof Error && !('code' in e) ? e.message : friendlyAuthError(e))
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Delete everything?">
      <p className="mb-3 text-ink">
        This permanently deletes your journal, moods, health logs and favourites {user ? 'from this device and from your account, and deletes your account' : 'from this device'}. It can’t be undone.
      </p>
      <p className="mb-4 text-sm text-ink-2">Want a copy first? Use “Export my data”.</p>
      {user?.provider === 'password' && (
        <Field label="Your account password" htmlFor="delpw">
          <input id="delpw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </Field>
      )}
      <Field label='Type "delete" to confirm' htmlFor="delconf">
        <input id="delconf" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>
      {err && <Notice tone="error">{err}</Notice>}
      <Button variant="danger" className="mt-3 w-full" disabled={busy || confirmText.trim().toLowerCase() !== 'delete'} onClick={() => void run()}>
        {busy ? 'Deleting…' : 'Delete everything'}
      </Button>
    </Sheet>
  )
}
