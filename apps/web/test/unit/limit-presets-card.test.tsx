import type { AdminUserDetail, LimitPreset } from '@quaerentor/contracts'
import { fireEvent, screen } from '@testing-library/react'
import { LimitPresetsCard } from '../../src/components/admin/limit-presets-card'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const USER = '00000000-0000-4000-8000-0000000000a1'
const PILOT = '00000000-0000-4000-8000-0000000000b1'
const NONE = {
  bots: null,
  topicsPerBot: null,
  runsPer24Hours: null,
  fixedItemsPerBot: null,
  retentionDays: null,
  dataRequestTestsPerDay: null,
  sentenceLength: null,
  guestsPerBot: null
}
const pilot: LimitPreset = {
  id: PILOT,
  name: 'Pilot',
  limits: { ...NONE, bots: 5, runsPer24Hours: 'unlimited' },
  updatedAt: '2026-12-22T10:00:00.000Z'
}
const detail = {
  user: { id: USER, email: 'bob@example.com' },
  limits: {
    override: NONE,
    usage: {
      plan: 'free',
      botsUsed: 1,
      runsUsed: 0,
      runsLeft: 2,
      limits: {
        bots: 1,
        topicsPerBot: 2,
        runsPer24Hours: 2,
        fixedItemsPerBot: 0,
        retentionDays: 14,
        dataRequestTestsPerDay: 20,
        sentenceLength: 500,
        guestsPerBot: 1
      }
    }
  }
} as unknown as AdminUserDetail
const LIST = 'GET /api/admin/limit-presets'
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('the presets of limits on a user’s page', () => {
  it('say there is none, and lead to the page Defaults where presets are made, changed and deleted', async () => {
    stubApi({ [LIST]: () => json({ presets: [] }) })
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    expect(await screen.findByText('No preset yet.')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Presets' })).toHaveAttribute('href', '/en/admin/defaults#presets')
    expect(screen.queryByRole('button', { name: 'New preset' })).not.toBeInTheDocument()
  })

  it('tells what applying will change, applies after a confirmation, and says the user is told', async () => {
    const applied = {
      ...detail.limits,
      usage: { ...detail.limits.usage, limits: { ...detail.limits.usage.limits, bots: 5 } }
    }
    const asked = stubApi({
      [LIST]: () => json({ presets: [pilot] }),
      [`POST /api/admin/users/${USER}/limits/apply-preset`]: () => json(applied)
    })
    const onApplied = jest.fn()
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={onApplied} />)
    expect(await screen.findByText('Number of bots: 5')).toBeInTheDocument()
    expect(screen.getByText('Runs in 24 hours: Unlimited')).toBeInTheDocument()

    press('Apply Pilot to this user')
    expect(screen.getByText('Applying Pilot changes:')).toBeInTheDocument()
    expect(screen.getByText('Number of bots: 1 now, 5 with the preset')).toBeInTheDocument()
    expect(screen.getByText('Runs in 24 hours: 2 now, Unlimited with the preset')).toBeInTheDocument()
    expect(screen.getByText("A number below the plan's changes nothing.")).toBeInTheDocument()
    expect(asked.filter(({ method }) => method === 'POST')).toEqual([])

    press('Confirm applying Pilot')
    expect(await screen.findByText('Pilot is applied. The user is told.')).toBeInTheDocument()
    expect(onApplied).toHaveBeenCalledWith(applied)
    expect(asked.at(-1)).toMatchObject({ method: 'POST', body: { presetId: PILOT } })
  })

  it('offers no edit and no deletion of a preset, and cancels a confirmation', async () => {
    stubApi({ [LIST]: () => json({ presets: [pilot] }) })
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    await screen.findAllByText('Number of bots: 5')

    expect(screen.queryByRole('button', { name: 'Edit Pilot' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Pilot' })).not.toBeInTheDocument()
    press('Apply Pilot to this user')
    press('Cancel')
    expect(screen.getByRole('button', { name: 'Apply Pilot to this user' })).toBeInTheDocument()
  })

  it('keeps no list where the API does not answer, and still leads to the page Defaults', async () => {
    stubApi({})
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    expect(await screen.findByText('No preset yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Presets' })).toBeInTheDocument()
  })
})
