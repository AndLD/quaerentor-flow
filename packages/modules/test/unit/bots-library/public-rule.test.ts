import { BOT_REVIEW_STATE, PUBLISH_BLOCK } from '@quaerentor/contracts'
import { type BotFacts, isPublic, publishObstacle } from '../../../src/bots-library/application/public-rule.js'

const PUBLIC: BotFacts = {
  published: true,
  deleted: false,
  blocked: false,
  review: BOT_REVIEW_STATE.None,
  anonymous: false,
  snapshot: true,
  owner: { active: true, deleting: false, mayPublish: true, named: true }
}

const changed = (change: Partial<Omit<BotFacts, 'owner'>> & { owner?: Partial<BotFacts['owner']> }): BotFacts => ({
  ...PUBLIC,
  ...change,
  owner: { ...PUBLIC.owner, ...change.owner }
})

describe('when a bot is public (task 25.1)', () => {
  it('is when its user published it and nothing keeps it out', () => {
    expect(isPublic(PUBLIC)).toBe(true)
    expect(publishObstacle(PUBLIC)).toBeNull()
  })

  it.each([
    ['its user did not publish it', changed({ published: false })],
    ['it is deleted', changed({ deleted: true })],
    ['an admin blocked it', changed({ blocked: true })],
    ['it has no snapshot that everyone reads (I-199)', changed({ snapshot: false })],
    ['it waits for a review', changed({ review: BOT_REVIEW_STATE.Waiting })],
    ['a review rejected it', changed({ review: BOT_REVIEW_STATE.Rejected })],
    ['its user may not publish', changed({ owner: { mayPublish: false } })],
    ['its user is blocked or waits on the waiting list', changed({ owner: { active: false } })],
    ['its user asked to delete the account', changed({ owner: { deleting: true } })],
    ['its user has no name and it is not anonymous', changed({ owner: { named: false } })]
  ])('is not when %s', (_reason, facts) => {
    expect(isPublic(facts)).toBe(false)
  })

  it.each([
    ['no review was asked', changed({ review: BOT_REVIEW_STATE.None })],
    ['an admin approved it', changed({ review: BOT_REVIEW_STATE.Approved })],
    ['it is anonymous and its user has no name', changed({ anonymous: true, owner: { named: false } })]
  ])('is when %s', (_reason, facts) => {
    expect(isPublic(facts)).toBe(true)
  })

  it('names what keeps a bot out whatever its user does, in the order of the rule', () => {
    expect(publishObstacle(changed({ blocked: true }))).toBe(PUBLISH_BLOCK.BotBlocked)
    expect(publishObstacle(changed({ owner: { mayPublish: false } }))).toBe(PUBLISH_BLOCK.UserMayNotPublish)
    expect(publishObstacle(changed({ owner: { named: false } }))).toBe(PUBLISH_BLOCK.AuthorUnnamed)
    expect(publishObstacle(changed({ owner: { active: false }, blocked: true }))).toBe(PUBLISH_BLOCK.AccountNotActive)
    expect(publishObstacle(changed({ owner: { deleting: true } }))).toBe(PUBLISH_BLOCK.AccountNotActive)
  })

  it('does not count a review as something the user can do nothing about: they may ask, and the bot waits', () => {
    expect(publishObstacle(changed({ review: BOT_REVIEW_STATE.Waiting }))).toBeNull()
    expect(publishObstacle(changed({ review: BOT_REVIEW_STATE.Rejected }))).toBeNull()
  })
})
