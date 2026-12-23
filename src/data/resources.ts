/**
 * Seed helpline directory. Checked on 24 December 2026 against the Mental Health Foundation's list
 * (mentalhealth.org.nz/helplines) and each service's own site where it could be reached. ⚠️ RE-VERIFY EVERY ENTRY ON THE OFFICIAL SITES BEFORE LAUNCH,
 * then update `lastVerified`. Entries marked `needsVerify` had uncertain details.
 * The live directory lives in Firestore (`resources` collection, admin only) so it can be
 * updated without a new app release.
 */

export type SectionId = 'counselling' | 'young-people' | 'specific' | 'apps'

export interface Resource {
  id: string
  name: string
  section: SectionId
  description: string
  phone?: string // dialable digits
  phoneLabel?: string
  sms?: string
  url?: string
  hours?: string // only when NOT 24/7 or free
  /** Opening hours in New Zealand time, when it isn't open all day: [7, 24] is 7am to midnight. */
  open?: [number, number]
  logo?: string // optional image URL; initials are shown otherwise
  lastVerified: string
  needsVerify?: boolean
}

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'counselling', label: 'For counselling and support' },
  { id: 'young-people', label: 'For children and young people' },
  { id: 'specific', label: 'For help with specific issues' },
  { id: 'apps', label: 'Free apps and online tools' },
]

const V = '2026-12-24'
const OLD = '2026-06-01'

export const SEED_RESOURCES: Resource[] = [
  { id: '1737', name: '1737 Need to talk?', section: 'counselling', description: 'Free call or text any time to talk with a trained counsellor.', phone: '1737', sms: '1737', url: 'https://1737.org.nz', lastVerified: V },
  { id: 'lifeline', name: 'Lifeline', section: 'counselling', description: 'Free, confidential support by phone or text.', phone: '0800543354', phoneLabel: '0800 543 354', sms: '4357', url: 'https://www.lifeline.org.nz', hours: '7am to midnight, every day', open: [7, 24], lastVerified: V },
  { id: 'suicide-crisis', name: 'Suicide Crisis Helpline', section: 'counselling', description: 'If you are thinking about suicide, or worried about someone.', phone: '0508828865', phoneLabel: '0508 828 865', url: 'https://www.lifeline.org.nz/services/suicide-crisis-helpline', hours: '7am to midnight, every day', open: [7, 24], lastVerified: V },
  { id: 'depression', name: 'Depression Helpline', section: 'counselling', description: 'Talk to a trained counsellor about how you’re feeling.', phone: '0800111757', phoneLabel: '0800 111 757', sms: '4202', url: 'https://depression.org.nz', lastVerified: V },
  { id: 'samaritans', name: 'Samaritans', section: 'counselling', description: 'Confidential support if you’re feeling alone or overwhelmed.', phone: '0800726666', phoneLabel: '0800 726 666', url: 'https://www.samaritans.org.nz', lastVerified: V },
  { id: 'healthline', name: 'Healthline', section: 'counselling', description: 'Free health advice from a registered nurse.', phone: '0800611116', phoneLabel: '0800 611 116', lastVerified: V },
  { id: 'youthline', name: 'Youthline', section: 'young-people', description: 'Support for young people, by phone, text or webchat.', phone: '0800376633', phoneLabel: '0800 376 633', sms: '234', url: 'https://www.youthline.co.nz', lastVerified: V },
  { id: 'whatsup', name: 'What’s Up (ages 5–19)', section: 'young-people', description: 'Phone counselling for children and teens.', phone: '08009428787', phoneLabel: '0800 942 8787', url: 'https://www.whatsup.co.nz', hours: 'Phone 11am to 11pm, every day', open: [11, 23], lastVerified: V },
  { id: 'lowdown', name: 'The Lowdown', section: 'young-people', description: 'Helping young New Zealanders recognise and understand depression or anxiety.', sms: '5626', url: 'https://thelowdown.co.nz', lastVerified: OLD, needsVerify: true },
  { id: 'alcohol-drug', name: 'Alcohol Drug Helpline', section: 'specific', description: 'Free, confidential advice about drinking or other drug use.', phone: '0800787797', phoneLabel: '0800 787 797', sms: '8681', url: 'https://alcoholdrughelp.org.nz', lastVerified: V },
  { id: 'groov', name: 'Groov', section: 'apps', description: 'Free app with small, daily actions for your wellbeing.', url: 'https://www.groovnow.com', lastVerified: V },
  { id: 'small-steps', name: 'Small Steps', section: 'apps', description: 'Free online tools to help with stress and anxiety.', url: 'https://depression.org.nz/small-steps', lastVerified: OLD, needsVerify: true },
  { id: 'sparx', name: 'SPARX', section: 'apps', description: 'Free online game-based programme for young people feeling down or stressed.', url: 'https://www.sparx.org.nz', lastVerified: V },
]

/** Shown in the "Need help now?" sheet, around the clock ones first. */
export const HELP_NOW_IDS = ['1737', 'youthline', 'suicide-crisis', 'lifeline', 'depression', 'samaritans']

/** Is a service open right now? Goes by New Zealand time, whatever the phone is set to. */
export function isOpen(r: Pick<Resource, 'open'>, now: Date = new Date()): boolean {
  if (!r.open) return true
  const hour = Number(new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', hourCycle: 'h23' }).format(now))
  return hour >= r.open[0] && hour < r.open[1]
}

/** The help-now list with anything that's closed at the moment moved to the end. */
export function helpNow(resources: Resource[], now: Date = new Date()): Resource[] {
  const list = HELP_NOW_IDS.map((id) => resources.find((r) => r.id === id)).filter((r) => !!r)
  return [...list.filter((r) => isOpen(r, now)), ...list.filter((r) => !isOpen(r, now))]
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}
export function smsHref(sms: string) {
  return `sms:${sms.replace(/[^\d+]/g, '')}`
}
