/** A support plan: what helps, and who to call. Written on a good day for use on a hard one. Encrypted, and never uploaded. */
import { secretGet, secretSet } from './secretKv'

export interface PlanPerson {
  name: string
  phone: string
}
export interface Plan {
  signs: string
  helps: string
  reasons: string
  people: PlanPerson[]
}

export const EMPTY_PLAN: Plan = { signs: '', helps: '', reasons: '', people: [] }
export const PLAN_LIMITS = { text: 2000, people: 5, name: 40 }

export const isPhone = (s: string) => /^\+?[\d\s()-]{3,20}$/.test(s.trim()) && s.replace(/\D/g, '').length >= 3

export function cleanPlan(x: unknown): Plan {
  const p = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof Plan, unknown>>
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, PLAN_LIMITS.text) : '')
  const people = (Array.isArray(p.people) ? p.people : [])
    .filter((q): q is PlanPerson => typeof q?.name === 'string' && typeof q.phone === 'string' && !!q.name.trim() && isPhone(q.phone))
    .slice(0, PLAN_LIMITS.people)
    .map((q) => ({ name: q.name.trim().slice(0, PLAN_LIMITS.name), phone: q.phone.trim() }))
  return { signs: text(p.signs), helps: text(p.helps), reasons: text(p.reasons), people }
}

export const loadPlan = async (): Promise<Plan> => cleanPlan(await secretGet('plan'))
export const savePlan = (p: Plan) => secretSet('plan', cleanPlan(p))
export const hasPlan = (p: Plan) => !!(p.signs || p.helps || p.reasons || p.people.length)
