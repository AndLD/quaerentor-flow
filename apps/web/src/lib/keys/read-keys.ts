import type { ApiKeyStatus } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The keys the signed-in visitor keeps, by their hints and states, asked of the API on the server. */
export async function readKeys(): Promise<ApiKeyStatus[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/account/keys'), 'the keys')).keys
}
