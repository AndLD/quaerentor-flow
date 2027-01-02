// The backend of the web's end-to-end specs (record 0007): the API as it is built, with a PostgreSQL and a Redis in containers and a stub of
// Cognito in place of the user pool and a stub of an S3-compatible bucket in place of the storage of the avatars. Playwright starts it as a web server and stops it with SIGTERM, which stops all it started.
//
//   node apps/api/test/e2e/support/backend.mjs
//
// A runner, as it is built, runs the bots that a spec moves into its group, with the outside services stubbed (run-services.mjs); a bot of the
// default group stays queued, so no spec asks a real service for anything.
//
// Needs the builds of the API and of the runner (`dist/main.js` of each) and Docker. The stubs are the ones of the API's own tests, run as they are by Node's type stripping.
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { MAINTENANCE_TASK, maintenanceQueue, stageQueue } from '@quaerentor/contracts'
import { createDatabase } from '@quaerentor/modules/database'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { createServiceKeys } from '@quaerentor/modules/service-keys'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { RedisContainer } from '@testcontainers/redis'
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider'
import { preSignUpWith } from '../../../../../deploy/terraform/identity/pre-sign-up/index.mjs'
import { CognitoStub } from '../../../../../packages/modules/test/support/accounts/cognito-stub.ts'
import { CREEM_PRODUCTS } from '../../../../../packages/modules/test/support/creem-stub.ts'
import { RunServices } from './run-services.mjs'
import { startCreemStandIn } from './creem-stand-in.mjs'
import { S3Stub } from '../../../../../packages/modules/test/support/accounts/s3-stub.ts'

const API_PORT = process.env.E2E_API_PORT ?? '3101'
const COGNITO_PORT = Number(process.env.E2E_COGNITO_PORT ?? '3103')
const FILES_PORT = Number(process.env.E2E_FILES_PORT ?? '3104')
// The address the browser opens the site at, which a sign-in with Google comes back to
const SITE_URL = process.env.E2E_SITE_URL ?? 'http://localhost:3100'
const ADMIN_PORT = Number(process.env.E2E_ADMIN_PORT ?? '3105')
// The stand-ins of Creem's live store (task 17.7) and of its test store (task 17.15), each with the secret of its own webhook
const CREEM_PORT = Number(process.env.E2E_CREEM_PORT ?? '3107')
const CREEM_TEST_PORT = Number(process.env.E2E_CREEM_TEST_PORT ?? '3109')
const CREEM_SECRETS = { live: 'whsec_e2e_live', test: 'whsec_e2e_test' }
const RUNNER_HEALTH_PORT = process.env.E2E_RUNNER_HEALTH_PORT ?? '3106'
/** The service's own Telegram bot of the stubs. */
const SERVICE_BOT = { name: 'flow_e2e_bot', token: '555:service-bot-of-the-specs' }
/** The runner group that the specs' runner takes; a bot is in the default one until a spec moves it. */
const RUNNER_GROUP = 'web-e2e'
const POSTGRES_IMAGE = 'docker.io/library/postgres:17-alpine'
const REDIS_IMAGE = 'docker.io/library/redis:8-alpine'
const API_ENTRY = fileURLToPath(new URL('../../../dist/main.js', import.meta.url))
// The outside API of the specs' data requests (local-data-api.mjs): loaded into the API's process of the specs only
const LOCAL_DATA_API = new URL('./local-data-api.mjs', import.meta.url).href
const RUNNER_ENTRY = fileURLToPath(new URL('../../../../runner/dist/main.js', import.meta.url))

const stoppers = []
let stopping = false

async function stop(code) {
  if (stopping) return
  stopping = true
  for (const stopOne of stoppers.reverse()) await stopOne().catch(() => undefined)
  process.exit(code)
}

/** Starts a built process, stopped with the backend; its ending by itself is a failure of the specs, not a stop. */
function start(entry, env, options = []) {
  const child = spawn(process.execPath, [...options, entry], {
    stdio: 'inherit',
    // The languages in preview (task 26.6): a run that sets them offers them to the API and the runner too, as the web's build does
    env: {
      PATH: process.env.PATH,
      ...(process.env.PREVIEW_LANGUAGES === 'true' && { PREVIEW_LANGUAGES: 'true' }),
      ...env
    }
  })
  stoppers.push(
    () =>
      new Promise((resolve) => {
        child.once('exit', resolve)
        child.kill('SIGTERM')
      })
  )
  child.once('exit', (code) => {
    if (!stopping) void stop(code ?? 1)
  })
}

/** Waits until the API answers that it is ready: it has migrated the store then, which the runner needs. */
async function apiIsReady() {
  while (!stopping) {
    const ready = await fetch(`http://127.0.0.1:${API_PORT}/api/ready`).then(
      ({ ok }) => ok,
      () => false
    )
    if (ready) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

process.on('SIGTERM', () => void stop(0))
process.on('SIGINT', () => void stop(0))

try {
  const cognito = await new CognitoStub().start(COGNITO_PORT)
  stoppers.push(() => cognito.stop())
  // The pool's own pages with the stub of Google, and the pool's real pre-sign-up trigger, which links the accounts of one email
  cognito.callbackUrls.push(`${SITE_URL}/api/session/google/callback`)
  cognito.preSignUp = preSignUpWith(
    new CognitoIdentityProviderClient({
      region: 'eu-central-1',
      endpoint: cognito.url,
      credentials: { accessKeyId: 'stub', secretAccessKey: 'stub' }
    })
  )
  const files = await new S3Stub().start(FILES_PORT)
  stoppers.push(() => files.stop())
  const services = await new RunServices().start()
  stoppers.push(() => services.stop())
  const secrets = generateSecretKeyPair('web-e2e')
  const postgres = await new PostgreSqlContainer(POSTGRES_IMAGE).start()
  stoppers.push(() => postgres.stop())
  const redis = await new RedisContainer(REDIS_IMAGE).start()
  stoppers.push(() => redis.stop())

  const database = postgres.getConnectionUri()

  // What an admin does in the admin area to come (13.x): the specs ask here to raise the bots of an account, or to move an account onto the
  // waiting list and approve it (13.9), as that area will. The switches of the sign-up are left alone: they would close it to every spec. They
  // also ask here to move a bot into the group of the specs' runner, and which texts the bot of a token has sent
  const db = createDatabase(database)
  stoppers.push(() => db.$disconnect())
  const queue = new BullMqJobQueue(redis.getConnectionUrl())
  stoppers.push(() => queue.close())
  // Creem's two stores as the documentation shows them, in memory (tasks 17.7, 17.15), each a stand-in of its own with its own secret: a spec brings a
  // subscription in by a signed event, as Creem would, and changes and cancels it on the page; the page of a checkout pays it with no field of a card and
  // sends the event to the API's route of that store. Nothing of it is a real store's
  /**
   * The store of the stand-in sells each product at the price the service's catalog has now, as a store kept in step with the catalog would (the file
   * `deploy/creem` says how it is kept): the specs of the plans change a price and put it back, and the adapter refuses a price that its store does not
   * sell, which its own tests check.
   */
  const creemSells = new Map()
  const withCatalogPrices = async (path, text) => {
    if (!(path ?? '').startsWith('/v1/products/search')) return text
    const found = JSON.parse(text)
    for (const item of found.items) {
      const [planId, period] = String(item.external_id).split('-')
      const price = await db.planPrice.findFirst({
        where: { planId, period: period === 'yearly' ? 'year' : 'month', retiredAt: null }
      })
      if (price !== null) item.price = price.amountCents
      // A price that a spec is about to set: the store is changed first, as its file says, then the service is told
      const set = creemSells.get(item.external_id)
      if (set !== undefined) item.price = set
    }
    return JSON.stringify(found)
  }
  const creemLive = await startCreemStandIn({
    port: CREEM_PORT,
    mode: 'live',
    secret: CREEM_SECRETS.live,
    webhookUrl: `http://127.0.0.1:${API_PORT}/api/billing/webhook`,
    answerOf: withCatalogPrices
  })
  stoppers.push(() => creemLive.stop())
  const creemTest = await startCreemStandIn({
    port: CREEM_TEST_PORT,
    mode: 'test',
    secret: CREEM_SECRETS.test,
    webhookUrl: `http://127.0.0.1:${API_PORT}/api/billing/webhook/test`,
    answerOf: withCatalogPrices
  })
  stoppers.push(() => creemTest.stop())
  const creem = creemLive.stub
  /**
   * An account buys a plan at Creem as a buyer would: a checkout of the service, paid there, and the signed event that Creem sends, posted to the API's
   * webhook; the answer is the subscription's id at Creem, once the API has made the subscription.
   */
  const subscribeAtCreem = async (email, planId, period) => {
    const user = await db.user.findFirstOrThrow({ where: { email } })
    const price = await db.planPrice.findFirstOrThrow({ where: { planId, period, retiredAt: null } })
    const key = `${planId}-${period === 'month' ? 'monthly' : 'yearly'}`
    const product = CREEM_PRODUCTS.find(({ external_id: each }) => each === key)
    const checkoutId = randomUUID()
    await creem.send('http://creem.stub/v1/checkouts', {
      method: 'POST',
      headers: { 'x-api-key': 'of-the-specs' },
      body: JSON.stringify({
        request_id: checkoutId,
        product_id: product.id,
        customer: { email },
        success_url: `${SITE_URL}/plans?checkout=done`,
        metadata: { checkoutId }
      })
    })
    await db.billingCheckout.create({
      data: {
        id: checkoutId,
        userId: user.id,
        priceId: price.id,
        gateway: 'creem',
        mode: 'live',
        createdAt: new Date()
      }
    })
    const { body, headers } = creem.pay(checkoutId)
    const sent = await fetch(`http://127.0.0.1:${API_PORT}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body
    })
    if (!sent.ok) throw new Error(`The webhook answered ${String(sent.status)}`)
    for (let tries = 0; tries < 100; tries += 1) {
      const made = await db.subscription.findFirst({ where: { userId: user.id } })
      if (made !== null) return made.gatewaySubscriptionId
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('The API made no subscription of the event')
  }

  /**
   * What happens next at Creem to a subscription (a failed renewal, a renewal, an end), as the signed event that Creem sends, posted to the API's webhook;
   * it answers once the API has handled every event it stored, so that what the event told the user is there when the spec looks.
   */
  const happenAtCreem = async (subscriptionId, eventType) => {
    const { body, headers } = creem.happen(subscriptionId, eventType)
    const sent = await fetch(`http://127.0.0.1:${API_PORT}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body
    })
    if (!sent.ok) throw new Error(`The webhook answered ${String(sent.status)}`)
    for (let tries = 0; tries < 100; tries += 1) {
      if ((await db.billingEvent.count({ where: { handledAt: null } })) === 0) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('The API did not handle the event')
  }
  const admin = createServer((request, response) => {
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams
    const token = query.get('sentBy')
    if (token !== null) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(services.textsOf(token)))
      return
    }
    const chatsOf = query.get('sentChats')
    if (chatsOf !== null) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(services.chatsOf(chatsOf)))
      return
    }
    const chat = query.get('startChat')
    if (chat !== null) {
      services.pressStart(SERVICE_BOT.token, Number(chat), query.get('username'), query.get('code'))
      response.writeHead(200).end()
      return
    }
    // A person makes a bot by the service's link, or adds a bot to their channel (21.10)
    const owner = query.get('makeBot')
    if (owner !== null) {
      services.makeBot(SERVICE_BOT.token, Number(owner), Number(query.get('id')), query.get('token'))
      response.writeHead(200).end()
      return
    }
    // The page of the fetching servers refuses the address of the machine itself, which is where a spec's fetching server listens: the spec points the row at it
    const pointed = query.get('pointFetcher')
    if (pointed !== null) {
      db.outsideFetcher.update({ where: { name: pointed }, data: { address: query.get('address') ?? '' } }).then(
        () => response.writeHead(204).end(),
        () => response.writeHead(404).end()
      )
      return
    }
    // An incident that the service found (18.4): the board's specs read it, and set its severity; the fingerprint is its own, so that no failure of a spec is counted on it
    const incidentKind = query.get('makeIncident')
    if (incidentKind !== null) {
      const id = randomUUID()
      const at = new Date()
      db.incident
        .create({
          data: {
            id,
            source: 'stage',
            kind: incidentKind,
            place: query.get('place') ?? 'search',
            fingerprint: `stage:${incidentKind}:${id}`,
            status: 'open',
            severity: query.get('severity') ?? 'medium',
            count: 2,
            firstAt: at,
            lastAt: at,
            sentryIssue: query.get('sentry')
          }
        })
        .then(
          () => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id })),
          () => response.writeHead(500).end()
        )
      return
    }
    // What an admin does on the board of the reports (18.4), for the specs of the user's side: an answer and a status, which closes the report for the two that close it
    const answered = query.get('answerReport')
    if (answered !== null) {
      const status = query.get('status') ?? 'in_progress'
      const at = new Date()
      db.supportMessage
        .create({
          data: {
            id: randomUUID(),
            reportId: answered,
            author: 'admin',
            authorId: null,
            text: query.get('text') ?? '',
            createdAt: at
          }
        })
        .then(() =>
          db.supportReport.update({
            where: { id: answered },
            data: { status, updatedAt: at, closedAt: status === 'resolved' || status === 'wont_fix' ? at : null }
          })
        )
        .then(
          () => response.writeHead(204).end(),
          () => response.writeHead(404).end()
        )
      return
    }
    const channel = query.get('addToChannel')
    if (channel !== null) {
      services.addToChannel(query.get('token'), Number(query.get('from')), Number(channel))
      response.writeHead(200).end()
      return
    }
    const deleter = query.get('deletedBy')
    if (deleter !== null) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(services.deletedBy(deleter)))
      return
    }
    // An invitation link of the readers of a bot (27.5), made as the admin's page will (27.3): in a language, for a bot or for the service; the answer is
    // its code, which the page of the invitation takes. `cancelReaderLink` ends the link of a code
    const linkLanguage = query.get('readerLink')
    if (linkLanguage !== null) {
      const code = randomBytes(32).toString('base64url')
      db.readerLink
        .create({
          data: {
            id: randomUUID(),
            digest: createHash('sha256').update(code).digest('hex'),
            sealedCode: 'not-a-seal-of-the-specs',
            botId: query.get('bot'),
            language: linkLanguage,
            createdAt: new Date()
          }
        })
        .then(
          () => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ code })),
          (error) => response.writeHead(500).end(String(error))
        )
      return
    }
    const cancelled = query.get('cancelReaderLink')
    if (cancelled !== null) {
      db.readerLink
        .updateMany({
          where: { digest: createHash('sha256').update(cancelled).digest('hex') },
          data: { cancelledAt: new Date() }
        })
        .then(
          () => response.writeHead(204).end(),
          (error) => response.writeHead(500).end(String(error))
        )
      return
    }
    // The store of the stand-in sells a product at another price than the catalog's, or (with no `cents`) at the catalog's again (task 17.7)
    const sells = query.get('creemSells')
    if (sells !== null) {
      const cents = Number(query.get('cents') ?? '0')
      if (cents > 0) creemSells.set(sells, cents)
      else creemSells.delete(sells)
      response.writeHead(204).end()
      return
    }
    const subscriber = query.get('creemSubscribe')
    if (subscriber !== null) {
      subscribeAtCreem(subscriber, query.get('plan') ?? 'plus', query.get('period') ?? 'month').then(
        (id) => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id })),
        (error) => response.writeHead(500).end(String(error))
      )
      return
    }
    const happening = query.get('creemHappen')
    if (happening !== null) {
      happenAtCreem(happening, query.get('event') ?? 'subscription.past_due').then(
        () => response.writeHead(204).end(),
        (error) => response.writeHead(500).end(String(error))
      )
      return
    }
    const raise = async () => {
      // A run of a bot that failed today, and a job that the specs' runner cannot read, which so fails for good (13.7)
      const broken = query.get('failRun')
      if (broken !== null) {
        const bot = await db.bot.findUniqueOrThrow({ where: { id: broken } })
        const now = new Date()
        await db.run.create({
          data: {
            id: randomUUID(),
            botId: bot.id,
            userId: bot.userId,
            botVersion: bot.version,
            trigger: 'manual',
            state: 'failed',
            stages: { search: { state: 'failed', error: query.get('reason') } },
            createdAt: now,
            updatedAt: now
          }
        })
        return
      }
      const job = query.get('deadJob')
      if (job !== null) {
        // The dashboard's specs break the search queue; the specs of the queues' page break the writing one, which nothing else does
        const stage = stageQueue(query.get('stage') ?? 'search', RUNNER_GROUP)
        await queue.send(stage, { broken: true }, { id: job })
        return
      }
      // A key of the service that has used its whole cap: it is never picked, so it takes nothing from the specs' test runs (21.7)
      const spent = query.get('spentKey')
      if (spent !== null) {
        const added = await serviceKeys.add({ provider: 'tavily', label: spent, key: `stub-${spent}`, cap: 2 })
        if (!added.ok) throw new Error(`The spent key was not added: ${added.error}`)
        const period = new Date().toISOString().slice(0, 7)
        await db.serviceKeyUsage.create({ data: { keyId: added.value, period, requests: 2 } })
        return
      }
      // A post that waited for review longer than its 24 hours, and the sweep of the runners' maintenance that ends its waiting (24.2)
      const lapsed = query.get('lapseReview')
      if (lapsed !== null) {
        await db.runReview.updateMany({ where: { runId: lapsed }, data: { expiresAt: new Date(Date.now() - 1000) } })
        await queue.send(maintenanceQueue, { task: MAINTENANCE_TASK.ExpireReviews }, { id: `expire-${randomUUID()}` })
        return
      }
      const moved = query.get('runBot')
      if (moved !== null) {
        await db.bot.update({ where: { id: moved }, data: { runnerGroup: RUNNER_GROUP } })
        return
      }
      const waiting = query.get('waitlist')
      const approved = query.get('approve')
      if (waiting !== null || approved !== null) {
        const { count } = await db.user.updateMany({
          where: { email: waiting ?? approved },
          data: { access: waiting === null ? 'active' : 'waiting' }
        })
        if (count === 0) throw new Error('No such account')
        return
      }
      // A role of these permissions for the account of an email, as the admins' page of the admin area gives it (13.2); the account's own roles stay
      const roleOf = query.get('grantRole')
      if (roleOf !== null) {
        const permissions = (query.get('permissions') ?? '').split(',').filter((name) => name !== '')
        const grantee = await db.user.findFirstOrThrow({ where: { email: roleOf } })
        const now = new Date()
        const role = await db.role.create({
          data: { id: randomUUID(), name: `e2e ${randomUUID()}`, permissions, createdAt: now }
        })
        await db.userRole.create({ data: { userId: grantee.id, roleId: role.id, grantedAt: now } })
        return
      }
      // A reader of a bot, as the service's bot would have made them by Start (27.3), and an account that joined its own chat and pressed Start by no invitation
      const reader = query.get('seedReader')
      if (reader !== null) {
        const now = new Date()
        await db.telegramReader.create({
          data: {
            telegramId: BigInt(reader),
            nickname: query.get('nickname'),
            name: query.get('name') ?? 'Reader',
            language: query.get('language') ?? 'uk',
            state: query.get('state') ?? 'active',
            stateAt: now,
            joinedAt: now,
            wantsBack: query.get('wantsBack') === 'true'
          }
        })
        return
      }
      const chatOf = query.get('joinChat')
      if (chatOf !== null) {
        const owner = await db.user.findFirstOrThrow({ where: { email: chatOf } })
        await db.telegramChat.create({
          data: {
            userId: owner.id,
            chatId: BigInt(query.get('chatId') ?? '0'),
            name: query.get('name') ?? 'Chat',
            joinedAt: new Date()
          }
        })
        return
      }
      // Requests of a user for bots from a sentence, made on their own key some hours ago in one window that began then (I-237), so that a spec need not make them
      const ideasOf = query.get('seedIdeas')
      if (ideasOf !== null) {
        const owner = await db.user.findFirstOrThrow({ where: { email: ideasOf } })
        const began = new Date(Date.now() - Number(query.get('hoursAgo') ?? '3') * 3_600_000)
        await db.botIdea.createMany({
          data: Array.from({ length: Number(query.get('count') ?? '1') }, () => ({
            id: randomUUID(),
            userId: owner.id,
            sentence: 'news about space',
            ownKey: true,
            maxTopics: 3,
            state: 'failed',
            taken: true,
            createdAt: began,
            windowStart: began
          }))
        })
        return
      }
      const itemsOf = query.get('allowItemOf')
      const guestsOf = query.get('raiseGuestsOf')
      const user = await db.user.findFirstOrThrow({ where: { email: itemsOf ?? guestsOf ?? query.get('raiseBotsOf') } })
      // The Free plan has no fixed item: the specs of their editor get one. It has one guest a bot (task 22.5): the specs that share a bot with two people get ten
      const limit =
        guestsOf !== null ? { guestsPerBot: 10 } : itemsOf === null ? { bots: 100 } : { fixedItemsPerBot: 1 }
      const data = { ...limit, updatedAt: new Date() }
      await db.userLimitOverride.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data
      })
    }
    raise().then(
      () => response.writeHead(204).end(),
      () => response.writeHead(404).end()
    )
  })
  await new Promise((resolve) => admin.listen(ADMIN_PORT, '127.0.0.1', resolve))
  stoppers.push(() => new Promise((resolve) => admin.close(resolve)))
  start(
    API_ENTRY,
    {
      API_PORT,
      DATABASE_URL: database,
      DIRECT_DATABASE_URL: database,
      REDIS_URL: redis.getConnectionUrl(),
      COGNITO_USER_POOL_ID: cognito.userPoolId,
      COGNITO_CLIENT_ID: cognito.clientId,
      COGNITO_CLIENT_SECRET: cognito.clientSecret,
      COGNITO_ENDPOINT: cognito.url,
      // The stub takes any key: the reset of a person's multi-factor sign-in is the pool administrator's call (task 13.11)
      COGNITO_ADMIN_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      COGNITO_ADMIN_SECRET_ACCESS_KEY: 'not-a-secret',
      COGNITO_DOMAIN: cognito.url,
      SITE_URL,
      // Creem's live store and its test store (tasks 17.3, 17.15) are the stand-ins above: no spec reaches Creem, and no card is typed anywhere
      CREEM_LIVE_API_KEY: 'creem_e2e_live',
      CREEM_LIVE_WEBHOOK_SECRET: CREEM_SECRETS.live,
      CREEM_LIVE_API_URL: creemLive.url,
      CREEM_TEST_API_KEY: 'creem_test_e2e',
      CREEM_TEST_WEBHOOK_SECRET: CREEM_SECRETS.test,
      CREEM_TEST_API_URL: creemTest.url,
      FILES_ENDPOINT: files.url,
      FILES_REGION: files.region,
      FILES_BUCKET: files.bucket,
      FILES_ACCESS_KEY_ID: files.accessKeyId,
      FILES_SECRET_ACCESS_KEY: files.secretAccessKey,
      SECRETS_PUBLIC_KEY: secrets.publicKey,
      SERVICE_TELEGRAM_BOT_NAME: SERVICE_BOT.name,
      // The owner the legal pages name, made up for the tests (task 14.5)
      LEGAL_OPERATOR_NAME: 'Test Owner',
      LEGAL_CONTACT_EMAIL: 'owner@example.test',
      LEGAL_OPERATOR_ADDRESS: '1 Test Street, Test City',
      SUPPORT_EMAIL: 'support@example.test',
      TELEGRAM_API_URL: services.url,
      TAVILY_API_URL: services.url,
      GEMINI_API_URL: services.url,
      // Every spec's browser comes from one address and signs up many accounts, whose limit would stop the later ones
      SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR: '10000',
      SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: '10000',
      // Every spec's browser comes from one address and opens the library's pages again and again (I-198)
      LIBRARY_PAGES_PER_MINUTE: '300',
      LIBRARY_REQUESTS_PER_MINUTE: '100000',
      // Every spec's browser comes from one address and sends the contact form of the plan Contact sales (17.10)
      PUBLIC_FORMS_PER_MINUTE: '100',
      // Every spec's browser comes from one address, whose limit of test runs would stop the later ones
      TEST_RUNS_PER_ADDRESS_A_DAY: '100',
      // Every spec of a wider search is one of the service's day
      TEST_WIDER_RUNS_A_DAY: '100',
      // A key of this run only: the sessions of one run are never read by another
      SESSIONS_KEY: randomBytes(32).toString('base64url'),
      LOG_LEVEL: 'warn'
    },
    ['--import', LOCAL_DATA_API]
  )
  await apiIsReady()
  // The service's own keys of the test mode, as the operator's command adds them
  const serviceKeys = createServiceKeys(
    db,
    new HybridSecretEncrypter(secrets.publicKey),
    { verdictOf: async () => 'valid' },
    { now: () => new Date() }
  )
  for (const provider of ['gemini', 'tavily']) {
    const added = await serviceKeys.add({ provider, label: 'e2e', key: `stub-service-key-of-${provider}` })
    if (!added.ok) throw new Error(`The service's key of ${provider} was not added: ${added.error}`)
  }
  start(RUNNER_ENTRY, {
    DATABASE_URL: database,
    REDIS_URL: redis.getConnectionUrl(),
    RUNNER_GROUP,
    RUNNER_HEALTH_PORT,
    SECRETS_PUBLIC_KEY: secrets.publicKey,
    SECRETS_PRIVATE_KEYS: secrets.privateKey,
    TAVILY_API_URL: services.url,
    GEMINI_API_URL: services.url,
    TELEGRAM_API_URL: services.url,
    // A spec has Telegram leave a message unanswered, and the one publishing queue waits meanwhile
    TELEGRAM_TIMEOUT_MS: '2000',
    // The specs' runner polls the service's bot, though it is not of the default group
    SERVICE_TELEGRAM_BOT_TOKEN: SERVICE_BOT.token,
    SERVICE_TELEGRAM_POLL: 'on',
    SITE_URL,
    LOG_LEVEL: 'warn'
  })
} catch (error) {
  process.stderr.write(`The backend of the specs could not start: ${String(error)}\n`)
  await stop(1)
}
