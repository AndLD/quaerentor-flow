import { Controller, Get, Header, Inject, Req } from '@nestjs/common'
import type { ContentAccess } from '@quaerentor/contracts'
import { type CookieRequest, sessionSecretOf } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { CONTENT_VISIBILITY, type ContentVisibility } from '../application/content-visibility.js'

/**
 * What the public content of the website lets the person who asks open (the route `getContentAccess`), open to everyone and never cached: the
 * answer follows the cookie of the session, and a switch of an admin works at once.
 */
@Controller('site/content')
export class ContentController {
  constructor(@Inject(CONTENT_VISIBILITY) private readonly content: ContentVisibility) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('Vary', 'Cookie')
  read(@Req() request: CookieRequest): Answer<ContentAccess> {
    return this.content.accessFor(sessionSecretOf(request))
  }
}
