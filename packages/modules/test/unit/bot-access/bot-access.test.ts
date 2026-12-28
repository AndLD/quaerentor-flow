import { actorOf, allows, BOT_ACCESS, BOT_NEED, guestAccessOf, GUEST_ACCESS } from '../../../src/bot-access/index.js'
import {
  BotGuests,
  STANDING_REFUSAL,
  type BotGuestRepository,
  type BotStanding
} from '../../../src/bots/application/bot-guests.js'
import { channelsChanged } from '../../../src/bots/domain/bot-version.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const ANN = '00000000-0000-4000-8000-00000000000a'
const EDDIE = '00000000-0000-4000-8000-00000000000e'

describe('the one rule of access to a bot (task 22.1)', () => {
  it('lets the owner do all, a manager all but what is the owner’s alone, an editor change what is posted, and a viewer see', () => {
    const table = Object.values(BOT_ACCESS).map((access) => [
      access,
      allows(access, BOT_NEED.View),
      allows(access, BOT_NEED.Edit),
      allows(access, BOT_NEED.Manage),
      allows(access, BOT_NEED.Owner)
    ])

    expect(table).toEqual([
      ['owner', true, true, true, true],
      ['manager', true, true, true, false],
      ['editor', true, true, false, false],
      ['viewer', true, false, false, false]
    ])
  })

  it('reads a stored access that it does not know as the lesser one', () => {
    expect([
      guestAccessOf('manager'),
      guestAccessOf('editor'),
      guestAccessOf('viewer'),
      guestAccessOf('owner'),
      guestAccessOf('')
    ]).toEqual([
      GUEST_ACCESS.Manager,
      GUEST_ACCESS.Editor,
      GUEST_ACCESS.Viewer,
      GUEST_ACCESS.Viewer,
      GUEST_ACCESS.Viewer
    ])
  })

  it('names the guest as the one who acts, and the owner otherwise', () => {
    expect(actorOf({ id: ANN })).toBe(ANN)
    expect(actorOf({ id: ANN, by: EDDIE })).toBe(EDDIE)
  })
})

describe('the channels of a bot, which only its owner changes', () => {
  const digestOnly = ({ network }: { network: string }): boolean => network === 'telegram-digest'
  const [destination] = ownerConfiguration.destinations
  if (destination === undefined) throw new Error('The owner configuration has a channel')
  const stored = { destinations: [destination] }

  it('takes a template for no change of the place', () => {
    const header = { ...destination.template.header, text: 'Another' }
    const retemplated = { destinations: [{ ...destination, template: { ...destination.template, header } }] }

    expect(channelsChanged(stored, stored)).toBe(false)
    expect(channelsChanged(stored, retemplated)).toBe(false)
  })

  it('sees a channel added, taken away, moved, or switched to another mode', () => {
    expect(channelsChanged(stored, { destinations: [] })).toBe(true)
    expect(channelsChanged(stored, { destinations: [destination, { ...destination, id: 'second' }] })).toBe(true)
    expect(channelsChanged(stored, { destinations: [{ ...destination, channel: '@elsewhere' }] })).toBe(true)
    expect(channelsChanged(stored, { destinations: [{ ...destination, id: 'renamed' }] })).toBe(true)
    expect(channelsChanged(stored, { destinations: [{ ...destination, mode: 'off' }] })).toBe(true)
  })

  it('takes the digest alone for a manager’s concern: their channels move, the owner’s private chat does not', () => {
    const digest = { ...destination, id: 'digest', network: 'telegram-digest', channel: 'digest' }
    const withDigest = { destinations: [destination, digest] }

    expect(channelsChanged(stored, { destinations: [] }, digestOnly)).toBe(false)
    expect(channelsChanged(stored, { destinations: [{ ...destination, channel: '@elsewhere' }] }, digestOnly)).toBe(
      false
    )
    expect(channelsChanged(stored, withDigest, digestOnly)).toBe(true)
    expect(channelsChanged(withDigest, stored, digestOnly)).toBe(true)
    expect(channelsChanged(withDigest, { destinations: [destination, { ...digest, mode: 'off' }] }, digestOnly)).toBe(
      true
    )
    expect(channelsChanged(withDigest, withDigest, digestOnly)).toBe(false)
  })
})

describe('the guests of a bot', () => {
  const standing = (access: BotStanding['access']): BotStanding => ({
    botId: BOT,
    access,
    ownerId: ANN,
    ownerLanguage: 'uk',
    ownerTimeZone: 'Europe/Kyiv'
  })
  const repository = (held: Record<string, BotStanding | null>): BotGuestRepository & { given: string[] } => {
    const given: string[] = []
    return {
      given,
      standingOf: (userId) => Promise.resolve(held[userId] ?? null),
      grant: (_bot, userId, access) => {
        given.push(`${userId}:${access}`)
        return Promise.resolve()
      },
      end: () => Promise.resolve(true)
    }
  }

  it('answers a bot that does not exist for a person who has no access, and "not enough" for a guest who asks for more', async () => {
    const guests = new BotGuests(repository({ [ANN]: standing('owner'), [EDDIE]: standing('editor') }))

    expect(guests.judge(await guests.standingOf(EDDIE, BOT), BOT_NEED.Edit)).toBeNull()
    expect(guests.judge(await guests.standingOf(EDDIE, BOT), BOT_NEED.Owner)).toBe(STANDING_REFUSAL.NotEnough)
    expect(guests.judge(await guests.standingOf('stranger', BOT), BOT_NEED.View)).toBe(STANDING_REFUSAL.NoSuchBot)
    expect(guests.judge(await guests.standingOf(ANN, 'not-an-id'), BOT_NEED.View)).toBe(STANDING_REFUSAL.NoSuchBot)
  })

  it('lets only the owner give access, and never to themselves', async () => {
    const store = repository({ [ANN]: standing('owner'), [EDDIE]: standing('editor') })
    const guests = new BotGuests(store)

    expect(await guests.grant(BOT, EDDIE, GUEST_ACCESS.Viewer, EDDIE)).toBe(false)
    expect(await guests.grant(BOT, ANN, GUEST_ACCESS.Editor, ANN)).toBe(false)
    expect(await guests.grant(BOT, 'vera', GUEST_ACCESS.Viewer, ANN)).toBe(true)
    expect(store.given).toEqual(['vera:viewer'])
  })
})
