import { Controller, Get, Inject, NotFoundException, Param, Req, Res, StreamableFile } from '@nestjs/common'
import { AVATAR_CONTENT_TYPE, PERMISSION, type Permission } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '../../access/index.js'
import {
  type CookieRequest,
  rethrowAccountError,
  SESSIONS,
  sessionSecretOf,
  type Sessions,
  USER_ACCESS
} from '../../accounts/index.js'
import { BOT_IMAGES, type BotImages, PICTURE_ACCESS } from '../../bot-images/index.js'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import type { Answer } from '../../nest/index.js'
import { type ImageViewer, PICTURE_READERS, type PictureReaders, VISITOR } from '../application/picture-readers.js'

/** The part of an HTTP answer that the handler of a file sets itself. */
interface FileResponse {
  setHeader(name: string, value: string): void
}

/** How long a picture that everyone may read is kept by a browser or a proxy before it is asked for again: short, so that a bot that leaves the library takes its pictures with it (I-194). */
const OPEN_SECONDS = '60'

const FILE_HEADERS = {
  // Read as nothing but a picture, and running nothing
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'",
  // The answer depends on who asks: a cache never gives the picture of one person to another
  vary: 'Cookie'
} as const

/** The permissions that let an admin see the library's page, where a bot that waits for a review is read with its pictures. */
const LIBRARY_PAGE_PERMISSIONS: readonly Permission[] = [PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage]

/**
 * The pictures of the bots' profiles (the route `getBotImageFile`). A picture is open to everyone only while a public snapshot of its bot shows it
 * (I-194); otherwise its owner, signed in, and an admin who sees the library's page read it, and anyone else is told there is no such file. A name is
 * still an id no one can guess.
 */
@Controller('files/bot-images')
export class BotImageFilesController {
  constructor(
    @Inject(BOT_IMAGES) private readonly images: Pick<BotImages, 'file'>,
    @Inject(PICTURE_READERS) private readonly readers: Pick<PictureReaders, 'accessOf'>,
    @Inject(SESSIONS) private readonly sessions: Sessions,
    @Inject(ACCESS_CONTROL) private readonly access: AccessControl
  ) {}

  @Get(':name')
  @LimitedByAddress(LIMIT_KIND.Request)
  read(
    @Param('name') name: string,
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: FileResponse
  ): Answer<StreamableFile> {
    for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
    // An answer of "no such file" is not kept either, since the owner would be told it too
    response.setHeader('cache-control', 'no-store')
    return this.images
      .file(name, (key) => this.readers.accessOf(key, () => this.viewerOf(request)))
      .then((found) => {
        if (found === null) throw new NotFoundException('No such file')
        response.setHeader(
          'cache-control',
          found.access === PICTURE_ACCESS.Everyone ? `public, max-age=${OPEN_SECONDS}` : 'private, no-store'
        )
        return new StreamableFile(found.bytes, { type: AVATAR_CONTENT_TYPE, length: found.bytes.length })
      }, rethrowAccountError)
  }

  /** Who asks: a visitor when there is no session, or the user of an account that is active and not being deleted, and what they may see. */
  private async viewerOf(request: CookieRequest): Promise<ImageViewer> {
    const secret = sessionSecretOf(request)
    if (secret === undefined) return VISITOR
    const user = await this.sessions.userOf(secret)
    if (user === null || user.access !== USER_ACCESS.Active || user.eraseAt !== null) return VISITOR
    const held = await this.access.permissionsOf(user.id)
    // The admin area asks for the second factor of the session, and so does the page that shows its pictures
    const reviewsLibrary =
      held.some((permission) => LIBRARY_PAGE_PERMISSIONS.includes(permission)) &&
      (await this.sessions.hasSecondFactor(secret))
    return { userId: user.id, reviewsLibrary }
  }
}
