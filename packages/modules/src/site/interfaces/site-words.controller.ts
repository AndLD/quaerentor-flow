import { Controller, Get, Header, Inject, NotFoundException, Param, Req, Res, StreamableFile } from '@nestjs/common'
import { SITE_PHOTO_CONTENT_TYPE, siteTextScopeSchema, type SiteWords } from '@quaerentor/contracts'
import { type CookieRequest, sessionSecretOf } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { SITE_CONTENT, type SiteContent } from '../application/site-content.js'
import { rethrowSiteError } from './site-error.js'

/**
 * What a browser may do with a photo: keep it for good (a new photo has a new name), never read it as anything but a picture, and run nothing
 * from it. They are set once the file is found, so that an answer of 404 is never cached for a year.
 */
const FILE_HEADERS = {
  'cache-control': 'public, max-age=31536000, immutable',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'"
} as const

/** The part of an HTTP answer that the handler of a file sets itself. */
interface FileResponse {
  setHeader(name: string, value: string): void
}

/**
 * The words of the website that visitors read (task 14.10): open to everyone and never cached here, since the social project's group follows
 * the cookie of the session and a save of an admin works at once. The web app caches the landing page's group for a short time itself.
 */
@Controller()
export class SiteWordsController {
  constructor(@Inject(SITE_CONTENT) private readonly content: SiteContent) {}

  @Get('site/texts/:scope')
  @Header('Cache-Control', 'no-store')
  @Header('Vary', 'Cookie')
  read(@Param('scope') scope: string, @Req() request: CookieRequest): Answer<SiteWords> {
    const known = siteTextScopeSchema.safeParse(scope)
    if (!known.success) throw new NotFoundException('No such content')
    return this.content.wordsOf(known.data, sessionSecretOf(request)).catch(rethrowSiteError)
  }

  @Get('files/site/:name')
  photo(@Param('name') name: string, @Res({ passthrough: true }) response: FileResponse): Answer<StreamableFile> {
    return this.content.photo(name).then((bytes) => {
      if (bytes === null) throw new NotFoundException('No such file')
      for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
      return new StreamableFile(bytes, { type: SITE_PHOTO_CONTENT_TYPE, length: bytes.length })
    }, rethrowSiteError)
  }
}
