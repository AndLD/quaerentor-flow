import type { Account, OwnAccess, Permission, SignUpSettings, WaitingList } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import SignUpPage from '../../src/app/[locale]/admin/signup/page'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/signup',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  // A zone that is not UTC, by the old name a browser may still give: every time and date is written in it (I-132)
  timeZone: 'Europe/Kiev'
} as Account
const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const person = (id: string, email: string | null, name: string | null = null): WaitingList['people'][number] => ({
  id,
  email,
  name,
  waitingSince: '2026-12-01T10:00:00.000Z'
})
const settings = (rest: Partial<SignUpSettings['switches']> = {}, waiting = 2): SignUpSettings => ({
  switches: { open: true, waitingList: false, cap: null, ...rest },
  activeAccounts: 5,
  waiting
})
const list = (people: WaitingList['people'], total = people.length): WaitingList => ({ people, total })
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })

function readsAre(read: SignUpSettings, waiting: WaitingList): void {
  mockGet.mockImplementation((path) =>
    Promise.resolve({ data: path === '/admin/signup' ? read : waiting, response: { status: 200 } })
  )
}

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  readsAre(settings(), list([person(ID, 'ann@example.com', 'Ann'), person(OTHER, null)]))
})

describe('the sign-up page', () => {
  it('writes the day a person began to wait in the admin’s zone: 23:30 UTC is the next day in Kyiv (I-132)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
    readsAre(settings(), list([{ ...person(ID, 'ann@example.com'), waitingSince: '2026-12-01T23:30:00.000Z' }]))
    renderIn('en', await SignUpPage({ params: page() }))

    expect(screen.getByText('Dec 2, 2026')).toBeInTheDocument()
  })

  it('does not exist without signup.manage or waitlist.approve', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(SignUpPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows an approver the switches as they are and a button to approve, and no switches form and no removal', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
    readsAre(settings({ waitingList: true, cap: 10 }), list([person(ID, 'ann@example.com', 'Ann')]))
    renderIn('en', await SignUpPage({ params: page() }))

    expect(screen.getByText('5 active accounts, 2 people wait.')).toBeInTheDocument()
    expect(screen.getByText('New people go to the waiting list.')).toBeInTheDocument()
    expect(screen.getByText('The cap is 10.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the switches' })).not.toBeInTheDocument()
    expect(screen.getByText('ann@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve ann@example.com' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'The waiting list' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Email',
      'Name',
      'Waiting since',
      'Actions'
    ])
    expect(screen.getByRole('rowheader', { name: 'ann@example.com' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()
  })

  it('tells a manager with no waiting list that it is off and shows no one waiting', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
    readsAre(settings({ open: false }, 0), list([]))
    renderIn('en', await SignUpPage({ params: page() }))

    expect(screen.getByText('Sign-up is closed.')).toBeInTheDocument()
    expect(screen.getByText('The waiting list is off.')).toBeInTheDocument()
    expect(screen.getByText('There is no cap.')).toBeInTheDocument()
    expect(screen.getByText('No one is waiting.')).toBeInTheDocument()
  })

  it('saves the three switches at once, with the cap only while it is on, and refuses a cap that is not a number', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.SignupManage]))
    const saved = settings({ open: true, waitingList: true, cap: 20 })
    const asked = stubApi({ 'PUT /api/admin/signup': () => json(saved) })
    renderIn('en', await SignUpPage({ params: page() }))
    expect(screen.queryByLabelText('The cap')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'New people go to the waiting list' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Limit the active accounts (the cap)' }))
    fireEvent.change(screen.getByLabelText('The cap'), { target: { value: 'many' } })
    press('Save the switches')
    await screen.findByText('Use a whole number from 0 to 1000000.')
    expect(asked).toEqual([])

    fireEvent.change(screen.getByLabelText('The cap'), { target: { value: '20' } })
    press('Save the switches')
    await screen.findByText('The switches are saved.')
    expect(asked).toEqual([
      { method: 'PUT', path: '/api/admin/signup', body: { open: true, waitingList: true, cap: 20 } }
    ])

    // With the cap turned off again, none is sent
    fireEvent.click(screen.getByRole('checkbox', { name: 'Limit the active accounts (the cap)' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sign-up is open' }))
    press('Save the switches')
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ open: false, waitingList: true, cap: null })
  })

  it('approves a person, who leaves the list, and counts the others again', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
    const asked = stubApi({ [`PUT /api/admin/signup/waiting/${ID}/approval`]: () => json(list([person(OTHER, null)])) })
    renderIn('en', await SignUpPage({ params: page() }))

    press('Approve ann@example.com')
    await waitFor(() => {
      expect(screen.queryByText('ann@example.com')).not.toBeInTheDocument()
    })
    expect(asked).toEqual([{ method: 'PUT', path: `/api/admin/signup/waiting/${ID}/approval`, body: undefined }])
    expect(screen.getByText('6 active accounts, 1 person waits.')).toBeInTheDocument()
    // A person with no email is named by their id
    expect(screen.getByText(OTHER)).toBeInTheDocument()
  })

  it('tells a failed approval, and asks before it removes a person, who then leaves the list', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.SignupManage, PERMISSION.WaitlistApprove]))
    let removing = false
    const asked = stubApi({
      [`PUT /api/admin/signup/waiting/${ID}/approval`]: () => json({ code: 'not_found', message: 'No' }, 404),
      'GET /api/admin/signup/waiting': () => json(list([person(ID, 'ann@example.com', 'Ann')], 1)),
      [`DELETE /api/admin/signup/waiting/${ID}`]: () => {
        removing = true
        return json(list([person(OTHER, null)], 1))
      }
    })
    renderIn('en', await SignUpPage({ params: page() }))

    press('Approve ann@example.com')
    await screen.findByRole('alert')
    // The list is read again, since another admin may have dealt with the person
    await waitFor(() => {
      expect(asked.at(-1)).toMatchObject({ method: 'GET', path: '/api/admin/signup/waiting' })
    })
    await screen.findByText('5 active accounts, 1 person waits.')

    press('Remove ann@example.com')
    press('Cancel')
    expect(removing).toBe(false)
    press('Remove ann@example.com')
    press('Remove ann@example.com')
    await waitFor(() => {
      expect(screen.queryByText('ann@example.com')).not.toBeInTheDocument()
    })
    expect(asked.at(-1)).toMatchObject({ method: 'DELETE' })
  })

  it('says how many of the people who wait the page shows', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.SignupManage]))
    readsAre(settings({}, 250), list([person(ID, 'ann@example.com')], 250))
    renderIn('en', await SignUpPage({ params: page() }))

    expect(screen.getByText('The first 1 of 250 people who wait.')).toBeInTheDocument()
  })
})
