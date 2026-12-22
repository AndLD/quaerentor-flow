import { GUIDE_WAYS } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import { GuideProgress } from '../../src/components/guide/guide-progress'
import {
  GUIDE_GOAL,
  GUIDE_STEPS,
  type GuideFacts,
  type GuideStep,
  goalOf,
  goalOfFacts,
  guidePath,
  guideStepOf,
  stepsLeft,
  stepsOf,
  WHERE_STEP
} from '../../src/lib/guide/steps'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/welcome', useRouter: () => mockRouter }))

const NONE: GuideFacts = {
  geminiKey: false,
  telegramBot: false,
  channel: false,
  digest: false,
  postSent: false,
  switchedOn: false
}
const ids = (steps: readonly GuideStep[]): string[] => steps.map(({ id }) => id)

describe('the steps of the guide to real work', () => {
  it('are one list, and each way takes its own of them in order', () => {
    expect(ids(stepsOf(GUIDE_GOAL.Digest))).toEqual(['key', 'digest', 'schedule'])
    expect(ids(stepsOf(GUIDE_GOAL.Channel))).toEqual(['key', 'telegram-bot', 'channel', 'post', 'schedule'])
    expect(GUIDE_STEPS.every(({ reasons }) => reasons.length > 0)).toBe(true)
  })

  it('are done by what the service checked, and are left otherwise', () => {
    const facts = { ...NONE, geminiKey: true, telegramBot: true, channel: true }

    expect(ids(stepsLeft(GUIDE_GOAL.Channel, NONE))).toEqual(ids(stepsOf(GUIDE_GOAL.Channel)))
    expect(ids(stepsLeft(GUIDE_GOAL.Channel, facts))).toEqual(['post', 'schedule'])
    expect(ids(stepsLeft(GUIDE_GOAL.Digest, { ...facts, digest: true, switchedOn: true }))).toEqual([])
  })

  it('know the way a bot is on from what it has, and the pages’ queries', () => {
    expect(goalOfFacts({ channel: true, digest: true })).toBe('channel')
    expect(goalOfFacts({ channel: false, digest: true })).toBe('digest')
    expect(goalOfFacts({ channel: false, digest: false })).toBeUndefined()
    expect(goalOf('digest')).toBe('digest')
    expect(goalOf('other')).toBeUndefined()
    expect(guideStepOf('where')).toBe(WHERE_STEP)
    expect(guideStepOf('post')).toBe('post')
    expect(guideStepOf('keys')).toBeUndefined()
    expect(guidePath('key', 'b1', 'digest')).toBe('/app/welcome?step=key&goal=digest&bot=b1')
  })

  it('take a step added to the list with no other change, on its way and in the list shown', () => {
    const later: GuideStep = {
      id: 'later',
      goals: [GUIDE_GOAL.Digest],
      done: ({ postSent }) => postSent,
      reasons: ['x']
    }
    const steps = [...GUIDE_STEPS.slice(0, -1), later, ...GUIDE_STEPS.slice(-1)]

    expect(ids(stepsOf(GUIDE_GOAL.Digest, steps))).toEqual(['key', 'digest', 'later', 'schedule'])
    expect(ids(stepsLeft(GUIDE_GOAL.Digest, { ...NONE, geminiKey: true, digest: true }, steps))).toEqual([
      'later',
      'schedule'
    ])
    renderIn('en', <GuideProgress goal="digest" facts={NONE} botId="b1" steps={steps} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByRole('link', { name: /^3\. / })).toHaveAttribute(
      'href',
      '/en/app/welcome?step=later&goal=digest&bot=b1'
    )
  })
})

describe('the ways of the guide that the reminders of Telegram lead to', () => {
  it.each(Object.values(GUIDE_GOAL))(
    'are the steps of the %s way, each with the mark it leaves: a step added to the list is added to the contracts',
    (goal) => {
      expect(GUIDE_WAYS[goal]).toEqual(stepsOf(goal).map(({ id, marks }) => ({ step: id, mark: marks })))
    }
  )
})
