import { type FixedItemTest, fixedItemTestSchema } from '@quaerentor/contracts'
import { failed, succeeded } from '@quaerentor/kernel'
import {
  FixedItemTests,
  SHOWN_ANSWER_LENGTH
} from '../../../../../src/writing/application/fixed-items/test-fixed-item.js'
import { DataRequestFailed, DataRequestRefused, type DataRequestSpec } from '../../../../../src/search/index.js'
import { FixedItemTestsController } from '../../../../../src/writing/interfaces/fixed-item-tests.controller.js'
import { FixedItemEditorModule } from '../../../../../src/writing/fixed-item-editor.module.js'
import { HtmlPageReader } from '../../../../../src/search/infrastructure/data-requests/html-page-reader.js'

const OWNER = { id: 'ann', language: 'uk', timeZone: 'Europe/Kyiv' } as const
const clock = { now: () => new Date('2026-12-04T23:30:00Z') }
const pages = new HtmlPageReader()

const field = (name: string, rest: Record<string, unknown>): Record<string, unknown> => ({
  name,
  type: 'text',
  ...rest
})

describe('the test of a fixed item', () => {
  let sent: DataRequestSpec[]
  let answer: (spec: DataRequestSpec) => string
  let left: number
  let tests: FixedItemTests

  beforeEach(() => {
    sent = []
    left = 10
    answer = () => '{"rate": 41.5}'
    tests = new FixedItemTests(
      {
        read: (_owner, botId) =>
          Promise.resolve(
            botId === 'bot'
              ? succeeded({ configuration: { timeZone: 'Europe/Kyiv' } } as never)
              : failed('not-found' as never)
          )
      },
      {
        test: (_userId, spec) => {
          if (left-- <= 0) return Promise.resolve(failed('limit-reached' as const))
          sent.push(spec)
          return Promise.resolve(succeeded({ status: 200, contentType: '', body: answer(spec) }))
        }
      },
      (html, selector) => pages.textAt(html, selector),
      clock
    )
  })

  const item = (requests: unknown[], fields: unknown[] = [], secrets: unknown[] = []): FixedItemTest =>
    fixedItemTestSchema.parse({ requests, fields, secrets })

  it('sends each request with the date of the bot’s day and the secrets given, and shows the values picked', async () => {
    answer = () => '{"rate": 41.5, "echo": "secret-value"}'
    const result = await tests.test(
      OWNER,
      'bot',
      item(
        [{ url: 'https://api.example.com/rate?date={date:yyyyMMdd}', headers: { 'X-Key': '{secret:KEY}' } }],
        [
          field('USD', { type: 'number', path: '$.rate', decimals: 2 }),
          field('MISSING', { path: '$.other' }),
          field('LONG', { path: '$.echo', maxLength: 3 })
        ],
        [{ name: 'KEY', value: 'secret-value' }]
      )
    )

    expect(sent).toEqual([
      {
        method: 'GET',
        url: 'https://api.example.com/rate?date=20261205',
        headers: { 'X-Key': 'secret-value' },
        keys: ['secret-value']
      }
    ])
    expect(result).toEqual(
      succeeded({
        answers: [{ requestId: 'main', body: '{"rate": 41.5, "echo": "••••"}', cut: false }],
        values: [
          { name: 'USD', value: '41.50' },
          { name: 'MISSING', problem: { code: 'not_found', detail: '$.other' } },
          { name: 'LONG', problem: { code: 'invalid', detail: expect.any(String) as string } }
        ]
      })
    )
  })

  it('hides a secret in every form that an answer or an error repeats it in, and puts it in each part of the request', async () => {
    const value = 'a/b c&d"e'
    answer = () => JSON.stringify({ raw: value, encoded: encodeURIComponent(value), plus: 'a%2fb+c' })
    const result = await tests.test(
      OWNER,
      'bot',
      item(
        [
          {
            method: 'POST',
            url: 'https://api.example.com/{secret:KEY}?k={secret:KEY}',
            body: { key: '{secret:KEY}' },
            headers: { 'X-Key': '{secret:KEY}' }
          }
        ],
        [field('A', { path: '$.raw' })],
        [{ name: 'KEY', value }]
      )
    )

    expect(sent[0]).toEqual({
      method: 'POST',
      url: `https://api.example.com/${encodeURIComponent(value)}?k=${encodeURIComponent(value)}`,
      headers: { 'X-Key': value },
      keys: [value],
      body: { key: value }
    })
    expect(JSON.stringify(result)).not.toContain(value)
    expect(JSON.stringify(result)).not.toContain(encodeURIComponent(value))
    expect(JSON.stringify(result)).toContain('••••')

    answer = () => {
      throw new DataRequestFailed(`api.example.com: bad ${value}`)
    }
    const failedAnswer = await tests.test(
      OWNER,
      'bot',
      item([{ url: 'https://api.example.com/{secret:KEY}' }], [], [{ name: 'KEY', value }])
    )
    expect(JSON.stringify(failedAnswer)).not.toContain(value)
  })

  it('hides a value that a decoded answer shows in a field, in the forms a form, JSON and HTML write it in, in either case', async () => {
    const value = "Ab(c)!'~&<d>"
    answer = () =>
      JSON.stringify({
        raw: value,
        form: 'Ab%28c%29%21%27~%26%3Cd%3E',
        unicode: '\\u0041b',
        html: 'AB(C)!&#39;~&amp;&lt;D&gt;'
      })
    const result = await tests.test(
      OWNER,
      'bot',
      item(
        [{ url: 'https://api.example.com/x?k={secret:KEY}' }],
        [field('A', { path: '$.raw' }), field('B', { path: '$.html' })],
        [{ name: 'KEY', value }]
      )
    )
    expect(JSON.stringify(result)).not.toContain('Ab(c)')
    expect(JSON.stringify(result).toLowerCase()).not.toContain('ab(c)')
    expect(result.ok && result.value.values.map((one) => one.value)).toEqual(['••••', '••••'])
  })

  it('reads a page by a selector, cuts a long answer and says that a path needs JSON', async () => {
    answer = () => `<p class="rate">41</p>${'x'.repeat(SHOWN_ANSWER_LENGTH)}`
    const result = await tests.test(
      OWNER,
      'bot',
      item(
        [{ url: 'https://example.com/' }],
        [field('A', { selector: '.rate' }), field('B', { path: '$.rate' }), field('C', { request: 'other', path: '$' })]
      )
    )

    expect(result.ok && result.value.answers[0]).toMatchObject({ cut: true })
    expect(result.ok && result.value.values).toEqual([
      { name: 'A', value: '41' },
      { name: 'B', problem: { code: 'not_json' } },
      { name: 'C', problem: { code: 'not_found' } }
    ])
  })

  it.each([
    [new DataRequestRefused('forbidden-address', 'example.com'), { code: 'refused', detail: 'forbidden-address' }],
    [new DataRequestFailed('example.com answered 500', 500), { code: 'failed', detail: 'example.com answered 500' }]
  ])('says why a request gave no answer: %s', async (error, problem) => {
    answer = () => {
      throw error
    }
    const result = await tests.test(OWNER, 'bot', item([{ url: 'https://example.com/' }], [field('A', { path: '$' })]))

    expect(result).toEqual(
      succeeded({
        answers: [{ requestId: 'main', cut: false, problem }],
        values: [{ name: 'A', problem: { code: 'not_found' } }]
      })
    )
  })

  it('sends no request whose key was not given, and passes on a fault', async () => {
    const result = await tests.test(
      OWNER,
      'bot',
      item([{ url: 'https://example.com/{secret:A}', headers: { 'X-Key': '{secret:KEY}' } }])
    )
    expect(result.ok && result.value.answers[0]?.problem).toEqual({ code: 'key_missing', detail: 'A, KEY' })
    expect(sent).toEqual([])

    answer = () => {
      throw new Error('a fault of the code')
    }
    await expect(tests.test(OWNER, 'bot', item([{ url: 'https://example.com/' }]))).rejects.toThrow('a fault')
  })

  it('sends nothing to an address that cannot be read once the date is in it', async () => {
    const good = item([{ url: 'https://example.com/' }])
    const bad = { ...good, requests: good.requests.map((request) => ({ ...request, url: 'https://[{date:dd}' })) }

    const result = await tests.test(OWNER, 'bot', bad)

    expect(result.ok && result.value.answers[0]?.problem).toMatchObject({ code: 'failed' })
    expect(sent).toEqual([])
  })

  it('refuses a bot that is not the user’s, and a test over the day’s limit', async () => {
    expect(await tests.test(OWNER, 'other', item([{ url: 'https://example.com/' }]))).toEqual(failed('not-found'))
    left = 0
    expect(await tests.test(OWNER, 'bot', item([{ url: 'https://example.com/' }]))).toEqual(failed('limit-reached'))
  })

  it('answers the route by its errors', async () => {
    const controller = new FixedItemTestsController(tests)
    const body = item([{ url: 'https://example.com/' }])
    const user = OWNER as never

    expect(await controller.test(user, 'bot', body)).toMatchObject({ values: [] })
    await expect(controller.test(user, 'other', body)).rejects.toMatchObject({ status: 404 })
    left = 0
    await expect(controller.test(user, 'bot', body)).rejects.toMatchObject({
      status: 429,
      response: { code: 'data_request_test_limit' }
    })
  })

  it('is made by its module from the bots, the data requests and the clock', async () => {
    const [provider] = Reflect.getMetadata('providers', FixedItemEditorModule) as {
      useFactory: (...services: unknown[]) => FixedItemTests
    }[]
    const bots = { read: () => Promise.resolve(succeeded({ configuration: { timeZone: 'Europe/Kyiv' } })) }
    const sending = { test: () => Promise.resolve(succeeded({ body: '<p>7</p>' })) }
    const made = provider?.useFactory(bots, sending, { textAt: pages.textAt.bind(pages) }, clock)

    const result = await made?.test(
      OWNER,
      'bot',
      item([{ url: 'https://example.com/' }], [field('A', { selector: 'p' })])
    )

    expect(result?.ok && result.value.values).toEqual([{ name: 'A', value: '7' }])
  })
})
