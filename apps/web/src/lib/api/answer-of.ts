import { getLocale } from 'next-intl/server'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

const UNAUTHORIZED = 401
const FORBIDDEN = 403

/** What a call of the API gave: the data, or only the response when the API refused or failed. */
interface Answer<T> {
  readonly data?: T
  readonly response: { readonly status: number }
}

/**
 * The data of an API's answer to a read of the cabinet. A 401 or a 403 means the visitor has no session, is on the waiting list or is being
 * deleted: the cabinet's layout sends them away, so this does the same and the page under it does not log an error for it. Any other status,
 * or an account that the guard lets in after all, throws, for the error page and the log.
 */
export async function answerOf<T>({ data, response }: Answer<T>, question: string): Promise<T> {
  if (data !== undefined) return data
  if (response.status === UNAUTHORIZED || response.status === FORBIDDEN) {
    await requireAccount(await getLocale(), AREA_PATH.Cabinet)
  }
  throw new Error(`The API answered ${String(response.status)} to the question of ${question}`)
}
