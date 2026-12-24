import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import {
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Req,
  Res,
  UnauthorizedException
} from '@nestjs/common'
import { MaintenanceExempt } from '../../nest/index.js'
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

/** What the controller needs of the response: SNS sends the password of an address only after a challenge, so a refusal names the scheme. */
interface Challenged {
  setHeader(name: string, value: string): unknown
}

/** What SES tells by SNS of the emails it was given (task 15.5): the address of the subscription holds the secret as its basic-auth password. */
@Controller('notifications')
export class EmailEventsController {
  constructor(
    @Inject(EMAIL_EVENTS) private readonly events: EmailEvents,
    @Inject(EMAIL_EVENTS_SECRET) private readonly secret: string
  ) {}

  // The sender's report of what became of an email is not a change a user makes: it is taken during a maintenance too (task 14.6)
  @Post('email-events')
  @MaintenanceExempt()
  @HttpCode(200)
  async take(
    @Req() request: IncomingMessage,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) response: Challenged
  ): Promise<Record<string, never>> {
    // Without a secret the route is not there
    if (this.secret === '') throw new NotFoundException()
    const expected = `Basic ${Buffer.from(`sns:${this.secret}`).toString('base64')}`
    if (authorization === undefined || !timingSafeEqual(digestOf(authorization), digestOf(expected))) {
      response.setHeader('WWW-Authenticate', 'Basic realm="sns"')
      throw new UnauthorizedException()
    }
    // A message that is not SNS's own, or not of the service's topic, is not told to SNS apart from a refusal: the answer is the same
    if (!(await this.events.take(await textOf(request)))) throw new ForbiddenException()
    return {}
  }
}
