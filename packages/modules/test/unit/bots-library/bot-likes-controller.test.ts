import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { failed, succeeded } from '@quaerentor/kernel'
import {
  LIKE_FAILURE,
  type LibraryLikes,
  type LikeFailure
} from '../../../src/bots-library/application/library-likes.js'
import { BotLikesController } from '../../../src/bots-library/interfaces/bots-library.controller.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const user = { id: '00000000-0000-4000-8000-00000000000b' } as never

const refusing = (failure: LikeFailure): BotLikesController =>
  new BotLikesController({
    like: () => Promise.resolve(failed(failure)),
    unlike: () => Promise.resolve(failed(failure)),
    mine: () => Promise.resolve(failed(failure))
  } as unknown as LibraryLikes)

describe('the routes of the likes (task 25.5)', () => {
  it('answer the state of the like', async () => {
    const controller = new BotLikesController({
      like: () => Promise.resolve(succeeded({ liked: true, likes: 3 })),
      unlike: () => Promise.resolve(succeeded({ liked: false, likes: 2 })),
      mine: () => Promise.resolve(succeeded({ liked: [BOT], own: [] }))
    } as unknown as LibraryLikes)

    expect(await controller.like(user, BOT)).toEqual({ liked: true, likes: 3 })
    expect(await controller.unlike(user, BOT)).toEqual({ liked: false, likes: 2 })
    expect(await controller.mine(user, { botIds: [BOT] })).toEqual({ liked: [BOT], own: [] })
  })

  it('answer 404 for a bot that is not public', async () => {
    await expect(Promise.resolve(refusing(LIKE_FAILURE.NotFound).like(user, BOT))).rejects.toBeInstanceOf(
      NotFoundException
    )
  })

  it("answer 409 own_bot_like for the owner's own bot", async () => {
    const refusal = await Promise.resolve(refusing(LIKE_FAILURE.OwnBot).like(user, BOT)).catch(
      (error: unknown) => error
    )

    expect(refusal).toBeInstanceOf(ConflictException)
    expect((refusal as ConflictException).getResponse()).toMatchObject({ code: API_ERROR_CODE.OwnBotLike })
  })

  it('answer 429 too_many_attempts when a user asks too often, to like, to take back or to ask', async () => {
    const controller = refusing(LIKE_FAILURE.TooMany)
    for (const call of [
      () => controller.like(user, BOT),
      () => controller.unlike(user, BOT),
      () => controller.mine(user, { botIds: [BOT] })
    ]) {
      const refusal = await Promise.resolve(call()).catch((error: unknown) => error)
      expect(refusal).toBeInstanceOf(HttpException)
      expect((refusal as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS)
      expect((refusal as HttpException).getResponse()).toMatchObject({ code: API_ERROR_CODE.TooManyAttempts })
    }
  })
})
