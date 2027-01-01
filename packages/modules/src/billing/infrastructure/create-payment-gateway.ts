import { PAYMENT_MODE } from '@quaerentor/contracts'
import { z } from 'zod'
import type { PaymentGateway } from '../application/payment-gateway.js'
import { CreemGateway } from './creem-gateway.js'
import { NoPaymentGateway } from './no-payment-gateway.js'

const given = z.string().default('')

/**
 * The environment values of the payment gateway (record 0009), which the API reads: Creem's key and the secret of its webhook's endpoint, both
 * or none, and the environment they belong to. With none the service runs with no gateway: the prices are shown and nothing is sold.
 */
export const paymentGatewayEnvironment = {
  CREEM_API_KEY: given,
  CREEM_WEBHOOK_SECRET: given,
  /** `test` (the default) or `live`: Creem's two stores, each with its own key. */
  CREEM_ENVIRONMENT: z.enum([PAYMENT_MODE.Test, PAYMENT_MODE.Live]).default(PAYMENT_MODE.Test)
}

export interface PaymentGatewayValues {
  readonly CREEM_API_KEY: string
  readonly CREEM_WEBHOOK_SECRET: string
  readonly CREEM_ENVIRONMENT: (typeof PAYMENT_MODE)[keyof typeof PAYMENT_MODE]
}

/** The gateway the values name: Creem's adapter with both values, none with neither; one without the other is refused before anything starts. */
export function createPaymentGateway(values: PaymentGatewayValues): PaymentGateway {
  const { CREEM_API_KEY: apiKey, CREEM_WEBHOOK_SECRET: webhookSecret, CREEM_ENVIRONMENT: environment } = values
  if (apiKey === '' && webhookSecret === '') return new NoPaymentGateway()
  if (apiKey === '' || webhookSecret === '') {
    throw new Error('CREEM_API_KEY and CREEM_WEBHOOK_SECRET are set together, or neither')
  }
  return new CreemGateway({ environment, apiKey, webhookSecret })
}
