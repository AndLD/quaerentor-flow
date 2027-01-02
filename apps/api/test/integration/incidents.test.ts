import {
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  HttpException,
  type INestApplication,
  Injectable,
  Module,
  UseGuards
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { SUPPORT_TASK, supportQueue, type SupportJob } from '@quaerentor/contracts'
import { type ErrorReporter, type Logger, OWN_FAULT } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { IncidentQueueReporter } from '@quaerentor/modules/support'
import { configureApp } from '../../src/create-app.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date(Date.UTC(2027, 0, 10, 12, 0))
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const queue = new InMemoryJobQueue()
/** Sentry's event of each error reported, as the reporter of 18.7 gives it. */
const EVENT = '0123456789abcdef0123456789abcdef'
const errors: ErrorReporter & { readonly reported: unknown[] } = {
  reported: [],
  report(error) {
    this.reported.push(error)
    return EVENT
  },
  flush: () => Promise.resolve()
}

/** Puts Ann on the request, as the guard of a signed-in user does. */
@Injectable()
class AsAnn implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest<{ user?: { id: string } }>().user = { id: ANN }
    return true
  }
}

@Controller('bots/:botId')
class ProbeController {
  @Get('broken')
  @UseGuards(AsAnn)
  broken(): never {
    throw new TypeError('a secret detail')
  }

  @Get('thrown-text')
  thrownText(): never {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw 'a secret detail'
  }

  @Get('database')
  database(): never {
    throw Object.assign(new Error('the query'), { name: 'PrismaClientKnownRequestError', code: 'P1001' })
  }

  @Get('sign-in-down')
  signInDown(): never {
    throw new HttpException({ code: 'identity_unavailable', message: 'No one can sign in now' }, 503)
  }

  @Get('own-fault')
  ownFault(): never {
    throw Object.assign(new Error('the channel refused the bot'), { fault: OWN_FAULT.ChannelRefused })
  }

  @Get('refused')
  refused(): never {
    throw new HttpException('Not allowed', 403)
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('the incidents of the failed requests (task 18.3)', () => {
  let app: INestApplication
  let url: string
  let sent: SupportJob[]

  beforeAll(async () => {
    app = await NestFactory.create(ProbeModule)
    app.useLogger(false)
    configureApp(app, errors, { reporter: new IncidentQueueReporter(queue, log), clock: { now: () => at } })
    await app.listen(0)
    url = `${await app.getUrl()}/api/bots`
    await queue.consume(supportQueue, ({ payload }) => {
      sent.push(payload)
      return Promise.resolve()
    })
  })

  beforeEach(() => {
    sent = []
  })

  afterAll(async () => {
    await app.close()
  })

  const failures = async (path: string): Promise<SupportJob[]> => {
    const response = await fetch(`${url}${path}`)
    await new Promise((resolve) => setImmediate(resolve))
    await queue.runPending()
    expect(response.status).toBeGreaterThanOrEqual(400)
    return sent
  }

  it('tells of an error of the server by its class at the pattern of its route, with the user and the bot, and never the address', async () => {
    await expect(failures(`/${BOT}/broken?secret=a-value`)).resolves.toEqual([
      {
        task: SUPPORT_TASK.Record,
        signal: {
          source: 'request',
          kind: 'TypeError',
          place: 'GET:/api/bots/:botId/broken',
          userId: ANN,
          botId: BOT,
          sentryIssue: EVENT,
          at
        }
      }
    ])
  })

  it('tells of a thrown text with no user and no bot that is not an id', async () => {
    await expect(failures('/not-an-id/thrown-text')).resolves.toEqual([
      {
        task: SUPPORT_TASK.Record,
        signal: { source: 'request', kind: 'Error', place: 'GET:/api/bots/:botId/thrown-text', sentryIssue: EVENT, at }
      }
    ])
  })

  it.each([
    ['/database', 'DatabaseUnreachable'],
    ['/sign-in-down', 'IdentityUnavailable']
  ])('tells of the service down by its own kind (%s)', async (path, kind) => {
    await expect(failures(`/${BOT}${path}`)).resolves.toMatchObject([{ signal: { source: 'request', kind } }])
  })

  it('tells of no failure that the user’s own setup caused, and reports it to Sentry no more', async () => {
    const before = errors.reported.length
    await expect(failures(`/${BOT}/own-fault`)).resolves.toEqual([])
    expect(errors.reported).toHaveLength(before)
  })

  it.each(['/refused', '/nothing'])('tells of no refusal and of no route that is not found (%s)', async (path) => {
    await expect(failures(`/${BOT}${path}`)).resolves.toEqual([])
  })
})
