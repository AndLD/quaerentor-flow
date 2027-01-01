import type { MadePrice, PaymentGateway } from '../application/payment-gateway.js'

/**
 * The gateway of a deployment that has none set (record 0009, task 17.14): the service runs, its plans and prices are kept and shown, and a price is
 * made at a gateway later, when one is set. Nothing is sold through it.
 */
export class NoPaymentGateway implements PaymentGateway {
  makePrice(): Promise<MadePrice | null> {
    return Promise.resolve(null)
  }
}
