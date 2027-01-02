// The catalog of what reads or writes to the outside around the door (record 0015, task 28.3): every request that reads from outside goes through the
// door of the search module (turns, limits, tries and counts for each source). A file may send a request of its own only when it is listed here, with the
// reason; the rule `door/reads-from-outside-through-the-door` refuses anything else, and `outside-door.test.mjs` refuses a listed file that does not exist
// or does not need its place any more.

/** @typedef {{ file: string, reason: string }} Around */

const TELEGRAM =
  'the Bot API of Telegram: the sending of posts and the care of a bot and its channel, which have their own pace and waits (record 0015); the reading of Telegram comes in 0.4.0 (phase 23) through the door'

/** @type {Around[]} */
export const AROUND_THE_DOOR = [
  {
    file: 'packages/modules/src/search/infrastructure/data-requests/https-guarded-fetcher.ts',
    reason: 'the guarded request itself, which the door wraps: it is what goes out'
  },
  {
    file: 'packages/modules/src/search/infrastructure/data-requests/operator-stub.ts',
    reason:
      'builds the guarded request for the stub that an operator gave a provider on this machine (a test, a local run)'
  },
  {
    file: 'packages/modules/src/search/data-requests.module.ts',
    reason: 'builds the guarded request that the door of the process wraps, and nothing else asks it directly'
  },
  {
    file: 'packages/modules/src/search/infrastructure/outside/fetcher-tls.ts',
    reason: 'the first check of a fetching server proves its certificate by a call to the server itself (28.10)'
  },
  {
    file: 'packages/modules/src/search/infrastructure/outside/remote-guarded-fetcher.ts',
    reason: "the door's remote transport: it sends the steps of a request to a fetching server (28.4)"
  },
  {
    file: 'apps/runner/src/create-fetcher.ts',
    reason:
      'the fetching server (28.4): the far end of the door, which fetches what the main server asks and nothing else'
  },
  {
    file: 'packages/modules/src/search/infrastructure/key-check-of.ts',
    reason:
      'the check of a key that a user saves, once, with its provider: the answer is the verdict on the key and not a read of a source, and the check must be told at once, with no turn to wait for'
  },
  {
    file: 'packages/modules/src/service-keys/infrastructure/keyed-fetch.ts',
    reason:
      "the requests of the language model with the keys of the service (Gemini), whose limits are tokens and belong to a key (record 0015); Tavily's are sent through the door, by the send that the door gives"
  },
  {
    file: 'packages/modules/src/writing/infrastructure/gemini/gemini-language-model.ts',
    reason: 'the requests of the language model, whose limits are tokens and belong to a key (record 0015)'
  },
  {
    file: 'packages/modules/src/accounts/infrastructure/cognito-hosted-sign-in.ts',
    reason: 'the sign-in: the identity provider'
  },
  {
    file: 'packages/modules/src/accounts/infrastructure/cognito-token-verifier.ts',
    reason: 'the sign-in: the keys of the identity provider'
  },
  {
    file: 'packages/modules/src/notifications/infrastructure/confirm-subscription.ts',
    reason: 'the emails: the confirmation of the subscription to the notices of the email sender'
  },
  {
    file: 'packages/modules/src/notifications/infrastructure/sns-certificates.ts',
    reason: 'the emails: the certificate that signs the notices of the email sender'
  },
  {
    file: 'packages/modules/src/billing/infrastructure/creem-gateway.ts',
    reason:
      'the payments: the checkouts, the changes of a plan and the cancellations at the payment gateway (record 0009), which a user or an admin asks for and waits on; nothing is read of a source'
  },
  { file: 'packages/modules/src/bots/infrastructure/telegram-channel-check.ts', reason: TELEGRAM },
  { file: 'packages/modules/src/publishing/infrastructure/telegram-publisher.ts', reason: TELEGRAM },
  { file: 'packages/modules/src/telegram-bots/infrastructure/http-telegram-bots-api.ts', reason: TELEGRAM },
  { file: 'packages/modules/src/service-bot/infrastructure/http-bot-api.ts', reason: TELEGRAM },
  { file: 'packages/modules/src/migration/infrastructure/telegram-chat-directory.ts', reason: TELEGRAM },
  { file: 'packages/modules/src/notifications/infrastructure/telegram-alarm-channel.ts', reason: TELEGRAM }
]

/** The libraries that send a request of their own, other than the global `fetch`: refused in a file that is not listed. */
export const REQUEST_LIBRARIES = [
  /^undici($|\/)/,
  /^axios($|\/)/,
  /^got($|\/)/,
  /^node-fetch($|\/)/,
  /^ky($|\/)/,
  /^superagent($|\/)/,
  /^needle($|\/)/
]

/** The modules of Node whose `request` and `get` send one (a server and its types are no harm). */
export const NODE_HTTP_MODULES = /^(node:)?https?$|^(node:)?http2$/

/** What of those modules sends: the other names (`createServer`, `IncomingMessage`) are no request. */
export const SENDING_NAMES = ['request', 'get', 'connect']
