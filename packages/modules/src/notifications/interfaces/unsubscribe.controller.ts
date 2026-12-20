import { Body, Controller, HttpCode, Inject, NotFoundException, Post, Query } from '@nestjs/common'
import { type Unsubscribed, unsubscribeSchema } from '@quaerentor/contracts'
import { NOTIFICATION_CHANNEL } from '@quaerentor/kernel'
import { NOTIFICATION_CHOICES, type NotificationChoices } from '../application/notification-choices.js'
import { UNSUBSCRIBE_LINKS, type UnsubscribeLinks } from '../application/unsubscribe-links.js'

/** The link of an email that stops a group of emails (the route `unsubscribeFromNotifications`): no session, the token is the proof. */
@Controller('notifications')
export class UnsubscribeController {
  constructor(
    @Inject(UNSUBSCRIBE_LINKS) private readonly links: UnsubscribeLinks,
    @Inject(NOTIFICATION_CHOICES) private readonly choices: NotificationChoices
  ) {}

  /** A mail program's one click posts to the address with its token and a body of its own; the page posts the token. */
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@Query('token') fromAddress: unknown, @Body() body: unknown): Promise<Unsubscribed> {
    const token = typeof fromAddress === 'string' ? fromAddress : unsubscribeSchema.safeParse(body).data?.token
    const found = token === undefined ? null : this.links.read(token)
    if (found === null) throw new NotFoundException('No such link')
    const refused = await this.choices.choose(found.userId, {
      scope: 'group',
      group: found.group,
      channel: NOTIFICATION_CHANNEL.Email,
      enabled: false
    })
    if (refused !== null) throw new NotFoundException('No such link')
    return { group: found.group }
  }
}
