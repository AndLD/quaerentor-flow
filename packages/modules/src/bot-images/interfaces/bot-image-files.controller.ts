import { Controller, Get, Inject, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common'
import { AVATAR_CONTENT_TYPE } from '@quaerentor/contracts'
import { rethrowAccountError } from '../../accounts/index.js'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import type { Answer } from '../../nest/index.js'
import { BOT_IMAGES, type BotImages } from '../application/bot-images.js'

/** The part of an HTTP answer that the handler of a file sets itself. */
interface FileResponse {
  setHeader(name: string, value: string): void
}

/** As an avatar is served: kept for good (a new picture has a new name), read as nothing but a picture, and running nothing. */
const FILE_HEADERS = {
  'cache-control': 'public, max-age=31536000, immutable',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'"
} as const

/** The pictures of the bots' profiles, with no sign-in: a name is an id no one can guess (the route `getBotImageFile`). */
@Controller('files/bot-images')
export class BotImageFilesController {
  constructor(@Inject(BOT_IMAGES) private readonly images: BotImages) {}

  @Get(':name')
  @LimitedByAddress(LIMIT_KIND.Request)
  read(@Param('name') name: string, @Res({ passthrough: true }) response: FileResponse): Answer<StreamableFile> {
    return this.images.file(name).then((bytes) => {
      if (bytes === null) throw new NotFoundException('No such file')
      for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
      return new StreamableFile(bytes, { type: AVATAR_CONTENT_TYPE, length: bytes.length })
    }, rethrowAccountError)
  }
}
