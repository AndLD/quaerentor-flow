import { testServices } from '../support/services.js'
import { PublishingRunnerModule } from '@news-bot/modules/publishing'
import { createRunner } from '../../src/create-runner.js'

describe('the runner', () => {
  it('loads the modules of its stages', async () => {
    const runner = await createRunner({ logger: false }, testServices())

    expect(runner.get(PublishingRunnerModule)).toBeInstanceOf(PublishingRunnerModule)
    await runner.close()
  })
})
