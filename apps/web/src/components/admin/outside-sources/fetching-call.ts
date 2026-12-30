import { API_ERROR_CODE, apiErrorSchema } from '@quaerentor/contracts'

/** What a call of the fetching servers came to: its answer, or why the API refused it (the code, and the message that names the reason), or that there was no answer at all. */
export type Called<Data> =
  { readonly ok: true; readonly data: Data } | { readonly ok: false; readonly code: string; readonly message: string }

/** The code of a call that got no answer: the network is down. */
export const NO_ANSWER = 'network'

/** Waits for a call of the API client and says what it came to, never throwing. */
export async function called<Data>(
  call: Promise<{ readonly data?: Data; readonly error?: unknown }>
): Promise<Called<Data>> {
  try {
    const { data, error } = await call
    if (data !== undefined && data !== null) return { ok: true, data }
    const parsed = apiErrorSchema.safeParse(error)
    return parsed.success
      ? { ok: false, code: parsed.data.code, message: parsed.data.message }
      : { ok: false, code: API_ERROR_CODE.Internal, message: '' }
  } catch {
    return { ok: false, code: NO_ANSWER, message: '' }
  }
}
