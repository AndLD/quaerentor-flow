import type { Clock } from '@quaerentor/kernel'
import type { LibraryCounts } from '../../../src/bots-library/application/bots-library-store.js'
import {
  LIBRARY_LIKES,
  LIKE_FAILURE,
  LIKE_WRITES_PER_WINDOW,
  LibraryLikes,
  type LikesStore
} from '../../../src/bots-library/application/library-likes.js'

const at = new Date('2026-12-24T10:00:00Z')
const clock: Clock = { now: () => at }
const BOT = '00000000-0000-4000-8000-0000000000b1'
const HIDDEN = '00000000-0000-4000-8000-0000000000b2'
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'

/** A store in memory: the bot BOT is public and Ann's, HIDDEN is not public. */
function memoryStore(): LikesStore & { readonly likes: Set<string> } {
  const likes = new Set<string>()
  return {
    likes,
    ownerOfPublicBot: (botId) => Promise.resolve(botId === BOT ? ANN : null),
    add: (userId, botId) => {
      likes.add(`${userId}/${botId}`)
      return Promise.resolve()
    },
    remove: (userId, botId) => {
      likes.delete(`${userId}/${botId}`)
      return Promise.resolve()
    },
    among: (userId, botIds) =>
      Promise.resolve({
        liked: botIds.filter((id) => likes.has(`${userId}/${id}`) && id === BOT),
        own: botIds.filter((id) => id === BOT && userId === ANN)
      })
  }
}

const countOf = (store: { readonly likes: Set<string> }): Pick<LibraryCounts, 'of'> => ({
  of: (ids: readonly string[]) =>
    Promise.resolve(
      new Map(
        ids.map((id) => [
          id,
          {
            likes: [...store.likes].filter((like) => like.endsWith(`/${id}`) && !like.startsWith(ANN)).length,
            copies: 0,
            copiers: 0,
            presses: 0
          }
        ])
      )
    )
})

describe('the likes of the bots library (task 25.5)', () => {
  it('has a token among the providers', () => {
    expect(typeof LIBRARY_LIKES).toBe('symbol')
  })

  it('likes a public bot once and says how many likes it has', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)

    expect(await likes.like(BOB, BOT)).toEqual({ ok: true, value: { liked: true, likes: 1 } })
    expect(await likes.like(BOB, BOT)).toEqual({ ok: true, value: { liked: true, likes: 1 } })
    expect(store.likes.size).toBe(1)
  })

  it('takes the like back, and it is no error to have none', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)
    await likes.like(BOB, BOT)

    expect(await likes.unlike(BOB, BOT)).toEqual({ ok: true, value: { liked: false, likes: 0 } })
    expect(await likes.unlike(BOB, BOT)).toEqual({ ok: true, value: { liked: false, likes: 0 } })
  })

  it('does not find a bot that is not public, an unknown one or one that is no id, to like or to take back', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)

    for (const id of [HIDDEN, 'not-an-id']) {
      expect(await likes.like(BOB, id)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
      expect(await likes.unlike(BOB, id)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    }
    expect(store.likes.size).toBe(0)
  })

  it("refuses the owner's like of their own bot", async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)

    expect(await likes.like(ANN, BOT)).toEqual({ ok: false, error: LIKE_FAILURE.OwnBot })
    expect(store.likes.size).toBe(0)
  })

  it('turns a user away who presses too often, and not another user', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)
    for (let press = 0; press < LIKE_WRITES_PER_WINDOW; press += 1) await likes.like(BOB, BOT)

    expect(await likes.like(BOB, BOT)).toEqual({ ok: false, error: LIKE_FAILURE.TooMany })
    expect(await likes.unlike(BOB, BOT)).toEqual({ ok: false, error: LIKE_FAILURE.TooMany })
    expect((await likes.like('00000000-0000-4000-8000-00000000000c', BOT)).ok).toBe(true)
  })

  it('tells which of the asked bots the user liked and which are theirs, once for an id asked twice', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, countOf(store), clock)
    await likes.like(BOB, BOT)

    expect(await likes.mine(BOB, [BOT, BOT, HIDDEN, 'nope'])).toEqual({ ok: true, value: { liked: [BOT], own: [] } })
    expect(await likes.mine(ANN, [BOT])).toEqual({ ok: true, value: { liked: [], own: [BOT] } })
  })

  it('counts zero for a bot that the counts do not know, and no ids for an empty question', async () => {
    const store = memoryStore()
    const likes = new LibraryLikes(store, { of: () => Promise.resolve(new Map()) }, clock)

    expect(await likes.like(BOB, BOT)).toEqual({ ok: true, value: { liked: true, likes: 0 } })
    expect(await likes.mine(BOB, [])).toEqual({ ok: true, value: { liked: [], own: [] } })
  })
})
