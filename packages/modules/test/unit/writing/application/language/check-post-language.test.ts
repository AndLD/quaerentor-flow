import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { CheckPostLanguage } from '../../../../../src/writing/application/language/check-post-language.js'
import { LANGUAGE_PACKS } from '../../../../../src/writing/domain/language-pack.js'
import type { LanguageRules } from '../../../../../src/writing/domain/language-rules.js'
import { LanguageVerdict } from '../../../../../src/writing/domain/language-verdict.js'
import type { PostTemplate } from '../../../../../src/writing/domain/post-template.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'
import { anItem } from '../../../../support/writing/builders/item.js'

const template: PostTemplate = {
  header: { text: 'Новини за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title} ({source})', style: 'plain', linked: 'title' }
}
const withSummary: PostTemplate = { ...template, item: { text: '{title}: {summary}', style: 'plain' } }

const rate = anItem({ id: 'rate', title: 'НБУ зберіг облікову ставку', summary: 'Ставка — 15,5 %.' })
const metro = anItem({ id: 'metro', title: 'Kyiv opens a new metro station', summary: 'Станцію відкрили.' })
const post = 'post-1'

const rules: LanguageRules = { pack: LANGUAGE_PACKS.uk, notes: ['Latin names are fine.'] }
const checked = (ref: string, problems: string[] = [], corrected: string | null = null, inLanguage = true): object => ({
  ref,
  problems,
  corrected,
  inLanguage
})
const ok = (ref: string): object => checked(ref)

function setUp(): { model: FakeLanguageModel; logged: object[]; check: CheckPostLanguage } {
  const model = new FakeLanguageModel()
  const logged: object[] = []
  const log = {
    info: (fields: object) => void logged.push(fields),
    warn: (fields: object) => void logged.push(fields)
  }
  return { model, logged, check: new CheckPostLanguage(model, rules, log) }
}

describe('CheckPostLanguage', () => {
  it('passes a post written in Ukrainian with one request, checking only the texts the template shows', async () => {
    const { model, check } = setUp()
    model.reply({ answer: { texts: [ok('t1')] } })

    const result = await check.check(post, [rate], template)

    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [rate], leftOut: [], titleHighlights: new Map() })
    expect(model.requests).toHaveLength(1)
    expect(JSON.parse(model.requests[0]?.input ?? '')).toEqual({ texts: [{ ref: 't1', text: rate.title }] })
  })

  it('passes a post after its one correction, with the corrected texts and the link untouched', async () => {
    const { model, check } = setUp()
    model.reply(
      {
        answer: {
          texts: [ok('t1'), ok('t2'), checked('t3', ['англійською'], 'Київ відкрив нову станцію метро'), ok('t4')]
        }
      },
      { answer: { texts: [ok('t1'), ok('t2'), ok('t3'), ok('t4')] } }
    )

    const result = await check.check(post, [rate, metro], withSummary)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate, { ...metro, title: 'Київ відкрив нову станцію метро' }],
      leftOut: [],
      titleHighlights: new Map()
    })
    expect(JSON.parse(model.requests[1]?.input ?? '')).toMatchObject({
      texts: [{}, {}, { ref: 't3', text: 'Київ відкрив нову станцію метро' }, {}]
    })
  })

  it('finds the letters Ukrainian does not use even when the model sees no problem, and corrects them', async () => {
    const { model, check } = setUp()
    const russian = anItem({ id: 'ru', title: 'Объявлена эвакуация' })
    model.reply({ answer: { texts: [checked('t1', [], 'Оголошено евакуацію')] } }, { answer: { texts: [ok('t1')] } })

    const result = await check.check(post, [russian], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [{ ...russian, title: 'Оголошено евакуацію' }],
      leftOut: [],
      titleHighlights: new Map()
    })
  })

  it('checks a post of 300 items in requests of at most 100 texts, the generated text with the last (I-119)', async () => {
    const { model, check } = setUp()
    const items = Array.from({ length: 300 }, (_none, index) => anItem({ id: `item-${String(index + 1)}` }))
    const answersOf = (count: number): { answer: object } => ({
      answer: { texts: Array.from({ length: count }, (_none, index) => ok(`t${String(index + 1)}`)) }
    })
    model.reply(answersOf(100), answersOf(100), answersOf(101))

    const result = await check.check(post, items, template, { generatedText: 'Бережіть себе.' })

    expect(result).toMatchObject({ verdict: LanguageVerdict.Passed, items, leftOut: [] })
    expect(model.requests.map(({ input }) => (JSON.parse(input) as { texts: unknown[] }).texts.length)).toEqual([
      100, 100, 101
    ])
  })

  it('publishes all 30 items of a post whose second check still names three titles, with their corrections (I-16)', async () => {
    const { model, logged, check } = setUp()
    const named = [
      'Корецький: Кількість ухилянтів суттєво зростає, сотні тисяч будуть розброньовані',
      'ТЦК подав чоловіка в розшук без протоколу та постанови про штраф: суд зобов’язав прибрати дані з «Резерв+',
      '"Нуль ударів у площину". Полегенько назвав головну проблему Оболоні після поразки від Карпат'
    ]
    const items = Array.from({ length: 30 }, (_none, index) =>
      anItem({ id: `n${String(index + 1)}`, title: named[index] ?? `Новина ${String(index + 1)}` })
    )
    const closed = `${named[1] ?? ''}»`
    const refs = items.map((_item, index) => `t${String(index + 1)}`)
    model.reply(
      { answer: { texts: refs.map((ref, index) => (index < 3 ? checked(ref, ['пунктуація']) : ok(ref))) } },
      {
        answer: {
          texts: refs.map((ref, index) => {
            if (index === 0) {
              return checked(ref, ['«розброньовані» — калька'])
            }
            if (index === 1) {
              return checked(ref, ['немає закривних лапок'], closed)
            }
            return index === 2 ? checked(ref, ['назва клубу без лапок'], 'null') : ok(ref)
          })
        }
      }
    )

    const result = await check.check(post, items, template)

    expect(result).toMatchObject({ verdict: LanguageVerdict.Passed, leftOut: [] })
    const titles = result.verdict === LanguageVerdict.Passed ? result.items.map((item) => item.title) : []
    expect(titles).toHaveLength(30)
    expect(titles.slice(0, 3)).toEqual([named[0], closed, named[2]])
    expect(logged).toEqual([
      {
        postId: 'post-1',
        corrected: [{ text: 'the title of item 2', from: named[1], to: closed }],
        remaining: ['the title of item 1: «розброньовані» — калька', 'the title of item 3: назва клубу без лапок'],
        leftOut: []
      }
    ])
  })

  it('leaves out alone an item whose title stays Russian after both corrections', async () => {
    const { model, check } = setUp()
    const still = checked('t2', ['російською'], null, false)
    model.reply({ answer: { texts: [ok('t1'), still] } }, { answer: { texts: [ok('t1'), still] } })

    const result = await check.check(post, [rate, metro], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate],
      leftOut: ['metro'],
      titleHighlights: new Map()
    })
  })

  it('leaves out an item that keeps a letter Ukrainian does not use, whatever the model says', async () => {
    const { model, check } = setUp()
    const russian = anItem({ id: 'ru', title: 'Объявлена эвакуация' })
    model.reply({ answer: { texts: [ok('t1'), ok('t2')] } }, { answer: { texts: [ok('t1'), ok('t2')] } })

    const result = await check.check(post, [rate, russian], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate],
      leftOut: ['ru'],
      titleHighlights: new Map()
    })
  })

  it('corrects a text the model says is not Ukrainian even with no problem named', async () => {
    const { model, check } = setUp()
    model.reply(
      { answer: { texts: [checked('t1', [], 'Київ відкрив станцію', false)] } },
      { answer: { texts: [ok('t1')] } }
    )

    const result = await check.check(post, [metro], template)

    expect(result).toMatchObject({ items: [{ title: 'Київ відкрив станцію' }], leftOut: [] })
  })

  it('stores a post with no item left as rejected, with the reason', async () => {
    const { model, check } = setUp()
    const wrong = { texts: [checked('t1', ['англійською'], null, false)] }
    model.reply({ answer: wrong }, { answer: wrong })

    const result = await check.check(post, [metro], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Rejected,
      reason: 'no item of the post is in Ukrainian after the corrections; the title of item 1: англійською'
    })
  })

  it('takes no empty, far too long or "null" correction', async () => {
    const { model, check } = setUp()
    const third = anItem({ id: 'third', title: 'Третя новина' })
    model.reply(
      {
        answer: {
          texts: [
            checked('t1', ['кома'], ' '),
            checked('t2', ['кома'], 'x'.repeat(500)),
            checked('t3', ['кома'], 'NULL')
          ]
        }
      },
      { answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } }
    )

    const result = await check.check(post, [rate, metro, third], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate, metro, third],
      leftOut: [],
      titleHighlights: new Map()
    })
    expect(JSON.parse(model.requests[1]?.input ?? '')).toEqual({
      texts: [
        { ref: 't1', text: rate.title },
        { ref: 't2', text: metro.title },
        { ref: 't3', text: third.title }
      ]
    })
  })

  it('checks the summary of the post after the texts of the items, and passes it corrected (task 6.11)', async () => {
    const { model, check } = setUp()
    model.reply(
      {
        answer: { texts: [ok('t1'), ok('t2'), checked('t3', ['російською'], 'Ставку збережено')] }
      },
      { answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } }
    )

    const result = await check.check(post, [rate, metro], template, { summary: 'Ставку сохранили' })

    expect((JSON.parse(model.requests[0]?.input ?? '') as { texts: unknown[] }).texts[2]).toEqual({
      ref: 't3',
      text: 'Ставку сохранили'
    })
    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate, metro],
      leftOut: [],
      titleHighlights: new Map(),
      summary: 'Ставку збережено'
    })
  })

  it('passes the summary as it is when it has no problem, and leaves out alone one that stays Russian', async () => {
    const passing = setUp()
    passing.model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })
    expect(await passing.check.check(post, [rate], template, { summary: 'Ставку збережено' })).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate],
      leftOut: [],
      titleHighlights: new Map(),
      summary: 'Ставку збережено'
    })

    const failing = setUp()
    const wrong = { texts: [ok('t1'), checked('t2', ['російською'], null, false)] }
    failing.model.reply({ answer: wrong }, { answer: wrong })
    expect(await failing.check.check(post, [rate], template, { summary: 'Ставку сохранили' })).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate],
      leftOut: [],
      titleHighlights: new Map()
    })
  })

  describe('with the generated text of the footer (task 6.14)', () => {
    const generatedText = 'Бережіть тих хто поруч'

    it('checks it with the items in the same request, and passes it as it is', async () => {
      const { model, check } = setUp()
      model.reply({ answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } })

      const result = await check.check(post, [rate], template, { summary: 'Ставку збережено', generatedText })

      expect(JSON.parse(model.requests[0]?.input ?? '')).toMatchObject({ texts: [{}, {}, { text: generatedText }] })
      expect(result).toEqual({
        verdict: LanguageVerdict.Passed,
        items: [rate],
        leftOut: [],
        titleHighlights: new Map(),
        summary: 'Ставку збережено',
        generatedText
      })
    })

    it('reads it again alone when it alone has a problem, and passes it corrected', async () => {
      const { model, check } = setUp()
      model.reply(
        { answer: { texts: [ok('t1'), checked('t2', ['кома'], 'Бережіть тих, хто поруч')] } },
        { answer: { texts: [ok('t1')] } }
      )

      const result = await check.check(post, [rate], template, { generatedText })

      expect(JSON.parse(model.requests[1]?.input ?? '')).toEqual({
        texts: [{ ref: 't1', text: 'Бережіть тих, хто поруч' }]
      })
      expect(result).toMatchObject({ items: [rate], leftOut: [], generatedText: 'Бережіть тих, хто поруч' })
    })

    it('reads it again with the others when an item has a problem too, and leaves it out alone when it stays Russian', async () => {
      const { model, check } = setUp()
      const russian = checked('t2', ['російською'], null, false)
      model.reply(
        { answer: { texts: [checked('t1', ['тире'], 'НБУ зберіг ставку'), russian] } },
        { answer: { texts: [ok('t1'), russian] } }
      )

      const result = await check.check(post, [rate], template, { generatedText })

      expect(result).toEqual({
        verdict: LanguageVerdict.Passed,
        items: [{ ...rate, title: 'НБУ зберіг ставку' }],
        leftOut: [],
        titleHighlights: new Map()
      })
    })

    it.each([
      ['misses it', [ok('t1')]],
      ['checks it twice', [ok('t1'), ok('t2'), ok('t2')]]
    ])('leaves it out alone, with no failure, when each answer %s', async (_case, texts) => {
      const { model, check } = setUp()
      model.reply({ answer: { texts } }, { answer: { texts: [] } })

      expect(await check.check(post, [rate], template, { generatedText })).toEqual({
        verdict: LanguageVerdict.Passed,
        items: [rate],
        leftOut: [],
        titleHighlights: new Map()
      })
    })

    it('leaves it out alone when the request that reads it again fails, and does not hide an unexpected error', async () => {
      const wrong = { answer: { texts: [ok('t1'), checked('t2', ['кома'])] } }
      const failing = setUp()
      failing.model.reply(wrong, { failure: new LanguageModelFailed('overloaded') })
      expect(await failing.check.check(post, [rate], template, { generatedText })).toEqual({
        verdict: LanguageVerdict.Passed,
        items: [rate],
        leftOut: [],
        titleHighlights: new Map()
      })

      const broken = setUp()
      broken.model.reply(wrong, { failure: new Error('a bug') })
      await expect(broken.check.check(post, [rate], template, { generatedText })).rejects.toThrow('a bug')
    })
  })

  it('asks the model nothing when the template shows no text of an item', async () => {
    const { model, check } = setUp()
    const result = await check.check(post, [rate], { ...template, item: { text: '• {source}', style: 'plain' } })
    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [rate], leftOut: [], titleHighlights: new Map() })
    expect(model.requests).toEqual([])
  })

  it.each([
    ['misses too many texts', { texts: [ok('t1')] }, '1 of 2 texts are not checked'],
    ['names a text it was not given instead', { texts: [ok('t1'), ok('t7')] }, 'unknownRef 1, unchecked 1']
  ])('fails when the answer %s', async (_case, answer, reason) => {
    const { model, check } = setUp()
    model.reply({ answer })
    const checking = check.check(post, [rate, metro], template)
    await expect(checking).rejects.toThrow(LanguageModelFailed)
    await expect(checking).rejects.toMatchObject({
      cause: { issues: [{ message: expect.stringContaining(reason) as string }] }
    })
  })

  describe('an answer with a few mistakes (I-29)', () => {
    const items = Array.from({ length: 5 }, (_none, index) => ({ ...rate, id: `item-${String(index + 1)}` }))
    const four = [ok('t1'), ok('t2'), ok('t3'), ok('t4')]

    it('uses the checks of an answer with an unknown reference and a text checked twice', async () => {
      const { model, logged, check } = setUp()
      model.reply({ answer: { texts: [...four, ok('t5'), ok('t5'), ok('t99')] } })

      const result = await check.check(post, items, template)

      expect(result).toEqual({ verdict: LanguageVerdict.Passed, items, leftOut: [], titleHighlights: new Map() })
      expect(model.requests).toHaveLength(1)
      expect(model.requests[0]?.secondModelOnRefusal).toBe(true)
      expect(logged).toEqual([
        { texts: 5, counts: { repeatedRef: 1, unknownRef: 1 }, first: ['repeatedRef t5', 'unknownRef t99'] }
      ])
    })

    it('checks a text the first answer misses again, and keeps it when the second one passes it', async () => {
      const { model, check } = setUp()
      model.reply({ answer: { texts: four } }, { answer: { texts: [...four, ok('t5')] } })

      await expect(check.check(post, items, template)).resolves.toEqual({
        verdict: LanguageVerdict.Passed,
        items,
        leftOut: [],
        titleHighlights: new Map()
      })
      expect(model.requests).toHaveLength(2)
    })

    it('leaves out alone an item whose text neither answer checks', async () => {
      const { model, check } = setUp()
      model.reply({ answer: { texts: four } }, { answer: { texts: four } })

      await expect(check.check(post, items, template)).resolves.toEqual({
        verdict: LanguageVerdict.Passed,
        items: items.slice(0, 4),
        leftOut: ['item-5'],
        titleHighlights: new Map()
      })
    })
  })

  it('gives the highlights of a rewritten title and summary, those of the last correction that the text holds (I-95)', async () => {
    const { model, check } = setUp()
    const sale = anItem({ id: 'sale', title: 'Квитки по 200 грн до 21 грудня' })
    model.reply(
      {
        answer: {
          texts: [
            checked('t1', ['англійською'], 'Квитки по 250 грн до 22 грудня'),
            {
              ...checked('t2', ['помилка'], 'Ставка 15,5 % до 18 грудня'),
              numbers: ['15,5 %', 'нема'],
              dates: ['18 грудня']
            }
          ]
        }
      },
      {
        answer: {
          texts: [{ ...checked('t1', ['ще'], 'Квитки по 300 грн'), numbers: ['300 грн'], dates: [] }, ok('t2')]
        }
      }
    )

    const result = await check.check(post, [sale], template, { summary: 'Ставка 15.5 % до 18 грудня' })

    expect(result).toMatchObject({
      summary: 'Ставка 15,5 % до 18 грудня',
      summaryHighlights: [
        { kind: 'number', text: '15,5 %' },
        { kind: 'date', text: '18 грудня' }
      ]
    })
    expect(result.verdict === LanguageVerdict.Passed && result.titleHighlights).toEqual(
      new Map([['sale', [{ kind: 'number', text: '300 грн' }]]])
    )
  })
})
