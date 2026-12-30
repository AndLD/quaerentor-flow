import { fireEvent, screen, waitFor } from '@testing-library/react'
import { OutletsTakeCard } from '../../src/components/admin/outlets-take-card'
import { AddByItselfCard } from '../../src/components/bots/sources/add-by-itself-card'
import { json, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const LABEL = 'Add new sources by itself'

describe("a bot's checkbox of new sources on the page of its sources (28.8)", () => {
  it('is on for a bot that has it on, and saves its change on its own as a new version of the settings, with every other setting as it was', async () => {
    const asked = stubApi({ [`PUT /api/bots/${BOT_ID}`]: () => json({ ...richBot, version: 4 }) })
    renderIn('en', <AddByItselfCard bot={richBot} serviceAllows />)

    expect(screen.getByLabelText(LABEL)).toBeChecked()
    expect(screen.getByLabelText(LABEL)).toBeEnabled()
    fireEvent.click(screen.getByLabelText(LABEL))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        version: 3,
        configuration: {
          sources: {
            blocked: richBot.configuration.sources.blocked,
            leaveOutRussia: richBot.configuration.sources.leaveOutRussia,
            outlets: { ...richBot.configuration.sources.outlets, addByItself: false }
          }
        }
      }
    })
  })

  it("says that the service's switch is off, keeps the box as the bot's own choice and cannot be changed or saved", () => {
    const asked = stubApi({})
    renderIn('en', <AddByItselfCard bot={richBot} serviceAllows={false} />)

    expect(screen.getByLabelText(LABEL)).toBeChecked()
    expect(screen.getByLabelText(LABEL)).toBeDisabled()
    expect(screen.getByTestId('service-off')).toHaveTextContent('The service has stopped all bots')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(asked).toEqual([])
  })
})

describe("the service's switch of the bots' taking of new sources in the admin area (28.8)", () => {
  it('tells which it is, and saves the other one for an admin who may', async () => {
    const asked = stubApi({ 'PUT /api/admin/outlet-settings': () => json({ botsTakeSources: false }) })
    renderIn('en', <OutletsTakeCard settings={{ botsTakeSources: true }} canManage />)

    expect(screen.getByTestId('take-state')).toHaveTextContent('On: bots add new sources by themselves')
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Let the bots take new sources by themselves'))
    fireEvent.click(save)

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { botsTakeSources: false } })
    await waitFor(() => {
      expect(screen.getByTestId('take-state')).toHaveTextContent('Off: no bot adds a new source')
    })
    expect(screen.getByRole('status')).toHaveTextContent('Saved.')
  })

  it('only tells which it is to an admin who may not change it', () => {
    stubApi({})
    renderIn('en', <OutletsTakeCard settings={{ botsTakeSources: false }} canManage={false} />)

    expect(screen.getByTestId('take-state')).toHaveTextContent('Off: no bot adds a new source')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })
})
