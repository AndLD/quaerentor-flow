import { Body, Controller, Get, HttpException, type INestApplication, Module, Post } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { z } from 'zod'
import { configureApp } from '../../src/create-app.js'
import { ZodValidationPipe } from '@quaerentor/modules/nest'

const bodySchema = z.object({ name: z.string().min(1) })

@Controller('probe')
class ProbeController {
  @Post()
  create(@Body(new ZodValidationPipe(bodySchema)) body: z.infer<typeof bodySchema>): { name: string } {
    return body
  }

  @Get('broken')
  broken(): never {
    throw new Error('a secret detail')
  }

  @Get('thrown-text')
  thrownText(): never {
    // A library may throw something that is not an Error
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw 'a secret detail'
  }

  @Get('refused')
  refused(): never {
    throw new HttpException('Not allowed', 403)
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe("the API's errors", () => {
  let app: INestApplication
  let url: string

  beforeAll(async () => {
    app = await NestFactory.create(ProbeModule)
    app.useLogger(false)
    configureApp(app)
    await app.listen(0)
    url = `${await app.getUrl()}/api/probe`
  })

  afterAll(async () => {
    await app.close()
  })

  const send = (body: unknown): Promise<Response> =>
    fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  it('takes a valid body', async () => {
    const response = await send({ name: 'a' })

    expect(await response.json()).toEqual({ name: 'a' })
  })

  it('refuses an invalid one in the shape of the contract, naming each field', async () => {
    const response = await send({ name: '' })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'validation_failed', issues: [{ path: 'name' }] })
  })

  it.each([
    ['/refused', 403, { code: 'request_refused', message: 'Not allowed' }],
    ['/broken', 500, { code: 'internal', message: 'The request failed' }],
    ['/thrown-text', 500, { code: 'internal', message: 'The request failed' }],
    ['/nothing', 404, { code: 'not_found' }]
  ])('answers %s in the same shape, without the detail of a fault', async (path, status, body) => {
    const response = await fetch(`${url}${path}`)

    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject(body)
  })
})
