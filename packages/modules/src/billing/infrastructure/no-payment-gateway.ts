import { LOWEST_PRICE_CENTS } from '@quaerentor/contracts'
import {
  EventRefused,
  GatewayRefused,
  NO_GATEWAY,
  type GatewayEvent,
  type GatewaySubscription,
  type MadeCheckout,
  type MadeCustomerPage,
  type MadePrice,
  type PaymentGateway,
  type SignedCall,
  type PaymentLoss
} from '../application/payment-gateway.js'

const NOT_SET = 'no payment gateway is set'

/**
 * The gateway of a deployment that has none set (record 0009, task 17.14): the service runs, its plans and prices are kept and shown, and a price is
 * made at a gateway later, when one is set. Nothing is sold through it, and no call of a gateway is taken.
 */
export class NoPaymentGateway implements PaymentGateway {
  readonly name = NO_GATEWAY
  readonly lowestPaymentCents = LOWEST_PRICE_CENTS
  readonly changesWhileDiscounted = false
  readonly mode = null

  makePrice(): Promise<MadePrice | null> {
    return Promise.resolve(null)
  }

  startCheckout(): Promise<MadeCheckout> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  changePlan(): Promise<GatewaySubscription> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  cancel(): Promise<GatewaySubscription> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  readSubscription(): Promise<GatewaySubscription | null> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  subscriptionIds(): Promise<readonly string[]> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  paymentLosses(): Promise<ReadonlyMap<string, PaymentLoss>> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  customerPage(): Promise<MadeCustomerPage> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }

  readEvent(): GatewayEvent {
    throw new EventRefused(NOT_SET)
  }

  testEvent(): Promise<SignedCall> {
    return Promise.reject(new GatewayRefused(NOT_SET))
  }
}
