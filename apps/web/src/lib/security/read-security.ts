import type { AccountSecurity, ActiveSession } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

async function readWays(): Promise<AccountSecurity> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/account/security')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the security`)
  return data
}

async function readSessions(): Promise<ActiveSession[]> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/account/sessions')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the sessions`)
  return data.sessions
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
