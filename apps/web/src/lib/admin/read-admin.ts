import type {
  AdminList,
  AdminUserDetail,
  AdminUserList,
  RoleList,
  SignUpSettings,
  WaitingList
} from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

const NOT_FOUND = 404

/** The roles with their permissions and holders, asked of the API on the server. */
export async function readRoles(): Promise<RoleList['roles']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/roles'), 'the roles')).roles
}

/** The users who hold a role, with their roles, asked of the API on the server. */
export async function readAdmins(): Promise<AdminList['admins']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/admin/admins'), 'the admins')).admins
}

/** The first page of the users, the newest first, asked of the API on the server. */
export async function readUsers(): Promise<AdminUserList> {
  const api = await createServerApi()
  return answerOf(await api.POST('/admin/users/search', { body: {} }), 'the users')
}

/** A user with their bots and limits, asked of the API on the server; nothing when there is no such user. */
export async function readUser(userId: string): Promise<AdminUserDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/admin/users/{userId}', { params: { path: { userId } } })
  if (answer.response.status === NOT_FOUND) return null
  return answerOf(answer, 'the user')
}

/** The switches of the sign-up with their counts, and the waiting list, asked of the API on the server. */
export async function readSignUp(): Promise<{ settings: SignUpSettings; waiting: WaitingList }> {
  const api = await createServerApi()
  const [settings, waiting] = await Promise.all([api.GET('/admin/signup'), api.GET('/admin/signup/waiting')])
  return { settings: await answerOf(settings, 'the sign-up'), waiting: await answerOf(waiting, 'the waiting list') }
}
