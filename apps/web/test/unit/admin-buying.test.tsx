import {
  type Account,
  type AdminBuying,
  type AdminTrial,
  BUYING,
  type OwnAccess,
  PERMISSION
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import BuyingPage from '../../src/app/[locale]/admin/buying/page'
import { BuyingPanel } from '../../src/components/admin/buying-panel'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockRead = jest.fn<Promise<AdminBuying>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readBuying: (): Promise<AdminBuying> => mockRead(),
  readTrialSetting: (): Promise<AdminTrial> => Promise.resolve({ days: 7, changedAt: null, changedBy: null })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/buying',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ZONE = 'Europe/Kyiv'
const EARLY = { id: '00000000-0000-4000-8000-0000000000e1', title: 'Early' }
const REVIEWERS = { id: '00000000-0000-4000-8000-0000000000e2', title: 'Reviewers' }
const CLOSED: AdminBuying = {
  position: BUYING.Closed,
  tag: null,
  tags: [EARLY, REVIEWERS],
  changedAt: null,
  changedBy: null,
  liveStore: true
}
const ADMIN = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: ZONE } as Account

describe('the page of the switch of buying (task 17.3)', () => {
  it('is in the sidebar for buying.manage and for no other permission', () => {
    const page = adminPageAt('/buying')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.BuyingManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.PlansManage, PERMISSION.AuditView])).toBe(false)
  })

  it('shows the switch closed before anyone set it, and no tag to choose', () => {
    renderIn('en', <BuyingPanel initial={CLOSED} timeZone={ZONE} />)

    expect(screen.getByTestId('buying-now')).toHaveTextContent('Buying is closed now.')
    expect(screen.getByRole('radio', { name: /^Closed/ })).toBeChecked()
    expect(screen.getByTestId('buying-changed')).toHaveTextContent('Nobody has changed it yet')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('opens buying for a chosen tag, sends it, and says who set it and when', async () => {
    const asked = stubApi({
      'PUT /api/admin/billing/buying': () =>
        json({
          ...CLOSED,
          position: BUYING.Tagged,
          tag: REVIEWERS,
          changedAt: '2027-01-10T10:00:00.000Z',
          changedBy: { id: 'a', email: 'admin@example.com' }
        })
    })
    renderIn('en', <BuyingPanel initial={CLOSED} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: /^Open for a tag/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), { target: { value: REVIEWERS.id } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.getByTestId('buying-now')).toHaveTextContent('open now for the people with the tag Reviewers')
    })
    expect(asked[0]?.body).toEqual({ position: BUYING.Tagged, tagId: REVIEWERS.id })
    expect(screen.getByTestId('buying-changed')).toHaveTextContent('Changed by admin@example.com')
  })

  it('opens buying to everyone with no tag, and says that there is no tag to choose when there is none', async () => {
    const asked = stubApi({
      'PUT /api/admin/billing/buying': () => json({ ...CLOSED, position: BUYING.Everyone })
    })
    renderIn('en', <BuyingPanel initial={{ ...CLOSED, tags: [] }} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: /^Open for a tag/ }))
    expect(screen.getByText(/There is no tag yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: /^Open to everyone/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.getByTestId('buying-now')).toHaveTextContent('Buying is open to everyone now.')
    })
    expect(asked[0]?.body).toEqual({ position: BUYING.Everyone, tagId: null })
  })

  it('says that buying stays closed while no live store of the gateway is set, and says nothing of it while one is (17.15)', () => {
    const { unmount } = renderIn('en', <BuyingPanel initial={{ ...CLOSED, liveStore: false }} timeZone={ZONE} />)
    expect(screen.getByTestId('no-live-store')).toHaveTextContent('buying stays closed whatever the switch says')
    unmount()

    renderIn('en', <BuyingPanel initial={CLOSED} timeZone={ZONE} />)
    expect(screen.queryByTestId('no-live-store')).not.toBeInTheDocument()
  })

  it('says that nobody can buy when the tag it was open for was deleted', () => {
    renderIn('en', <BuyingPanel initial={{ ...CLOSED, position: BUYING.Tagged, tag: null }} timeZone={ZONE} />)

    expect(screen.getByTestId('buying-now')).toHaveTextContent('the tag was deleted: nobody can buy')
  })

  it('opens for an admin with the permission, with the switch the server read', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.BuyingManage], secondFactor: true })
    mockRead.mockResolvedValue({ ...CLOSED, position: BUYING.Everyone })

    renderIn('en', await BuyingPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Buying' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Open to everyone/ })).toBeChecked()
  })

  it('does not exist for an admin without the permission', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.PlansManage], secondFactor: true })

    await expect(BuyingPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')
  })
})

describe('the words of the switch of buying and of the checkout, in every language (task 17.3)', () => {
  it.each([...LOCALES])('has every position, the regions of Ukraine and the refusals in %s', (locale) => {
    const words = messages[locale]
    for (const position of Object.values(BUYING)) {
      expect(words.AdminBuying.positions[position].name.trim()).not.toBe('')
      expect(words.AdminBuying.now[position].trim()).not.toBe('')
    }
    for (const region of ['AN', 'UA-43', 'UA-14', 'UA-09', 'UA-65', 'UA-23'] as const) {
      expect(words.Checkout.regions[region].trim()).not.toBe('')
    }
    for (const refusal of ['buyingClosed', 'subscriptionExists', 'subscriptionBusy', 'gatewayRefused'] as const) {
      expect(words.Errors[refusal].trim()).not.toBe('')
    }
    expect(words.Admin.buyingPage.title.trim()).not.toBe('')
  })
})
