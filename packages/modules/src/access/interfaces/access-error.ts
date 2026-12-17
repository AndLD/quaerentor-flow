import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { z } from 'zod'
import { ACCESS_REFUSAL, type AccessRefusal } from '../application/access-control.js'

/** The HTTP error of a change of the roles that was refused. */
export function accessRefusal(refusal: AccessRefusal): Error {
  switch (refusal) {
    case ACCESS_REFUSAL.NotFound:
      return new NotFoundException('No such user or role')
    case ACCESS_REFUSAL.NotHeld:
      return new ForbiddenException({
        code: API_ERROR_CODE.PermissionNotHeld,
        message: 'The change gives or takes a permission the admin does not hold'
      })
    case ACCESS_REFUSAL.BuiltIn:
      return new ForbiddenException({
        code: API_ERROR_CODE.RoleBuiltIn,
        message: 'The super-admin role is never changed'
      })
    case ACCESS_REFUSAL.NameTaken:
      return new ConflictException({ code: API_ERROR_CODE.RoleNameTaken, message: 'Another role has the name' })
    case ACCESS_REFUSAL.LastSuperAdmin:
      return new ConflictException({
        code: API_ERROR_CODE.LastSuperAdmin,
        message: 'The last super-admin keeps the role'
      })
  }
}

const uuid = z.uuid()

/** An id of the path, or 404 for one that cannot be an id. */
export function idOf(value: string): string {
  if (!uuid.safeParse(value).success) throw new NotFoundException('No such user or role')
  return value
}
