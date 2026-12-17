import type { OwnAccess } from '@quaerentor/contracts'
import { cache } from 'react'
import { createServerApi } from '@/lib/api/server-client'

/**
 * What the signed-in visitor may do in the admin area, asked of the API on the server once a request: their roles and permissions, and whether
 * their session passed the second factor. It does not send a visitor away, so that the sign-in guard can use it.
 */
export const readOwnAccess = cache(async (): Promise<OwnAccess> => {
  const api = await createServerApi()
  const { data, response } = await api.GET('/account/access')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the access`)
  return data
})
