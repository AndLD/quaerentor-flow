import { jest } from '@jest/globals'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import {
  EARLIER_TEXTS,
  WriteGeneratedText
} from '../../../../../src/writing/application/writing/write-generated-text.js'
import type { PostTemplate } from '../../../../../src/writing/domain/post-template.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'

const KYIV = { timeZone: 'Europe/Kyiv', language: 'uk' } as const

// 22:30 UTC on Tuesday the 1st is already Wednesday the 2nd in Kyiv
const at = new Date('2026-12-01T22:30:00Z')
const plain: PostTemplate = {
  header: { text: 'Новини', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title}', style: 'plain' }
}
const template: PostTemplate = {
  ...plain,
  footer: [
    { text: '#дайджест', style: 'plain' },
    { text: '{generated}', style: 'spoiler', prompt: 'Напиши добрі слова.', fallback: 'Бережіть себе' }
  ]
}

function setUp(earlier: () => Promise<readonly string[]> = () => Promise.resolve([])): {
  model: FakeLanguageModel
  lastGeneratedTexts: jest.Mock
  useCase: WriteGeneratedText
} {
  const model = new FakeLanguageModel()
  const lastGeneratedTexts = jest.fn(earlier)
  return { model, lastGeneratedTexts, useCase: new WriteGeneratedText(model, { lastGeneratedTexts }) }
}

describe('WriteGeneratedText', () => {
  it.each<[string, PostTemplate]>([
    ['no footer', plain],
    ['a footer with no prompt', { ...plain, footer: [{ text: 'Бережіть себе', style: 'spoiler' }] }]
  ])('asks nothing for a template with %s', async (_case, without) => {
    const { useCase, model, lastGeneratedTexts } = setUp()

    expect(await useCase.write(without, at, KYIV)).toBeUndefined()
    expect(model.requests).toEqual([])
    expect(lastGeneratedTexts).not.toHaveBeenCalled()
  })

  it('asks once by the owner’s prompt, with the date, the weekday and the last texts as data, and no news', async () => {
    const { useCase, model, lastGeneratedTexts } = setUp(() => Promise.resolve(['Ви сильні', 'Усміхніться']))
    model.reply({ answer: { text: ' Обійміть\nблизьких ' } })

    expect(await useCase.write(template, at, KYIV)).toMatchObject({ text: 'Обійміть близьких' })

    expect(lastGeneratedTexts).toHaveBeenCalledWith(EARLIER_TEXTS)
    expect(EARLIER_TEXTS).toBe(30)
    expect(model.requests).toHaveLength(1)
    expect(model.requests[0]?.instruction).toContain('Напиши добрі слова.')
    expect(model.requests[0]?.instruction).toContain('at most 150 characters')
    expect(model.requests[0]?.instruction).not.toContain('Ви сильні')
    expect(JSON.parse(model.requests[0]?.input ?? '')).toEqual({
      date: '2 грудня',
      weekday: 'Середа',
      earlierTexts: ['Ви сильні', 'Усміхніться']
    })
  })

  it('asks with the prompt filled with the moment of the post, so a morning post is asked for the morning (I-36)', async () => {
    const { useCase, model } = setUp()
    model.reply({ answer: { text: 'Гарного ранку' } })
    const timed: PostTemplate = {
      ...plain,
      footer: [
        {
          text: '{generated}',
          style: 'spoiler',
          prompt: 'Пост виходить: {weekday}, {date}, о {time}; пора доби: {partOfDay}.',
          fallback: 'Бережіть себе'
        }
      ]
    }

    // 05:00 UTC on Wednesday the 2nd is 07:00 in Kyiv
    await useCase.write(timed, new Date('2026-12-02T05:00:00Z'), KYIV)

    expect(model.requests[0]?.instruction).toContain('Пост виходить: Середа, 2 грудня, о 07:00; пора доби: ранок.')
  })

  it('asks an English bot with an English date, weekday and part of the day (I-48)', async () => {
    const { useCase, model } = setUp()
    model.reply({ answer: { text: 'Good morning' } })
    const timed: PostTemplate = {
      ...plain,
      footer: [
        {
          text: '{generated}',
          style: 'spoiler',
          prompt: '{weekday}, {date}, {time}: {partOfDay}.',
          fallback: 'Take care'
        }
      ]
    }

    await useCase.write(timed, new Date('2026-12-02T05:00:00Z'), { ...KYIV, language: 'en' })

    expect(model.requests[0]?.instruction).toContain('Wednesday, 2 December, 07:00: morning.')
    expect(JSON.parse(model.requests[0]?.input ?? '')).toMatchObject({ date: '2 December', weekday: 'Wednesday' })
  })

  it('gives the problem of an unusable text, and checks a correction by the same rules', async () => {
    const { useCase, model } = setUp(() => Promise.resolve(['Ви сильні']))
    model.reply({ answer: { text: 'ви, сильні!' } }, { answer: { text: 'Обійміть близьких' } })

    expect(await useCase.write(template, at, KYIV)).toEqual({ problem: 'the text repeats the one of an earlier post' })

    const written = await useCase.write(template, at, KYIV)
    if (written === undefined || !('text' in written)) {
      throw new Error('the model wrote a text')
    }
    expect(written.problemOf('Ви сильні.')).toBe('the text repeats the one of an earlier post')
    expect(written.problemOf('я'.repeat(151))).toBe('the text has 151 characters, over the limit of 150')
    expect(written.problemOf('Обійміть рідних')).toBeUndefined()
  })

  it('gives the problem of a failed request', async () => {
    const failing = setUp()
    failing.model.reply({ failure: new LanguageModelFailed('overloaded') })
    expect(await failing.useCase.write(template, at, KYIV)).toEqual({
      problem: 'the language model failed: overloaded'
    })
  })

  it('does not hide an unexpected error', async () => {
    const { useCase, model } = setUp()
    model.reply({ failure: new Error('a bug') })
    await expect(useCase.write(template, at, KYIV)).rejects.toThrow('a bug')
  })
})
