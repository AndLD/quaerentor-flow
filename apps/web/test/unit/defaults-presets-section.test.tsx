import type { LimitPreset } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { PresetsSection } from '../../src/components/admin/defaults/presets-section'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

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
const LIST = 'GET /api/admin/limit-presets'
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/admin/defaults', useRouter: () => mockRouter }))

describe('the presets of limits on the page Defaults (I-241)', () => {
  it('say there is none, and keep a preset a name and the limits it names, a name taken refused', async () => {
    let taken = true
    const asked = stubApi({
      [LIST]: () => json({ presets: [] }),
      'POST /api/admin/limit-presets': () => (taken ? refusal('limit_preset_name_taken', 409) : json(pilot))
    })
    renderIn('en', <PresetsSection first={[]} />)
    expect(screen.getByText('No preset yet.')).toBeInTheDocument()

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

  it('shows the list the server read with no request, has an anchor, and puts no preset on a user', () => {
    const asked = stubApi({})
    renderIn('en', <PresetsSection first={[pilot]} />)

    expect(screen.getByText('Number of bots: 5')).toBeInTheDocument()
    expect(document.getElementById('presets')).toContainElement(
      screen.getByRole('heading', { name: 'Presets of limits' })
    )
    expect(screen.queryByRole('button', { name: /^Apply/ })).not.toBeInTheDocument()
    expect(asked).toHaveLength(0)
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
    renderIn('en', <PresetsSection first={[pilot]} />)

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
    // The page the server read is asked for again, so a return to it shows the list as it is now
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('cancels a form and a confirmation', () => {
    stubApi({})
    renderIn('en', <PresetsSection first={[pilot]} />)
    press('New preset')
    press('Cancel')
    expect(screen.queryByRole('form')).not.toBeInTheDocument()

    press('Delete Pilot')
    press('Cancel')
    expect(screen.getByRole('button', { name: 'Delete Pilot' })).toBeInTheDocument()
  })
})
