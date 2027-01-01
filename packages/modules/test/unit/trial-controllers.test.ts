import { ConflictException, ForbiddenException } from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, AUDIT_TARGET, TRIAL_STATE } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import type { User } from '../../src/accounts/index.js'
import { TRIAL_REFUSAL, type Trials, type TrialRefusal } from '../../src/billing/application/trials.js'
import { TrialController } from '../../src/billing/interfaces/trial.controller.js'
import { AdminTrialController } from '../../src/billing/interfaces/trial-admin.controller.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com', access: 'active' } as User
const RUNNING = { state: TRIAL_STATE.Running, days: 7, endsAt: '2027-01-17T12:00:00.000Z' }

describe('the routes of the trial (task 17.4)', () => {
  it('tells where the user stands, and begins the trial with a press', async () => {
    const controller = new TrialController({
      mine: () => Promise.resolve({ state: TRIAL_STATE.Available, days: 7, endsAt: null }),
      start: () => Promise.resolve({ ok: true, value: RUNNING })
    } as unknown as Trials)

    expect((await controller.mine(ANN)).state).toBe(TRIAL_STATE.Available)
    expect(await controller.start(ANN)).toEqual(RUNNING)
  })

  it.each([
    [TRIAL_REFUSAL.BuyingClosed, ForbiddenException, API_ERROR_CODE.BuyingClosed],
    [TRIAL_REFUSAL.Used, ConflictException, API_ERROR_CODE.TrialUsed],
    [TRIAL_REFUSAL.Running, ConflictException, API_ERROR_CODE.TrialRunning],
    [TRIAL_REFUSAL.Covered, ConflictException, API_ERROR_CODE.TrialCovered]
  ] as [TrialRefusal, typeof ForbiddenException, string][])('tells %s as its status and code', async (refusal, type, code) => {
    const controller = new TrialController({
      start: () => Promise.resolve({ ok: false, error: refusal })
    } as unknown as Trials)

    const failure: unknown = await controller.start(ANN).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(type)
    expect((failure as InstanceType<typeof type>).getResponse()).toMatchObject({ code })
  })

  it('reads and sets the length in the admin area, and audits each setting with the days', async () => {
    const setting = { days: 14, changedAt: '2027-01-10T12:00:00.000Z', changedBy: { id: ANN.id, email: ANN.email } }
    const controller = new AdminTrialController({
      forAdmin: () => Promise.resolve(setting),
      setDays: (days: number, adminId: string) =>
        Promise.resolve({ ...setting, days, changedBy: { id: adminId, email: null } })
    } as unknown as Trials)

    expect(await controller.read()).toEqual(setting)
    expect((await controller.set({ days: 3 }, ANN)).days).toBe(3)
    const audited = auditedOf(Reflect.get(AdminTrialController.prototype, 'set'))
    expect(audited?.action).toBe(AUDIT_ACTION.TrialSet)
    expect(audited?.of({ params: {}, body: { days: 3 }, answer: undefined, note: {} })).toEqual({
      type: AUDIT_TARGET.Buying,
      id: null,
      change: { days: 3 }
    })
  })
})
