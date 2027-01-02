import { Controller, Get, Inject, NotFoundException, Param, Req, Res, StreamableFile, UseGuards } from '@nestjs/common'
import {
  AVATAR_CONTENT_TYPE,
  AVATAR_FILE_NAME,
  PERMISSION,
  REPORT_PICTURE_FOLDER,
  type Permission
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '../../access/index.js'
import {
  CurrentUser,
  type CookieRequest,
  rethrowAccountError,
  SESSIONS,
  sessionSecretOf,
  SignedIn,
  type Sessions,
  type User
} from '../../accounts/index.js'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import type { Answer } from '../../nest/index.js'
import { REPORTS, type Reports } from '../application/reports.js'

/** The part of an HTTP answer that the handler of a file sets itself. */
interface FileResponse {
  setHeader(name: string, value: string): void
}

/** What a browser may do with a picture of a report: read it as nothing but a picture, run nothing from it, and keep it nowhere, since who may open it is the person asking. */
const FILE_HEADERS = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'",
  vary: 'Cookie'
} as const

/** The permissions that let an admin read the reports of the users. */
const SUPPORT_PERMISSIONS: readonly Permission[] = [PERMISSION.SupportView, PERMISSION.SupportManage]

/**
 * The pictures of the reports' messages (the route `getReportPicture`). Only the user whose report it is, and an admin who holds a permission of the support
 * with the second factor of the session, read one; anyone else is told there is no such file. A name is still an id no one can guess.
 */
@Controller('files/support')
@UseGuards(SignedIn)
export class ReportFilesController {
  constructor(
    @Inject(REPORTS) private readonly reports: Reports,
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(ACCESS_CONTROL) private readonly access: AccessControl
  ) {}

  @Get(':name')
  @LimitedByAddress(LIMIT_KIND.Request)
  read(
    @CurrentUser() user: User,
    @Param('name') name: string,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: FileResponse
  ): Answer<StreamableFile> {
    // Whatever the answer, it is not kept: the owner would be told "no such file" too
    for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
    if (!AVATAR_FILE_NAME.test(name)) throw new NotFoundException('No such file')
    const key = `${REPORT_PICTURE_FOLDER}/${name}`
    return this.bytesOf(user, key, request).then((bytes) => {
      if (bytes === null) throw new NotFoundException('No such file')
      return new StreamableFile(bytes, { type: AVATAR_CONTENT_TYPE, length: bytes.length })
    }, rethrowAccountError)
  }

  /** The owner's picture, or an admin's who may read the reports; nothing for anyone else. */
  private async bytesOf(user: User, key: string, request: CookieRequest): Promise<Uint8Array | null> {
    const own = await this.reports.pictureOf(user.id, key)
    if (own !== null) return own
    const held = await this.access.permissionsOf(user.id)
    if (!held.some((permission) => SUPPORT_PERMISSIONS.includes(permission))) return null
    // The admin area asks for the second factor of the session, and so does the page that shows its pictures
    const secret = sessionSecretOf(request)
    if (secret === undefined || !(await this.sessions.hasSecondFactor(secret))) return null
    return this.reports.pictureForAdmin(key)
  }
}
