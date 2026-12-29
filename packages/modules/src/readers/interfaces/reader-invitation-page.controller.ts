import { Body, Controller, Header, HttpCode, Inject, NotFoundException, Post } from '@nestjs/common'
import { type OpenReaderInvitation, openReaderInvitationSchema, type ReaderInvitationPage } from '@quaerentor/contracts'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { READER_LINKS, type ReaderLinks } from '../application/reader-links.js'

/**
 * What an invitation link opens, for the page of the website that a person with no account opens (task 27.5). Open to everyone, so each address is
 * limited, and the code is in the body, never in an address, so that no log holds it. A cancelled, an unknown and a malformed code answer alike.
 */
@Controller('reader-invitations')
export class ReaderInvitationPageController {
  constructor(@Inject(READER_LINKS) private readonly links: ReaderLinks) {}

  @Post('open')
  @LimitedByAddress(LIMIT_KIND.Page)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  open(
    @Body(new ZodValidationPipe(openReaderInvitationSchema)) { code }: OpenReaderInvitation
  ): Answer<ReaderInvitationPage> {
    return this.links.read(code).then((link) => {
      if (link === null) throw new NotFoundException('This link does not work')
      return link
    })
  }
}
