import type { BuyingStatus } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

/**
 * Whether the visitor may buy now, and where no payment is taken (task 17.3), asked of the API on the server with the visitor's cookie at every
 * request. An API that does not answer throws, for the error page: a checkout must not be offered on a guess.
 */
export async function readBuyingStatus(): Promise<BuyingStatus> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/billing/buying')
  if (data === undefined)
    throw new Error(`The API answered ${String(response.status)} to the question whether buying is open`)
  return data
}
