import type {
  Account,
  AdmissionPreview,
  AdmissionResult,
  OwnAccess,
  Permission,
  SignUpSettings,
  WaitingList,
  WaitlistGroup
} from '@quaerentor/contracts'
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

const group = (id: string, size: number, firstPost: number, realWork: number, day: string): WaitlistGroup => ({
  id,
  admittedAt: `${day}T10:00:00.000Z`,
  requested: size,
  size,
  firstPost,
  realWork
})

function readsAre(read: SignUpSettings, waiting: WaitingList, groups: WaitlistGroup[] = []): void {
  mockGet.mockImplementation((path) => {
    const data = path === '/admin/signup' ? read : path === '/admin/signup/groups' ? { groups } : waiting
    return Promise.resolve({ data, response: { status: 200 } })
  })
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

  describe('letting in the next people by a number (task 13.16)', () => {
    const preview = (rest: Partial<AdmissionPreview> = {}): AdmissionPreview => ({
      requested: 2,
      letIn: 2,
      everyone: false,
      passedOver: 0,
      people: [person(ID, 'ann@example.com'), person(OTHER, 'bob@example.com')],
      ...rest
    })
    const result = (rest: Partial<AdmissionResult> = {}): AdmissionResult => ({
      admitted: 2,
      failed: [],
      taken: 0,
      waiting: list([], 0),
      groups: [group('g1', 2, 0, 0, '2026-12-22')],
      ...rest
    })
    const fill = (value: string): void => {
      fireEvent.change(screen.getByLabelText('How many people'), { target: { value } })
    }

    it('shows the groups let in so far with their day, size and what their people did, to any admin of the page', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.SignupManage]))
      readsAre(settings(), list([]), [group('g2', 10, 6, 3, '2026-12-23'), group('g1', 5, 5, 2, '2026-12-20')])
      renderIn('en', await SignUpPage({ params: page() }))

      expect(screen.queryByLabelText('How many people')).not.toBeInTheDocument()
      const table = screen.getByRole('table', { name: 'The groups let in' })
      expect(table).toHaveTextContent('Dec 23, 2026')
      expect(table).toHaveTextContent('6 of 10')
      expect(table).toHaveTextContent('3 of 10')
      expect(table).toHaveTextContent('Dec 20, 2026')
      expect(table).toHaveTextContent('2 of 5')
    })

    it('refuses what is not a whole number from 1 before it asks anything', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      const asked = stubApi({})
      renderIn('en', await SignUpPage({ params: page() }))
      expect(screen.getByText('No group has been let in by a number yet.')).toBeInTheDocument()

      for (const bad of ['', '0', '1.5', 'many', '-2']) {
        fill(bad)
        press('Let in')
        await screen.findByText('Use a whole number from 1 to 1000000.')
      }
      expect(asked).toEqual([])
    })

    it('says first how many and who, then lets them in with one press, and shows the new group', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      const asked = stubApi({
        'POST /api/admin/signup/waiting/preview': () => json(preview({ passedOver: 1 })),
        'POST /api/admin/signup/waiting/admission': () =>
          json(result({ waiting: list([person('z', 'zoe@example.com')], 1) }))
      })
      renderIn('en', await SignUpPage({ params: page() }))

      fill(' 2 ')
      press('Let in')
      await screen.findByText('Let in 2 people, the longest-waiting first?')
      expect(screen.getByText('bob@example.com', { selector: 'li' })).toBeInTheDocument()
      expect(
        screen.getByText('1 person is passed over and stay on the list: the email is not confirmed.')
      ).toBeInTheDocument()
      // Nothing is let in by the question
      expect(asked).toEqual([{ method: 'POST', path: '/api/admin/signup/waiting/preview', body: { count: 2 } }])

      press('Let in 2 people')
      await screen.findByText('2 people were let in, and they are told by email.')
      expect(asked[1]).toEqual({ method: 'POST', path: '/api/admin/signup/waiting/admission', body: { count: 2 } })
      expect(screen.getByRole('table', { name: 'The groups let in' })).toHaveTextContent('0 of 2')
      expect(screen.getByText('7 active accounts, 1 person waits.')).toBeInTheDocument()
      expect(screen.queryByText('Let in 2 people, the longest-waiting first?')).not.toBeInTheDocument()
    })

    it('says that a number above those who wait lets in all of them, and lets the admin cancel', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      const asked = stubApi({
        'POST /api/admin/signup/waiting/preview': () =>
          json(preview({ requested: 50, letIn: 1, everyone: true, people: [person(ID, 'ann@example.com')] }))
      })
      renderIn('en', await SignUpPage({ params: page() }))

      fill('50')
      press('Let in')
      await screen.findByText('You typed 50, and only 1 person can be let in: this lets in all of them.')
      press('Cancel')
      expect(screen.queryByText('Let in 1 person, the longest-waiting first?')).not.toBeInTheDocument()
      expect(asked).toHaveLength(1)
    })

    it('says when no one can be let in, and offers no press', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      stubApi({
        'POST /api/admin/signup/waiting/preview': () =>
          json(preview({ letIn: 0, everyone: true, passedOver: 2, people: [] }))
      })
      renderIn('en', await SignUpPage({ params: page() }))

      fill('3')
      press('Let in')
      await screen.findByText('No one can be let in now: no one waits whose email is confirmed.')
      expect(
        screen.getByText('2 people are passed over and stay on the list: the email is not confirmed.')
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Let in \d/ })).not.toBeInTheDocument()
    })

    it('names a person who could not be let in, and counts the ones another admin let in first', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      stubApi({
        'POST /api/admin/signup/waiting/preview': () => json(preview()),
        'POST /api/admin/signup/waiting/admission': () =>
          json(
            result({
              admitted: 0,
              taken: 1,
              failed: [{ id: OTHER, email: 'bob@example.com' }],
              groups: []
            })
          )
      })
      renderIn('en', await SignUpPage({ params: page() }))

      fill('2')
      press('Let in')
      await screen.findByText('Let in 2 people, the longest-waiting first?')
      press('Let in 2 people')
      await screen.findByText('1 person could not be let in and stays on the list:')
      expect(screen.getByText('bob@example.com', { selector: 'li' })).toBeInTheDocument()
      expect(screen.getByText('1 more was let in by another admin before.')).toBeInTheDocument()
    })

    it('shows a refusal of the question', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      stubApi({ 'POST /api/admin/signup/waiting/preview': () => json({ code: 'forbidden', message: 'No' }, 403) })
      renderIn('en', await SignUpPage({ params: page() }))

      fill('2')
      press('Let in')
      await screen.findByRole('alert')
    })

    it('speaks Ukrainian', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.WaitlistApprove]))
      stubApi({ 'POST /api/admin/signup/waiting/preview': () => json(preview({ passedOver: 1 })) })
      renderIn('uk', await SignUpPage({ params: Promise.resolve({ locale: 'uk' }) }))

      fireEvent.change(screen.getByLabelText('Скільки людей'), { target: { value: '2' } })
      press('Впустити')
      await screen.findByText('Впустити 2 людини, найдовше очікуючих першими?')
      expect(screen.getByRole('button', { name: 'Впустити 2 людини' })).toBeInTheDocument()
    })
  })
})
