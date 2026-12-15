import { API_ERROR_CODE, type ApiErrorCode, apiErrorSchema } from '@quaerentor/contracts'

/** A request that got no answer: the network is down, or the server is gone. */
export const NETWORK_FAILURE = 'network'

/** Why a form's request failed: a code of the API, or no answer at all. */
export type Failure = ApiErrorCode | typeof NETWORK_FAILURE

/** The code of an error answer; an answer that is not the API's shape is an internal error. */
export function failureOf(error: unknown): ApiErrorCode {
  const parsed = apiErrorSchema.safeParse(error)
  return parsed.success ? parsed.data.code : API_ERROR_CODE.Internal
}
