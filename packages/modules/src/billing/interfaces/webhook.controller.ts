import type { IncomingMessage } from 'node:http'
import {
  Controller,
  HttpCode,
  Inject,
  type RawBodyRequest,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common'
import type { WebhookReceived } from '@quaerentor/contracts'
import { describeError } from '@quaerentor/kernel'
import { type Answer, MaintenanceExempt } from '../../nest/index.js'
import { EventRefused } from '../application/payment-gateway.js'
import {
  type BillingWarnings,
  SUBSCRIPTIONS,
  type Subscriptions,
  TEST_SUBSCRIPTIONS
} from '../application/subscriptions.js'

/** The token of what the webhook's route writes a handling that failed to. */
export const WEBHOOK_WARNINGS = Symbol('WebhookWarnings')

const RECEIVED: WebhookReceived = { received: true }

/** The headers of a request as text, each by its name in lower case (Node gives them so). */
const headersOf = (request: IncomingMessage): Record<string, string | undefined> =>
  Object.fromEntries(
    Object.entries(request.headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(',') : value])
  )

/**
 * The payment gateway's calls (task 17.3, record 0009): the signature is checked on the raw body, the event is stored and answered, and only then
 * handled, once by its id and in any order; what the handling leaves is taken by the job of the billing. The gateway's events are not a change a
 * user makes, so they are taken during a maintenance too. Each store has a route of its own (17.15): the live store's events are checked with the
 * live secret alone and the test store's with the test secret alone, so that an event signed for one mode is refused by the other's route.
 */
@Controller('billing')
export class WebhookController {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly live: Subscriptions,
    @Inject(TEST_SUBSCRIPTIONS) private readonly test: Subscriptions,
    @Inject(WEBHOOK_WARNINGS) private readonly warnings: BillingWarnings
  ) {}

  @Post('webhook')
  @MaintenanceExempt()
  @HttpCode(200)
  receive(@Req() request: RawBodyRequest<IncomingMessage>): Answer<WebhookReceived> {
    return this.take(this.live, request)
  }

  @Post('webhook/test')
  @MaintenanceExempt()
  @HttpCode(200)
  receiveTest(@Req() request: RawBodyRequest<IncomingMessage>): Answer<WebhookReceived> {
    return this.take(this.test, request)
  }

  private take(subscriptions: Subscriptions, request: RawBodyRequest<IncomingMessage>): Answer<WebhookReceived> {
    if (!subscriptions.hasGateway) throw new ServiceUnavailableException('No payment gateway is set')
    if (request.rawBody === undefined) throw new UnauthorizedException('No body to check the signature on')
    return subscriptions.receive(request.rawBody, headersOf(request)).then(
      (key) => {
        // Handled after the answer: the gateway waits only for the event to be stored
        setImmediate(() => {
          subscriptions.handle(key).catch((error: unknown) => {
            this.warnings.warn(`The event ${key.id} of ${key.gateway} was not handled: ${describeError(error)}`)
          })
        })
        return RECEIVED
      },
      (error: unknown) => {
        if (error instanceof EventRefused) throw new UnauthorizedException(error.message)
        throw error
      }
    )
  }
}
