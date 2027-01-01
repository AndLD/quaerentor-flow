import { ConflictException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, AUDIT_TARGET, givePlanGrantSchema } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import type { User } from '../../src/accounts/index.js'
import { PlanGrants } from '../../src/billing/application/plan-grants.js'
import { PlanGrantsController } from '../../src/billing/interfaces/plan-grants.controller.js'
import { MemoryBilling } from '../support/memory-billing.js'
import { MemoryGrants } from '../support/memory-grants.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const ADMIN = { id: '00000000-0000-4000-8000-0000000000aa' } as User
const AT = new Date('2027-01-10T12:00:00Z')

function setup(): PlanGrantsController {
  let ids = 0
  return new PlanGrantsController(
    new PlanGrants(
      new MemoryGrants(new MemoryBilling()),
      { has: (id) => Promise.resolve(['free', 'plus', 'pro', 'custom'].includes(id)) },
      { now: () => AT },
      () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
    )
  )
}

describe('the routes of the plans given (task 17.6)', () => {
  it('give a plan, read it with its history, and take it back, in the words of the contract', async () => {
    const controller = setup()
    const end = new Date(AT.getTime() + 86_400_000).toISOString()

    const given = await controller.give(ANN, { plan: 'pro', endsAt: end }, ADMIN)

    expect(given).toEqual({
      plan: 'pro',
      inForce: {
        id: expect.any(String) as string,
        plan: 'pro',
        startsAt: AT.toISOString(),
        endsAt: end,
        endedAt: null,
        endReason: null
      },
      history: [expect.objectContaining({ plan: 'pro' }) as unknown]
    })
    expect(await controller.list(ANN)).toEqual(given)
    const taken = await controller.takeBack(ANN, given.inForce?.id ?? '')
    expect(taken).toMatchObject({ plan: 'free', inForce: null, history: [{ endReason: 'taken-back' }] })
  })

  it('tell each refusal as its status and code', async () => {
    const controller = setup()

    await expect(controller.give(ANN, { plan: 'free', endsAt: null }, ADMIN)).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.PlanGrantFreePlan }
    })
    await expect(controller.give(ANN, { plan: 'pro', endsAt: AT.toISOString() }, ADMIN)).rejects.toBeInstanceOf(
      ConflictException
    )
    await expect(controller.give(ANN, { plan: 'pro', endsAt: AT.toISOString() }, ADMIN)).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.PlanGrantEndPast }
    })
    await expect(controller.give(ANN, { plan: 'gold', endsAt: null }, ADMIN)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.takeBack(ANN, ANN)).rejects.toBeInstanceOf(NotFoundException)
  })

  it('tell a user that is not there, a gift that is not in force and a user who pays for as much', async () => {
    const billing = new MemoryBilling()
    const gifts = new MemoryGrants(billing)
    let ids = 0
    const controller = new PlanGrantsController(
      new PlanGrants(
        gifts,
        { has: (id) => Promise.resolve(['free', 'plus', 'pro', 'custom'].includes(id)) },
        { now: () => AT },
        () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
      )
    )
    gifts.missing.add(ANN)

    await expect(controller.list(ANN)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.give(ANN, { plan: 'pro', endsAt: null }, ADMIN)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.takeBack(ANN, ANN)).rejects.toBeInstanceOf(NotFoundException)
    gifts.missing.clear()
    await expect(controller.takeBack(ANN, ANN)).rejects.toMatchObject({ status: 404 })
    billing.subscriptions.set('s1', {
      id: 's1',
      userId: ANN,
      gateway: 'fake',
      gatewaySubscriptionId: 'g1',
      gatewayCustomerId: null,
      mode: 'test',
      priceId: 'p1',
      planId: 'plus',
      period: 'month',
      state: 'active',
      periodEnd: null,
      nextPriceId: null,
      lastEventAt: AT,
      startedAt: AT,
      endedAt: null,
      endReason: null
    })
    await expect(controller.give(ANN, { plan: 'plus', endsAt: null }, ADMIN)).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.PlanGrantAlreadyPaying }
    })
  })

  it('are audited, with the plan and its end, and name the gift that was taken back', () => {
    const give = auditedOf(Reflect.get(PlanGrantsController.prototype, 'give'))
    const takeBack = auditedOf(Reflect.get(PlanGrantsController.prototype, 'takeBack'))

    expect(give?.action).toBe(AUDIT_ACTION.UserPlanGive)
    expect(
      give?.of({ params: { userId: ANN }, body: { plan: 'pro', endsAt: null }, answer: undefined, note: {} })
    ).toEqual({
      type: AUDIT_TARGET.User,
      id: ANN,
      change: { plan: 'pro', endsAt: null }
    })
    expect(give?.of({ params: {}, body: { plan: 'pro', endsAt: null }, answer: undefined, note: {} })).toMatchObject({
      id: null
    })
    expect(takeBack?.action).toBe(AUDIT_ACTION.UserPlanTakeBack)
    expect(takeBack?.of({ params: {}, body: {}, answer: undefined, note: {} })).toMatchObject({
      id: null,
      change: { grantId: null }
    })
    expect(takeBack?.of({ params: { userId: ANN, grantId: 'g1' }, body: {}, answer: undefined, note: {} })).toEqual({
      type: AUDIT_TARGET.User,
      id: ANN,
      change: { grantId: 'g1' }
    })
  })

  it('take an end as a date or none, and no other field', () => {
    expect(givePlanGrantSchema.safeParse({ plan: 'pro', endsAt: null }).success).toBe(true)
    expect(givePlanGrantSchema.safeParse({ plan: 'pro', endsAt: '2027-02-01T00:00:00Z' }).success).toBe(true)
    expect(givePlanGrantSchema.safeParse({ plan: 'pro' }).success).toBe(false)
    expect(givePlanGrantSchema.safeParse({ plan: 'pro', endsAt: 'soon' }).success).toBe(false)
    expect(givePlanGrantSchema.safeParse({ plan: 'pro', endsAt: null, extra: 1 }).success).toBe(false)
  })
})
