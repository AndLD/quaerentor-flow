import type { AdminUserDetail, LimitPreset } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LimitPresetsCard } from '../../src/components/admin/limit-presets-card'
import { json, refusal, stubApi } from './api-stub'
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
  it('say there is none, and keep a preset a name and the limits it names, a name taken refused', async () => {
    let taken = true
    const asked = stubApi({
      [LIST]: () => json({ presets: [] }),
      'POST /api/admin/limit-presets': () => (taken ? refusal('limit_preset_name_taken', 409) : json(pilot))
    })
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    expect(await screen.findByText('No preset yet.')).toBeInTheDocument()

    press('New preset')
    fireEvent.click(screen.getByRole('button', { name: 'Make the preset' }))
    expect(await screen.findByText('Enter a name of up to 60 characters.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name of the preset'), { target: { value: 'Pilot' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the preset' }))
    expect(await screen.findByText('Name at least one limit.')).toBeInTheDocument()

    fireEvent.change(within(screen.getByRole('form')).getByLabelText('Number of bots'), { target: { value: '5' } })
    fireEvent.click(within(screen.getByRole('form')).getByRole('checkbox', { name: 'Runs in 24 hours: unlimited' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make the preset' }))
    expect(await screen.findByText('Another preset has this name. Choose another one.')).toBeInTheDocument()
    taken = false
    fireEvent.click(screen.getByRole('button', { name: 'Make the preset' }))
    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'POST').at(-1)).toMatchObject({
        body: { name: 'Pilot', limits: { ...NONE, bots: 5, runsPer24Hours: 'unlimited' } }
      })
    })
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

  it('edits a preset in the form, and deletes one after a second press, the list read again', async () => {
    let listed = [pilot]
    const asked = stubApi({
      [LIST]: () => json({ presets: listed }),
      [`PUT /api/admin/limit-presets/${PILOT}`]: () => json({ ...pilot, name: 'Pilot 2' }),
      [`DELETE /api/admin/limit-presets/${PILOT}`]: () => {
        listed = []
        return json({ deleted: true })
      }
    })
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    await screen.findByText('Number of bots: 5')

    press('Edit Pilot')
    expect(screen.getByLabelText('Name of the preset')).toHaveValue('Pilot')
    fireEvent.change(screen.getByLabelText('Name of the preset'), { target: { value: 'Pilot 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the preset' }))
    await waitFor(() => {
      expect(asked.find(({ method }) => method === 'PUT')).toMatchObject({ body: { name: 'Pilot 2' } })
    })
    await waitFor(() => {
      expect(screen.queryByRole('form')).not.toBeInTheDocument()
    })

    press('Delete Pilot')
    expect(asked.some(({ method }) => method === 'DELETE')).toBe(false)
    press('Confirm deleting Pilot')
    expect(await screen.findByText('No preset yet.')).toBeInTheDocument()
  })

  it('cancels a confirmation, and keeps the list it has where the API does not answer', async () => {
    stubApi({})
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    expect(await screen.findByText('No preset yet.')).toBeInTheDocument()
    press('New preset')
    press('Cancel')
    expect(screen.queryByRole('form')).not.toBeInTheDocument()

    stubApi({ [LIST]: () => json({ presets: [pilot] }) })
    renderIn('en', <LimitPresetsCard detail={detail} onApplied={jest.fn()} />)
    await screen.findAllByText('Number of bots: 5')
    press('Delete Pilot')
    press('Cancel')
    expect(screen.getByRole('button', { name: 'Delete Pilot' })).toBeInTheDocument()
  })
})
