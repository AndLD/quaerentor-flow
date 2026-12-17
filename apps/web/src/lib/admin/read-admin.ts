import type { AdminList, RoleList } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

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
