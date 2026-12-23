import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { JSX } from 'react'
import { ScheduleForm } from '../../src/components/bots/schedule/schedule-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const form = (): JSX.Element => (
  <ScheduleForm bot={richBot} timeZones={['Europe/Kyiv', 'UTC']} runLimit={2} dayLimit={14} />
)

describe('the form of the schedule and the retention', () => {
  it('saves the times, the time zone and the period, and shows them in their order', async () => {
    const configuration = { ...richBot.configuration, schedule: { times: ['08:00', '20:00'] } }
    const asked = stubApi({ [SAVE]: () => json({ ...richBot, version: 4, configuration }) })
    renderIn('en', form())

    press('Remove time 1')
    type('Time 1', '20:00')
    press('Add a time')
    type('Time 2', '08:00')
    type('Time zone', 'UTC')
    type('Days a post stays', '7')
    press('Save')

    expect(await screen.findByRole('status')).toHaveTextContent('Saved. The next run uses it.')
    expect(asked[0]).toMatchObject({
      body: {
        version: 3,
        configuration: {
          timeZone: 'UTC',
          schedule: { times: ['08:00', '20:00'] },
          retention: { enabled: true, days: 7 }
        }
      }
    })
    expect(screen.getByLabelText('Time 1')).toHaveValue('08:00')
  })

  it('saves how far back a run looks, and refuses more than the longest window on its field', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('en', form())

    type('Look back at most, hours', '200')
    press('Save')
    expect(screen.getByLabelText('Look back at most, hours')).toHaveAccessibleDescription(
      'Enter a whole number of hours from 1 to 168.'
    )
    expect(asked).toEqual([])

    type('Look back at most, hours', '48')
    press('Save')
    await waitFor(() => {
      expect(asked[0]).toMatchObject({ body: { configuration: { lookBackHours: 48 } } })
    })
  })

  it('switches the review before publishing on and off, off for a bot that has not asked, and says what each does', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('en', form())
    const box = screen.getByLabelText('Wait for my review before publishing')

    expect(box).not.toBeChecked()
    expect(screen.getByText('The bot publishes each post as soon as it is written.')).toBeVisible()
    fireEvent.click(box)
    expect(screen.getByText(/A post waits for you from when it was written/)).toBeVisible()
    expect(screen.getByLabelText('How long a post waits, hours')).toHaveValue('24')
    press('Save')

    await waitFor(() => {
      expect(asked[0]).toMatchObject({ body: { configuration: { reviewBeforePublishing: true } } })
    })
  })

  it('sets how long a post waits, no expiry, what happens at the end and whether the items are freed, and sends them with the bot (task 24.4)', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('en', form())
    expect(screen.queryByLabelText('How long a post waits, hours')).toBeNull()
    fireEvent.click(screen.getByLabelText('Wait for my review before publishing'))

    type('How long a post waits, hours', '6')
    fireEvent.change(screen.getByLabelText('At the end of the wait'), { target: { value: 'publish' } })
    // Publishing at the end cannot free the items of a post that is dropped
    expect(
      screen.getByLabelText('Free the items of a dropped post, so that a later run may take them again')
    ).toBeDisabled()
    press('Save')

    await waitFor(() => {
      expect(asked[0]).toMatchObject({
        body: {
          configuration: {
            reviewBeforePublishing: true,
            reviewRules: { waitHours: 6, noExpiry: false, atEnd: 'publish', freeItems: false }
          }
        }
      })
    })
  })

  it('offers no end and no freeing with no expiry, and sends the items freed for a dropped post', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('en', form())
    fireEvent.click(screen.getByLabelText('Wait for my review before publishing'))
    const free = screen.getByLabelText('Free the items of a dropped post, so that a later run may take them again')

    fireEvent.click(free)
    expect(free).toBeChecked()
    fireEvent.click(screen.getByLabelText('No expiry: a post waits until I publish or discard it'))
    expect(free).toBeDisabled()
    expect(free).not.toBeChecked()
    expect(screen.getByLabelText('At the end of the wait')).toBeDisabled()
    expect(screen.getByLabelText('How long a post waits, hours')).toHaveAccessibleDescription(
      'With no expiry this is the time after which you are reminded once that the post still waits.'
    )
    fireEvent.click(screen.getByLabelText('No expiry: a post waits until I publish or discard it'))
    fireEvent.click(free)
    press('Save')

    await waitFor(() => {
      expect(asked[0]).toMatchObject({
        body: { configuration: { reviewRules: { waitHours: 24, noExpiry: false, atEnd: 'drop', freeItems: true } } }
      })
    })
  })

  it('refuses a time of the wait out of range before it sends, and says so in Ukrainian', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('uk', form())
    fireEvent.click(screen.getByLabelText('Чекати на мою перевірку перед публікацією'))

    type('Скільки допис чекає, годин', '200')
    press('Зберегти')

    expect(screen.getByLabelText('Скільки допис чекає, годин')).toHaveAccessibleDescription(
      'Введіть ціле число годин від 1 до 168.'
    )
    expect(asked).toEqual([])
  })

  it('switches the deletion off, with no period shown', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot) })
    renderIn('en', form())

    fireEvent.click(screen.getByLabelText('Delete old posts'))
    expect(screen.queryByLabelText('Days a post stays')).not.toBeInTheDocument()
    press('Save')

    await waitFor(() => {
      expect(asked[0]).toMatchObject({ body: { configuration: { retention: { enabled: false, days: 14 } } } })
    })
  })

  it.each([
    ['en', 'Time 1', 'Save', 'The runs must be at least 2 hours apart, over midnight too.'],
    ['uk', 'Час 1', 'Зберегти', 'Між запусками має бути не менше 2 годин, також і через північ.']
  ] as const)('refuses times too close, and sends nothing, in %s', (locale, label, save, text) => {
    const asked = stubApi({})
    renderIn(locale, form())

    type(label, '15:30')
    press(save)

    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(text)
    expect(asked).toEqual([])
  })

  it('refuses no time, an empty one and no period, and warns of more runs than the plan allows', () => {
    const asked = stubApi({})
    renderIn('en', form())

    press('Add a time')
    expect(screen.getByText(/^Your plan allows 2 runs of all your bots in 24 hours/)).toBeInTheDocument()
    type('Days a post stays', '')
    press('Save')
    expect(screen.getByLabelText('Time 3')).toHaveAccessibleDescription('Enter a time.')
    expect(screen.getByLabelText('Days a post stays')).toHaveAccessibleDescription(
      'Enter a whole number of days from 1 to 365.'
    )

    for (const number of [3, 2, 1]) press(`Remove time ${String(number)}`)
    press('Save')
    expect(screen.getByText('Add at least one time.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it("names the plan's longest period when the API refuses a longer one, and any other refusal by its code", async () => {
    let answer = refusal('retention_limit', 403)
    stubApi({ [SAVE]: () => answer })
    renderIn('en', form())
    type('Days a post stays', '30')
    press('Save')
    await waitFor(() => {
      expect(screen.getByLabelText('Days a post stays')).toHaveAccessibleDescription(
        'Your plan allows at most 14 days.'
      )
    })

    answer = refusal('version_conflict', 409)
    type('Days a post stays', '10')
    press('Save')
    expect(await screen.findByText(/^This bot was changed meanwhile/)).toBeInTheDocument()
  })
})
