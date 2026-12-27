import { API_ERROR_CODE, apiErrorSchema, type MyInvitation } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

/** What an address of the invitations page stands for, for the person who opened it. */
export type Opened =
  | { readonly kind: 'found'; readonly invitation: MyInvitation }
  /** The invitation is for another account: the address it is for, masked. */
  | { readonly kind: 'other'; readonly address: string }
  | { readonly kind: 'gone' }

const FORBIDDEN = 403
const NOT_FOUND = 404

/**
 * The invitation that a link opens, or that a notification names by its id (no dot in it: a link's token always has one), asked of the API on the
 * server (task 22.3). Anything that is not the invitation of this account is "gone", so that the page tells nothing of an invitation that is not theirs.
 */
export async function readInvitation(token: string): Promise<Opened> {
  const api = await createServerApi()
  if (!token.includes('.')) {
    const { data } = await api.GET('/invitations')
    const invitation = data?.invitations.find(({ id }) => id === token)
    return invitation === undefined ? { kind: 'gone' } : { kind: 'found', invitation }
  }
  const { data, error, response } = await api.POST('/invitations/open', { body: { token } })
  if (data !== undefined) return { kind: 'found', invitation: data }
  const refused = apiErrorSchema.safeParse(error)
  if (response.status === FORBIDDEN && refused.success && refused.data.code === API_ERROR_CODE.InvitationOtherAccount) {
    return { kind: 'other', address: refused.data.address ?? '' }
  }
  if (response.status === NOT_FOUND) return { kind: 'gone' }
  throw new Error(`The API answered ${String(response.status)} to the question of an invitation`)
}
