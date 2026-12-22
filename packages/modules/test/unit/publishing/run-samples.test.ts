import { PostBlockKind } from '@quaerentor/kernel'
import {
  RunSampleRefused,
  RunSamples,
  type RunPostSource,
  type StoredRunPost
} from '../../../src/publishing/application/run-samples.js'

const stored: StoredRunPost = {
  language: 'uk',
  createdAt: new Date('2026-12-22T09:30:00Z'),
  blocks: [
    { kind: PostBlockKind.Lines, lines: ['<b>📰 Новини</b>'] },
    { kind: PostBlockKind.Quote, heading: '<b>ШІ</b>', lines: ['▪️ <a href="https://a.example/1">Новина</a>'] }
  ]
}

const samples = (post: StoredRunPost | undefined): RunSamples =>
  new RunSamples({ postOfRun: () => Promise.resolve(post) } satisfies RunPostSource)

describe('the sample of a run’s post', () => {
  it('keeps the bot’s language, the day of the run and the text as Telegram gets it', async () => {
    const sample = await samples(stored).of('run')

    expect(sample).toMatchObject({ language: 'uk', madeAt: '2026-12-22' })
    expect(sample.body).toContain('<b>📰 Новини</b>')
    expect(sample.body).toContain('<a href="https://a.example/1">Новина</a>')
  })

  it('refuses a run that wrote no post', async () => {
    await expect(samples(undefined).of('run')).rejects.toThrow(RunSampleRefused)
  })

  it('refuses a post with a picture', async () => {
    await expect(
      samples({ ...stored, media: { kind: 'photo', url: 'https://a.example/p.png' } }).of('run')
    ).rejects.toThrow('one text message')
  })

  it('refuses a post that takes more than one message', async () => {
    const long = { kind: PostBlockKind.Lines, lines: ['x'.repeat(3000)] } as const
    await expect(samples({ ...stored, blocks: [long, long] }).of('run')).rejects.toThrow('one text message')
  })
})
