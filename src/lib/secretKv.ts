/** Small private things (an unfinished entry, the support plan), encrypted with the journal key. */
import { decryptString, encryptString } from './crypto'
import { kvDel, kvGet, kvSet } from './db'
import { getDataKey } from './keystore'

/** Everything stored this way. Listed here so a change of key re-encrypts all of it. */
export const SECRET_KEYS = ['draft', 'plan'] as const
export type SecretKey = (typeof SECRET_KEYS)[number]

export async function secretSet(name: SecretKey, value: unknown): Promise<void> {
  await kvSet(`secret.${name}`, await encryptString(await getDataKey(), JSON.stringify(value)))
}

export async function secretGet<T>(name: SecretKey): Promise<T | null> {
  const raw = await kvGet<string>(`secret.${name}`)
  if (!raw) return null
  try {
    return JSON.parse(await decryptString(await getDataKey(), raw)) as T
  } catch {
    return null
  }
}

export const secretDel = (name: SecretKey) => kvDel(`secret.${name}`)
