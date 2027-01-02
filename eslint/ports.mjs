// The catalog of the ports and their adapters (record 0002): each outside SDK may be imported only under the folders of its adapter. Another
// provider is one more adapter; a new SDK is added here with the port it serves, or the lint rule refuses it nowhere and everywhere.

const MODULES = '^packages/modules/src'
const infrastructureOf = (...modules) => new RegExp(`${MODULES}/(${modules.join('|')})/infrastructure/`)

/** @typedef {{ port: string, sdks: RegExp[], adapters: RegExp[] }} Port */

/** @type {Port[]} */
export const PORTS = [
  { port: 'JobQueue', sdks: [/^bullmq($|\/)/, /^ioredis($|\/)/], adapters: [new RegExp(`${MODULES}/queue/`)] },
  {
    port: 'the store (the repositories of every module)',
    sdks: [/^@prisma\//, /^pg($|\/)/, /(^|\/)generated\/prisma\//],
    adapters: [new RegExp(`${MODULES}/database/`), infrastructureOf('[^/]+')]
  },
  { port: 'Logger', sdks: [/^pino($|\/)/], adapters: [new RegExp(`${MODULES}/logging/`)] },
  { port: 'WebSearch', sdks: [/^@tavily\//], adapters: [infrastructureOf('search')] },
  { port: 'LanguageModel', sdks: [/^@google\/genai($|\/)/], adapters: [infrastructureOf('writing', 'library')] },
  {
    port: 'NetworkPublisher, AlarmChannel',
    sdks: [/^grammy($|\/)/, /^@grammyjs\//],
    adapters: [infrastructureOf('publishing', 'notifications')]
  },
  { port: 'EmailSender', sdks: [/^@aws-sdk\/client-ses/], adapters: [infrastructureOf('notifications', 'accounts')] },
  {
    port: 'IdentityProvider',
    sdks: [/^@aws-sdk\/client-cognito/, /^aws-jwt-verify($|\/)/],
    adapters: [infrastructureOf('accounts')]
  },
  {
    port: 'FileStorage',
    sdks: [/^@aws-sdk\/client-s3($|\/)/, /^@aws-sdk\/s3-/],
    adapters: [infrastructureOf('accounts', 'site')]
  },
  {
    port: 'ErrorReporter',
    sdks: [/^@sentry\//],
    // The API's and the runner's adapter, and the website's own (its server and its browser side): the website imports no module of the service
    adapters: [new RegExp(`${MODULES}/errors/`), /^apps\/web\/src\/lib\/errors\//]
  },
  {
    port: 'PaymentGateway',
    sdks: [/^@paddle\//, /^creem($|\/)/, /^@creem_io\//],
    adapters: [infrastructureOf('billing')]
  }
]

/** An SDK of a provider that no port names yet: refused until its port is in the catalog. */
export const UNLISTED_SDKS = [/^@aws-sdk\//, /^openai($|\/)/, /^@anthropic-ai\//, /^stripe($|\/)/, /^mongodb($|\/)/]
