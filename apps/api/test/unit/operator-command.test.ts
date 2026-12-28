import { jest } from '@jest/globals'
import { FIRST_SUPER_ADMIN_REFUSAL, type FirstSuperAdminRefusal } from '@quaerentor/modules/access'
import { RunSampleRefused } from '@quaerentor/modules/publishing'
import { SERVICE_KEY_FAILURE } from '@quaerentor/modules/service-keys'
import { parseOperatorCommand, runOperatorCommand, type Operator, USAGE } from '../../src/operator-command.js'

const limitsNow = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 24,
  fixedItemsPerBot: 5,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}

type Admitted = Awaited<ReturnType<Operator['admission']['admit']>>

const operator = (
  admitted: Admitted,
  initialised = true,
  refused = false
): { setOverride: jest.Mock<Operator['limits']['setOverride']>; operator: Operator } => {
  const setOverride = jest.fn<Operator['limits']['setOverride']>(() =>
    Promise.resolve(refused ? { ok: false, error: 'not-found' } : { ok: true, value: limitsNow })
  )
  return {
    setOverride,
    operator: {
      admission: {
        startWithWaitingList: () => Promise.resolve(initialised),
        admit: () => Promise.resolve(admitted)
      },
      limits: { setOverride, limitsOf: () => Promise.resolve(limitsNow) },
      access: { firstSuperAdmin: () => Promise.resolve({ ok: false, error: FIRST_SUPER_ADMIN_REFUSAL.Exists }) },
      serviceKeys: {
        add: () => Promise.resolve({ ok: false, error: SERVICE_KEY_FAILURE.Refused }),
        list: () => Promise.resolve([]),
        putBack: () => Promise.resolve(false),
        remove: () => Promise.resolve(false)
      },
      samples: { of: () => Promise.reject(new RunSampleRefused('No run with this id wrote a post.')) },
      readKey: () => Promise.resolve('')
    }
  }
}

describe('the operator command', () => {
  it('reads the start of the waiting list, and an admission with the limits to raise', () => {
    expect(parseOperatorCommand(['start-waiting-list'])).toEqual({ name: 'start-waiting-list' })
    expect(parseOperatorCommand(['admit', 'a@example.com', '--runs-per-day', '24', '--fixed-items', '5'])).toEqual({
      name: 'admit',
      email: 'a@example.com',
      limits: { runsPer24Hours: 24, fixedItemsPerBot: 5 }
    })
  })

  it('raises the longest sentence by a number, and has no unlimited for it', () => {
    expect(parseOperatorCommand(['admit', 'a@example.com', '--sentence-length', '2000'])).toEqual({
      name: 'admit',
      email: 'a@example.com',
      limits: { sentenceLength: 2000 }
    })
    expect(() => parseOperatorCommand(['admit', 'a@example.com', '--sentence-length', 'unlimited'])).toThrow(USAGE)
    // Another limit may be unlimited
    expect(parseOperatorCommand(['admit', 'a@example.com', '--bots', 'unlimited'])).toMatchObject({
      limits: { bots: 'unlimited' }
    })
  })

  it.each([
    [[]],
    [['start-waiting-list', 'now']],
    [['admit']],
    [['admit', 'ann']],
    [['admit', 'a@example.com', '--runs-per-day']],
    [['admit', 'a@example.com', '--runs-per-day', '-1']],
    [['admit', 'a@example.com', '--unknown', '1']],
    [['first-super-admin']],
    [['first-super-admin', 'ann']],
    [['first-super-admin', 'a@example.com', 'b@example.com']],
    [['landing-sample']],
    [['landing-sample', 'not-a-run']]
  ])('refuses %j with the usage', (args) => {
    expect(() => parseOperatorCommand(args)).toThrow(USAGE)
  })

  it('tells whether the waiting list was turned on', async () => {
    const command = parseOperatorCommand(['start-waiting-list'])

    expect(await runOperatorCommand(command, operator({ refusal: 'no-account' }).operator)).toContain('is on')
    expect(await runOperatorCommand(command, operator({ refusal: 'no-account' }, false).operator)).toContain('left as')
  })

  it('lets a person in and raises the limits given', async () => {
    const { operator: of, setOverride } = operator({ id: 'u1', approved: true })

    const told = await runOperatorCommand(parseOperatorCommand(['admit', 'a@example.com', '--runs-per-day', '24']), of)

    expect(setOverride).toHaveBeenCalledWith('u1', { runsPer24Hours: 24 })
    expect(told).toContain('was let in')
    expect(told).toContain('runsPer24Hours 24')
  })

  it('leaves the limits as they are when none is given', async () => {
    const { operator: of, setOverride } = operator({ id: 'u1', approved: false })

    expect(await runOperatorCommand(parseOperatorCommand(['admit', 'a@example.com']), of)).toContain('was in already')
    expect(setOverride).not.toHaveBeenCalled()
  })

  it.each([
    ['no-account', 'No account'],
    ['several-accounts', 'More than one']
  ] as const)('fails for %s', async (refusal, told) => {
    const command = parseOperatorCommand(['admit', 'a@example.com'])

    await expect(runOperatorCommand(command, operator({ refusal }).operator)).rejects.toThrow(told)
  })

  it('fails when the limits are refused', async () => {
    const { operator: of } = operator({ id: 'u1', approved: true }, true, true)

    const command = parseOperatorCommand(['admit', 'a@example.com', '--bots', '3'])

    await expect(runOperatorCommand(command, of)).rejects.toThrow('not-found')
  })

  describe('landing-sample', () => {
    const runId = '5f0a2c4e-8d1b-4c3a-9e6f-0123456789ab'
    const sample = { language: 'en', madeAt: '2026-12-22', body: '<b>📰 News</b>' }

    it('reads the id of the run', () => {
      expect(parseOperatorCommand(['landing-sample', runId])).toEqual({ name: 'landing-sample', runId })
    })

    it('prints the sample of the run as the entry of the landing page’s content', async () => {
      const of = jest.fn(() => Promise.resolve(sample))
      const told = await runOperatorCommand(parseOperatorCommand(['landing-sample', runId]), {
        ...operator({ refusal: 'no-account' }).operator,
        samples: { of }
      })

      expect(of).toHaveBeenCalledWith(runId)
      expect(JSON.parse(told)).toEqual(sample)
    })

    it('says why a run is no sample', async () => {
      await expect(
        runOperatorCommand(
          parseOperatorCommand(['landing-sample', runId]),
          operator({ refusal: 'no-account' }).operator
        )
      ).rejects.toThrow('No run with this id wrote a post.')
    })

    it('lets a failure of the store through', async () => {
      await expect(
        runOperatorCommand(parseOperatorCommand(['landing-sample', runId]), {
          ...operator({ refusal: 'no-account' }).operator,
          samples: { of: () => Promise.reject(new Error('down')) }
        })
      ).rejects.toThrow('down')
    })
  })

  describe('first-super-admin', () => {
    const command = parseOperatorCommand(['first-super-admin', 'a@example.com'])
    const withAccess = (firstSuperAdmin: Operator['access']['firstSuperAdmin']): Operator => ({
      ...operator({ refusal: 'no-account' }).operator,
      access: { firstSuperAdmin }
    })

    it('reads the email given', () => {
      expect(command).toEqual({ name: 'first-super-admin', email: 'a@example.com' })
    })

    it('tells the account made super-admin by its id, never by its email', async () => {
      const told = await runOperatorCommand(
        command,
        withAccess(() =>
          Promise.resolve({
            ok: true,
            value: { id: 'u1', email: 'a@example.com', name: null, authenticator: false, roles: [] }
          })
        )
      )

      expect(told).toContain('Account u1 is the super-admin')
      expect(told).not.toContain('a@example.com')
    })

    it.each<[FirstSuperAdminRefusal, string]>([
      [FIRST_SUPER_ADMIN_REFUSAL.Exists, 'exists already'],
      [FIRST_SUPER_ADMIN_REFUSAL.NoUser, 'No account has this email'],
      [FIRST_SUPER_ADMIN_REFUSAL.Several, 'More than one account']
    ])('refuses when %s', async (refusal, told) => {
      await expect(
        runOperatorCommand(
          command,
          withAccess(() => Promise.resolve({ ok: false, error: refusal }))
        )
      ).rejects.toThrow(told)
    })
  })

  it('adds a key of the service from standard input, and lists, puts back and removes by its id', async () => {
    const added: unknown[] = []
    const { operator: of } = operator({ id: 'u1', approved: true })
    const keys: Operator = {
      ...of,
      readKey: () => Promise.resolve('  AIza-secret\n'),
      serviceKeys: {
        add: (key) => {
          added.push(key)
          return Promise.resolve({ ok: true, value: 'k1' })
        },
        list: () =>
          Promise.resolve([
            {
              id: 'k1',
              provider: 'gemini',
              label: 'project-a',
              hint: '…cret',
              cap: 400,
              period: '2026-12-21',
              usage: { requests: 3, botRequests: 0, inputTokens: 100, outputTokens: 20, costMicros: 1500 },
              outFor: 'spent'
            }
          ]),
        putBack: (id) => Promise.resolve(id === 'k1'),
        remove: (id) => Promise.resolve(id === 'k1')
      }
    }
    const run = (line: string): Promise<string> => runOperatorCommand(parseOperatorCommand(line.split(' ')), keys)

    expect(await run('service-key add gemini project-a --cap 400 --input-price 100000')).toBe('The key k1 is added.')
    expect(added).toEqual([
      {
        provider: 'gemini',
        label: 'project-a',
        key: 'AIza-secret',
        cap: 400,
        prices: { inputPerMillionTokens: 100000 }
      }
    ])
    expect(await run('service-key list')).toBe(
      'k1  gemini  project-a  …cret  2026-12-21: 3 of 400 requests, 120 tokens, $0.0015  OUT (spent)'
    )
    expect(await run('service-key put-back k1')).toBe('The key is in use again.')
    expect(await run('service-key remove k1')).toBe('The key is removed.')
    await expect(run('service-key remove k2')).rejects.toThrow('No key has this id.')
  })

  it('tells why a key of the service is not added, and lists none', async () => {
    const { operator: of } = operator({ id: 'u1', approved: true })
    const add = parseOperatorCommand(['service-key', 'add', 'tavily', 'one'])

    await expect(runOperatorCommand(add, of)).rejects.toThrow('No key was given')
    await expect(runOperatorCommand(add, { ...of, readKey: () => Promise.resolve('k') })).rejects.toThrow('refuses')
    expect(await runOperatorCommand(parseOperatorCommand(['service-key', 'list']), of)).toBe('The service has no key.')
  })

  it.each([
    ['service-key'],
    ['service-key list all'],
    ['service-key add openai one'],
    ['service-key add gemini'],
    ['service-key add gemini one --cap'],
    ['service-key add gemini one --cap many'],
    ['service-key add gemini one --cap 0'],
    ['service-key add gemini one --colour 1'],
    ['service-key remove'],
    ['service-key put-back a b']
  ])('refuses the line "%s"', (line) => {
    expect(() => parseOperatorCommand(line.split(' '))).toThrow(USAGE)
  })
})
