import { pad } from './dates'

/** A daily calendar event. The title says nothing about Unity, because calendars show on lock screens and to family. */
export function reminderIcs(hour: number, minute: number, from: Date = new Date()): string {
  const at = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hour, minute)
  if (at <= from) at.setDate(at.getDate() + 1)
  const start = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}T${pad(hour)}${pad(minute)}00`
  const stamp = from.toISOString().replace(/[-:]|\.\d+/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Unity//Check-in//EN', 'BEGIN:VEVENT', `UID:unity-check-in-${start}`, `DTSTAMP:${stamp}`, `DTSTART:${start}`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:Check in', 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Check in', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}

export function downloadFile(data: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
