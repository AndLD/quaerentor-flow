import { jest } from '@jest/globals'
import { FIRST_SUPER_ADMIN_REFUSAL, type FirstSuperAdminRefusal } from '@quaerentor/modules/access'
import { parseOperatorCommand, runOperatorCommand, type Operator, USAGE } from '../../src/operator-command.js'

const limitsNow = { bots: 1, topicsPerBot: 2, runsPer24Hours: 24, fixedItemsPerBot: 5, retentionDays: 14 }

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
      access: { firstSuperAdmin: () => Promise.resolve({ ok: false, error: FIRST_SUPER_ADMIN_REFUSAL.Exists }) }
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
    [['first-super-admin', 'a@example.com', 'b@example.com']]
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
})
