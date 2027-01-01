import { UnprocessableEntityException } from '@nestjs/common'
import { API_ERROR_CODE, type PlanChoice } from '@quaerentor/contracts'
import type { User } from '../../src/accounts/index.js'
import type { PlanChoices } from '../../src/billing/application/plan-choices.js'
import { PlanChoiceController } from '../../src/billing/interfaces/plan-choice.controller.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', email: 'ann@example.com', access: 'active' } as User
const CLOSED: PlanChoice = {
  open: false,
  chosen: false,
  shrunkAt: null,
  limits: { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 },
  bots: []
}
const SAVE = { bots: [], topics: {}, fixedItems: {}, guests: {} }

describe('the routes of what stays active (task 17.9)', () => {
  it('tells the choice of the user, and saves what they chose', async () => {
    const asked: string[] = []
    const controller = new PlanChoiceController({
      mine: (userId: string) => Promise.resolve(void asked.push(userId)).then(() => CLOSED),
      save: () => Promise.resolve({ ok: true, value: { ...CLOSED, chosen: true } })
    } as unknown as PlanChoices)

    expect(await controller.mine(ANN)).toEqual(CLOSED)
    expect((await controller.save(SAVE, ANN)).chosen).toBe(true)
    expect(asked).toEqual([ANN.id])
  })

  it('says 422 with the reason when the choice is more than the plan allows', async () => {
    const controller = new PlanChoiceController({
      save: () => Promise.resolve({ ok: false, error: 'more bots than the plan allows' })
    } as unknown as PlanChoices)

    await expect(controller.save(SAVE, ANN)).rejects.toBeInstanceOf(UnprocessableEntityException)
    await expect(controller.save(SAVE, ANN)).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.PlanChoiceRefused, message: 'more bots than the plan allows' }
    })
  })
})
