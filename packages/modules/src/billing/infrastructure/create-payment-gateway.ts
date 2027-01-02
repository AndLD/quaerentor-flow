import { PAYMENT_MODE, type PaymentMode } from '@quaerentor/contracts'
import { z } from 'zod'
import type { PaymentGateway } from '../application/payment-gateway.js'
import { CreemGateway } from './creem-gateway.js'
import { NoPaymentGateway } from './no-payment-gateway.js'

const given = z.string().default('')

/**
 * The environment values of the payment gateway (record 0009), which the API reads: for each of Creem's two stores, its key and the secret of the
 * webhook's endpoint that points at that store's route (`/api/billing/webhook` for live, `/api/billing/webhook/test` for test), both or none. With
 * neither pair nothing is sold; with the test pair alone the page of test payments works and buying stays closed (17.15). The addresses of the
 * API are Creem's own unless a test points them at a stand-in.
 */
export const paymentGatewayEnvironment = {
  CREEM_LIVE_API_KEY: given,
  CREEM_LIVE_WEBHOOK_SECRET: given,
  CREEM_TEST_API_KEY: given,
  CREEM_TEST_WEBHOOK_SECRET: given,
  CREEM_LIVE_API_URL: z.url().optional(),
  CREEM_TEST_API_URL: z.url().optional()
}

export interface PaymentGatewayValues {
  readonly CREEM_LIVE_API_KEY: string
  readonly CREEM_LIVE_WEBHOOK_SECRET: string
  readonly CREEM_TEST_API_KEY: string
  readonly CREEM_TEST_WEBHOOK_SECRET: string
  readonly CREEM_LIVE_API_URL?: string | undefined
  readonly CREEM_TEST_API_URL?: string | undefined
}

/** The two stores of the gateway, each a gateway of its own to the service (17.15): the live one the users buy through, and the test one. */
export interface PaymentGateways {
  readonly live: PaymentGateway
  readonly test: PaymentGateway
}

/**
 * How a key of Creem's test store begins, and a live key never does. Not proved: 17.1 saw the test key begin `creem_te`, and no live key has been
 * seen; a key the check takes wrongly stops the API at its start with the name of the value, never a key in the wrong store.
 */
export const CREEM_TEST_KEY_PREFIX = 'creem_test_'

/** The environment's names of one store's values, for the messages that refuse them. */
const NAMES: Readonly<Record<PaymentMode, { key: string; secret: string }>> = {
  [PAYMENT_MODE.Live]: { key: 'CREEM_LIVE_API_KEY', secret: 'CREEM_LIVE_WEBHOOK_SECRET' },
  [PAYMENT_MODE.Test]: { key: 'CREEM_TEST_API_KEY', secret: 'CREEM_TEST_WEBHOOK_SECRET' }
}

/**
 * The gateway of one store: Creem's adapter with both values, none with neither. One without the other, a test key in the live store's place and a
 * live key in the test store's place are refused before anything starts, and so is one webhook secret for both stores.
 */
function storeOf(mode: PaymentMode, apiKey: string, webhookSecret: string, apiUrl: string | undefined): PaymentGateway {
  const names = NAMES[mode]
  if (apiKey === '' && webhookSecret === '') return new NoPaymentGateway()
  if (apiKey === '' || webhookSecret === '')
    throw new Error(`${names.key} and ${names.secret} are set together, or neither`)
  if (apiKey.startsWith(CREEM_TEST_KEY_PREFIX) !== (mode === PAYMENT_MODE.Test)) {
    throw new Error(`${names.key} holds a key of the ${mode === PAYMENT_MODE.Test ? 'live' : 'test'} store`)
  }
  return new CreemGateway({ environment: mode, apiKey, webhookSecret, ...(apiUrl !== undefined && { apiUrl }) })
}

/** The live store and the test store the values name; a value in the wrong store's place stops the API at its start. */
export function createPaymentGateways(values: PaymentGatewayValues): PaymentGateways {
  if (
    values.CREEM_LIVE_WEBHOOK_SECRET !== '' &&
    values.CREEM_LIVE_WEBHOOK_SECRET === values.CREEM_TEST_WEBHOOK_SECRET
  ) {
    throw new Error(
      'CREEM_LIVE_WEBHOOK_SECRET and CREEM_TEST_WEBHOOK_SECRET are the same: each store signs with its own'
    )
  }
  return {
    live: storeOf(
      PAYMENT_MODE.Live,
      values.CREEM_LIVE_API_KEY,
      values.CREEM_LIVE_WEBHOOK_SECRET,
      values.CREEM_LIVE_API_URL
    ),
    test: storeOf(
      PAYMENT_MODE.Test,
      values.CREEM_TEST_API_KEY,
      values.CREEM_TEST_WEBHOOK_SECRET,
      values.CREEM_TEST_API_URL
    )
  }
}
