import type { MyTrial } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

/** The same as `readBuyingStatus` for the trial (task 17.4): where the signed-in person stands with it, asked of the API with their cookie at every request. */
export async function readMyTrial(): Promise<MyTrial> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/billing/trial')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the trial`)
  return data
}
