import type { AccountSecurity, ActiveSession } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** How the signed-in visitor signs in, asked of the API on the server; an API that does not answer throws. */
export async function readWays(): Promise<AccountSecurity> {
  const api = await createServerApi()
  return answerOf(await api.GET('/account/security'), 'the security')
}

async function readSessions(): Promise<ActiveSession[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/account/sessions'), 'the sessions')).sessions
}

/** How the signed-in visitor signs in, and their sessions, asked of the API on the server; an API that does not answer throws. */
export async function readSecurity(): Promise<{ ways: AccountSecurity; sessions: ActiveSession[] }> {
  const [ways, sessions] = await Promise.all([readWays(), readSessions()])
  return { ways, sessions }
}

/** Whether the visitor's account has a password to change; yes when the API does not say, so that the settings still show. */
export async function hasPassword(): Promise<boolean> {
  return readWays().then(
    ({ password }) => password,
    () => true
  )
}
