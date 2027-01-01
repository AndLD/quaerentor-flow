import type { Account, PlanChoice } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import PlanChoicePage from '../../src/app/[locale]/app/settings/plan-choice/page'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockGet = jest.fn<Promise<{ data?: PlanChoice; response: Response }>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/settings/plan-choice',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ann = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: 'Ann',
  avatarUrl: null,
  language: 'en',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
} as Account

const CLOSED: PlanChoice = {
  open: false,
  chosen: false,
  shrunkAt: null,
  limits: { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 },
  bots: []
}

describe('the page of what stays active (task 17.9)', () => {
  it('asks the API for the choice of the signed-in person, and says when nothing is paused by the plan', async () => {
    mockSession.mockResolvedValue(ann)
    mockGet.mockResolvedValue({ data: CLOSED, response: new Response() })

    renderIn('en', await PlanChoicePage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(mockGet).toHaveBeenCalledWith('/billing/plan-choice')
    expect(screen.getByRole('heading', { level: 1, name: 'What stays active' })).toBeInTheDocument()
    expect(screen.getByTestId('plan-choice-none')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to settings' })).toBeInTheDocument()
  })

  it('sends a visitor who is not signed in to sign in', async () => {
    mockSession.mockResolvedValue(null)

    await expect(PlanChoicePage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow(/REDIRECT/)
  })
})
