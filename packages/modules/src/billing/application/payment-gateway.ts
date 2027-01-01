import type { PlanPeriod } from '@quaerentor/contracts'

/** The token of the `PaymentGateway` port among the providers. */
export const PAYMENT_GATEWAY = Symbol('PaymentGateway')

/** A price to be made at the gateway, in the service's own words: the service's id of the price is the key that makes the call safe to repeat. */
export interface PriceToMake {
  /** The service's id of the price: asking twice with it makes one price, so a retry after a lost answer is harmless. */
  readonly priceId: string
  readonly planId: string
  readonly period: PlanPeriod
  readonly amountCents: number
  readonly currency: string
}

/** What the gateway knows of a price it made: the gateway's name and its own id of the price. */
export interface MadePrice {
  readonly gateway: string
  readonly gatewayPriceId: string
}

/** The gateway refused, or could not be reached: no price was made, and the caller changes nothing. */
export class GatewayRefused extends Error {
  constructor(reason: string, options?: { cause: unknown }) {
    super(`The payment gateway did not make the price: ${reason}`, options)
    this.name = 'GatewayRefused'
  }
}

/**
 * The payment gateway, the seller of record (record 0009), as the service speaks of it: its words only, and nothing of the gateway's SDK, names, states
 * or ids (its adapter alone knows them). Task 17.2 needs the making of a price; the checkout, the changes of a plan, the customer's page, the refunds
 * and the webhooks come with the subscriptions (17.3) and are added to this port there.
 */
export interface PaymentGateway {
  /**
   * Makes the price of a plan for a period and answers how the gateway knows it; nothing when no gateway is set, and the price then waits for one
   * (the service runs with no gateway, and a price made so is marked as not known there). It throws `GatewayRefused` when the gateway says no.
   */
  makePrice(price: PriceToMake): Promise<MadePrice | null>
}
