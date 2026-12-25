import { BOT_IMAGES, BotImages } from '../../../src/bot-images/application/bot-images.js'
import { BotImagesModule } from '../../../src/bot-images/bot-images.module.js'
import { MemoryFiles } from '../../support/accounts/memory-files.js'

describe('the module of the pictures of the bots (task 25.2)', () => {
  it('makes the pictures from the file storage, the database and the clock, and tells a file that stays to the log', async () => {
    const providers = Reflect.getMetadata('providers', BotImagesModule) as {
      provide: symbol
      useFactory: (...services: unknown[]) => BotImages
    }[]
    const factory = providers.find(({ provide }) => provide === BOT_IMAGES)?.useFactory
    const files = new MemoryFiles()
    const database = {
      botProfile: {
        findUnique: () => Promise.resolve({ imageKey: 'bot-images/a.jpg', coverImageKey: null, snapshots: [] }),
        update: () => Promise.resolve({})
      },
      botSnapshot: { deleteMany: () => Promise.resolve({ count: 0 }) },
      $transaction: (run: (database: unknown) => unknown) => Promise.resolve(run(database))
    }
    files.failing.add('delete')

    const images = factory?.(files, database, { now: () => new Date('2026-12-24T10:00:00Z') })

    expect(images).toBeInstanceOf(BotImages)
    expect(images?.available).toBe(true)
    // The warning goes to the log of the module, and the deletion that failed does not fail the call
    await expect(images?.discardOf('00000000-0000-4000-8000-0000000000b1')).resolves.toBeUndefined()
    expect(files.calls).toEqual(['delete bot-images/a.jpg'])
  })
})
