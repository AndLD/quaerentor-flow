import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Req,
  UnauthorizedException
} from '@nestjs/common'
import { EMAIL_EVENTS, type EmailEvents } from '../application/email-events.js'
import { EMAIL_EVENTS_SECRET } from '../application/email-settings.js'

/** SNS posts as text, and a message is a few kilobytes at most. */
const MAX_BYTES = 256 * 1024

const digestOf = (text: string): Buffer => createHash('sha256').update(text).digest()

async function textOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BYTES) break
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** What SES tells by SNS of the emails it was given (task 15.5): the address of the subscription holds the secret as its basic-auth password. */
@Controller('notifications')
export class EmailEventsController {
  constructor(
    @Inject(EMAIL_EVENTS) private readonly events: EmailEvents,
    @Inject(EMAIL_EVENTS_SECRET) private readonly secret: string
  ) {}

  @Post('email-events')
  @HttpCode(200)
  async take(
    @Req() request: IncomingMessage,
    @Headers('authorization') authorization: string | undefined
  ): Promise<Record<string, never>> {
    // Without a secret the route is not there
    if (this.secret === '') throw new NotFoundException()
    const expected = `Basic ${Buffer.from(`sns:${this.secret}`).toString('base64')}`
    if (authorization === undefined || !timingSafeEqual(digestOf(authorization), digestOf(expected)))
      throw new UnauthorizedException()
    await this.events.take(await textOf(request))
    return {}
  }
}
