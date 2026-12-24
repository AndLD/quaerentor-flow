import { SETUP_STEP, type SetupStep } from '@quaerentor/contracts'
import { reminderText } from '../../src/service-bot/application/reminder-text.js'
import { LEFT, REMINDER_KIND, stopOf } from '../../src/service-bot/application/setup-stop.js'
import { isNight } from '../../src/service-bot/domain/night.js'

const S = SETUP_STEP
const marks = (...steps: SetupStep[]): ReadonlySet<SetupStep> => new Set(steps)

describe('where a user stopped, from the steps they reached', () => {
  it.each([
    [[], null],
    [[S.GuideKey], null],
    [[S.Opened], { kind: 'setup', left: LEFT.Write, path: '/app/welcome' }],
    [[S.Opened, S.SentenceWritten], { kind: 'setup', left: LEFT.StartTest, path: '/app/welcome' }],
    [[S.Opened, S.SentenceWritten, S.SettingsAccepted], { kind: 'setup', left: LEFT.StartTest, path: '/app/welcome' }],
    [[S.Opened, S.SettingsAccepted, S.TestStarted], { kind: 'setup', left: LEFT.SeePost, path: '/app/welcome' }],
    [[S.Opened, S.TestStarted, S.PostSeen], { kind: 'guide', left: LEFT.Choose, path: '/app/welcome' }],
    [[S.Opened, S.PostSeen, S.ChangedAndRetried], { kind: 'guide', left: LEFT.Choose, path: '/app/welcome' }],
    [[S.Opened, S.PostSeen, S.RealWorkChosen], { kind: 'guide', left: LEFT.Where, path: '/app/welcome?step=where' }],
    [[S.PostSeen, S.RealWorkChosen, S.GuideKey], { kind: 'guide', left: LEFT.Where, path: '/app/welcome?step=where' }],
    [
      [S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest],
      { kind: 'guide', left: LEFT.Step, step: 'schedule', path: '/app/welcome?step=schedule&goal=digest' }
    ],
    [
      [S.PostSeen, S.RealWorkChosen, S.GuideDigest],
      { kind: 'guide', left: LEFT.Step, step: 'key', path: '/app/welcome?step=key&goal=digest' }
    ],
    [
      [S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot],
      { kind: 'guide', left: LEFT.Step, step: 'channel', path: '/app/welcome?step=channel&goal=channel' }
    ],
    [
      [S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot, S.GuideChannel],
      { kind: 'guide', left: LEFT.Step, step: 'post', path: '/app/welcome?step=post&goal=channel' }
    ],
    // Done: the bot is switched on
    [[S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest, S.GuideSwitchedOn], null],
    [[S.Opened, S.GuideSwitchedOn], null]
  ] satisfies [SetupStep[], object | null][])('reads %j as %j', (steps, stop) => {
    expect(stopOf(marks(...steps))).toEqual(stop)
  })

  it('has one kind of stop for the first setup and one for the guide', () => {
    expect(stopOf(marks(S.Opened))?.kind).toBe(REMINDER_KIND.Setup)
    expect(stopOf(marks(S.Opened, S.PostSeen))?.kind).toBe(REMINDER_KIND.Guide)
  })
})

describe('the night of a person', () => {
  it.each([
    ['2026-12-21T19:59:00Z', 'Europe/Kyiv', false],
    ['2026-12-21T20:00:00Z', 'Europe/Kyiv', true],
    ['2026-12-22T05:59:00Z', 'Europe/Kyiv', true],
    ['2026-12-22T06:00:00Z', 'Europe/Kyiv', false],
    ['2026-12-22T03:30:00Z', 'America/New_York', true],
    ['2026-12-22T13:30:00Z', 'America/New_York', false],
    ['2026-07-01T20:30:00Z', 'Europe/Kyiv', true],
    ['2026-07-01T19:30:00Z', 'Europe/Kyiv', true],
    ['2026-07-01T18:30:00Z', 'Europe/Kyiv', false]
  ])('at %s in %s the night is %s', (at, zone, night) => {
    expect(isNight(new Date(at), zone)).toBe(night)
  })

  it('reads a zone that is not known as UTC', () => {
    expect(isNight(new Date('2026-12-22T03:00:00Z'), 'Mars/Olympus')).toBe(true)
    expect(isNight(new Date('2026-12-22T12:00:00Z'), 'Mars/Olympus')).toBe(false)
  })
})

describe('the text of a reminder', () => {
  it.each(['en', 'uk', 'ru'] as const)('names what is left, the very step, and the ways to stop, in %s', (language) => {
    const stop = stopOf(marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest))
    if (stop === null) throw new Error('no stop')
    const text = reminderText(stop, language, 'https://flow.example')
    expect(text).toContain(`https://flow.example/${language}/app/welcome?step=schedule&goal=digest`)
    expect(text).toContain(`https://flow.example/${language}/app/settings/notifications`)
    expect(text).toContain('/stop')
    expect(text.split('\n\n')).toHaveLength(3)
  })

  it('has a line for a step that the list does not know yet', () => {
    const stop = { kind: REMINDER_KIND.Guide, left: LEFT.Step, step: 'later', path: '/app/welcome?step=later' }
    expect(reminderText(stop, 'en', 'https://x').split('\n\n')[0]).toContain('a step of the setup is waiting')
    expect(reminderText(stop, 'uk', 'https://x').split('\n\n')[0]).toContain('крок налаштування')
    expect(reminderText(stop, 'ru', 'https://x').split('\n\n')[0]).toContain('шаг настройки')
  })

  it('has a line of what is left for every stop', () => {
    const every = [
      marks(S.Opened),
      marks(S.Opened, S.SentenceWritten),
      marks(S.Opened, S.TestStarted),
      marks(S.PostSeen),
      marks(S.PostSeen, S.RealWorkChosen),
      marks(S.PostSeen, S.RealWorkChosen, S.GuideDigest),
      marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest),
      marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot),
      marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot, S.GuideChannel),
      marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot, S.GuideChannel, S.GuidePost)
    ]
    for (const language of ['en', 'uk', 'ru'] as const) {
      for (const one of every) {
        const stop = stopOf(one)
        if (stop === null) throw new Error('no stop')
        expect(reminderText(stop, language, 'https://x').split('\n\n')[0]?.length).toBeGreaterThan(10)
      }
    }
  })

  it('has a Russian line for every stop, unlike the English and the Ukrainian one, with no Ukrainian letters (I-91)', () => {
    for (const one of [
      marks(S.Opened),
      marks(S.Opened, S.SentenceWritten),
      marks(S.PostSeen),
      marks(S.PostSeen, S.RealWorkChosen)
    ]) {
      const stop = stopOf(one)
      if (stop === null) throw new Error('no stop')
      const line = (language: 'en' | 'uk' | 'ru'): string | undefined =>
        reminderText(stop, language, 'https://x').split('\n\n')[0]
      expect(line('ru')).not.toMatch(/[іїєґІЇЄҐ]/)
      expect(line('ru')).not.toBe(line('en'))
      expect(line('ru')).not.toBe(line('uk'))
    }
    const stop = stopOf(marks(S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest))
    if (stop === null) throw new Error('no stop')
    expect(reminderText(stop, 'ru', 'https://x')).not.toMatch(/[іїєґІЇЄҐ]/)
  })
})
