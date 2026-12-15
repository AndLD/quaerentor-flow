import { Controller, Get, Inject, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common'
import { AVATAR_CONTENT_TYPE } from '@quaerentor/contracts'
import type { Answer } from '../../nest/index.js'
import { ACCOUNT_SETTINGS, type AccountSettings } from '../application/account-settings.js'
import { rethrowAccountError } from './account-error.js'

/** The part of an HTTP answer that the handler of a file sets itself. */
interface FileResponse {
  setHeader(name: string, value: string): void
}

/**
 * What a browser may do with an avatar: keep it for good (the name of a new picture is new), never read it as anything but a picture, and
 * run nothing from it. They are set once the file is found, so that an answer of 404 is never cached for a year.
 */
const FILE_HEADERS = {
  'cache-control': 'public, max-age=31536000, immutable',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'"
} as const

/** The files the service serves from its storage, with no sign-in: a name is an id no one can guess (the route `getAvatarFile`). */
@Controller('files')
export class FilesController {
  constructor(@Inject(ACCOUNT_SETTINGS) private readonly settings: AccountSettings) {}

  @Get('avatars/:name')
  avatar(@Param('name') name: string, @Res({ passthrough: true }) response: FileResponse): Answer<StreamableFile> {
    return this.settings.avatar(name).then((bytes) => {
      if (bytes === null) throw new NotFoundException('No such file')
      for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
      return new StreamableFile(bytes, { type: AVATAR_CONTENT_TYPE, length: bytes.length })
    }, rethrowAccountError)
  }
}
