import type { AdminUserDetail, PendingDeletion } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { PendingDeletionsPanel } from '../../src/components/admin/pending-deletions-panel'
import { UserSecurityCard } from '../../src/components/admin/user-security-card'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const USER = '00000000-0000-4000-8000-0000000000a1'
const OTHER = '00000000-0000-4000-8000-0000000000a2'
const user = { id: USER, email: 'bob@example.com' } as AdminUserDetail['user']
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('the security of a user on their page in the admin area', () => {
  it('asks to be confirmed before it signs the user out everywhere, and says it was done', async () => {
    const asked = stubApi({ [`POST /api/admin/users/${USER}/sign-out`]: () => json({ signedOut: true }) })
    renderIn('en', <UserSecurityCard user={user} />)

    press('Sign out everywhere')
    expect(screen.getByText('Sign bob@example.com out of every session?')).toBeInTheDocument()
    expect(asked).toHaveLength(0)
    press('Sign out now')

    expect(await screen.findByText('The user is signed out everywhere.')).toBeInTheDocument()
    expect(asked).toEqual([expect.objectContaining({ method: 'POST', path: `/api/admin/users/${USER}/sign-out` })])
  })

  it('keeps the question open when the identity provider gives no answer, and resets the multi-factor sign-in when it does', async () => {
    let down = true
    const asked = stubApi({
      [`POST /api/admin/users/${USER}/reset-authenticator`]: () =>
        down ? refusal('identity_unavailable', 503) : json({ reset: true })
    })
    renderIn('en', <UserSecurityCard user={user} />)

    press('Reset multi-factor sign-in')
    press('Reset now')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/is turned off/)).not.toBeInTheDocument()
    down = false
    press('Reset now')

    expect(await screen.findByText(/The multi-factor sign-in is turned off/)).toBeInTheDocument()
    expect(asked).toHaveLength(2)
  })

  it('offers no reset for a user who holds a role, and says why', () => {
    renderIn('en', <UserSecurityCard user={{ ...user, admin: true }} />)

    expect(screen.queryByRole('button', { name: 'Reset multi-factor sign-in' })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('holds a role of the admin area')
    expect(screen.getByRole('button', { name: 'Sign out everywhere' })).toBeInTheDocument()
  })

  it('names a user who has no email by their id', () => {
    renderIn('en', <UserSecurityCard user={{ ...user, email: null }} />)

    press('Sign out everywhere')

    expect(screen.getByText(`Sign ${USER} out of every session?`)).toBeInTheDocument()
  })

  it('lets the admin change their mind', () => {
    const asked = stubApi({})
    renderIn('uk', <UserSecurityCard user={user} />)

    press('Розлогінити скрізь')
    press('Скасувати')

    expect(screen.getByRole('button', { name: 'Розлогінити скрізь' })).toBeInTheDocument()
    expect(asked).toHaveLength(0)
  })
})

const deletion = (id: string, rest: Partial<PendingDeletion> = {}): PendingDeletion => ({
  userId: id,
  email: `${id.slice(-2)}@example.com`,
  name: null,
  requestedAt: '2026-12-01T10:00:00.000Z',
  eraseAt: '2026-12-31T10:00:00.000Z',
  admin: false,
  ...rest
})

describe('the pending deletions in the admin area', () => {
  it('says that none waits', () => {
    renderIn('en', <PendingDeletionsPanel first={[]} timeZone="UTC" />)

    expect(screen.getByText('No deletion waits.')).toBeInTheDocument()
  })

  it('erases an account now after a confirmation, and takes it off the list', async () => {
    const asked = stubApi({ [`POST /api/admin/deletions/${USER}/erase`]: () => json({ erased: true }) })
    renderIn('en', <PendingDeletionsPanel first={[deletion(USER), deletion(OTHER)]} timeZone="UTC" />)
    const [first] = screen.getAllByRole('listitem')

    expect(within(first as HTMLElement).getByText(/Erased /)).toBeInTheDocument()
    fireEvent.click(within(first as HTMLElement).getByRole('button', { name: 'Erase now' }))
    expect(screen.getByText(/Erase the account of a1@example.com now/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Erase for good' }))

    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(1)
    })
    expect(screen.getByText('a2@example.com')).toBeInTheDocument()
    expect(asked).toEqual([expect.objectContaining({ method: 'POST', path: `/api/admin/deletions/${USER}/erase` })])
  })

  it('cancels a deletion, and for an account that holds a role offers no erasure', async () => {
    const asked = stubApi({ [`DELETE /api/admin/deletions/${USER}`]: () => json({ cancelled: true }) })
    renderIn('en', <PendingDeletionsPanel first={[deletion(USER, { admin: true })]} timeZone="UTC" />)

    expect(screen.queryByRole('button', { name: 'Erase now' })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('holds a role of the admin area')
    press('Cancel the deletion')
    press('Cancel it now')

    expect(await screen.findByText('No deletion waits.')).toBeInTheDocument()
    expect(asked).toEqual([expect.objectContaining({ method: 'DELETE', path: `/api/admin/deletions/${USER}` })])
  })

  it('names an account that has neither an email nor a name by its id', () => {
    renderIn('en', <PendingDeletionsPanel first={[deletion(USER, { email: null })]} timeZone="UTC" />)

    expect(screen.getByText(USER)).toBeInTheDocument()
  })

  it('shows a refusal and keeps the account on the list', async () => {
    stubApi({ [`POST /api/admin/deletions/${USER}/erase`]: () => refusal('user_is_admin', 409) })
    renderIn('uk', <PendingDeletionsPanel first={[deletion(USER)]} timeZone="UTC" />)

    press('Стерти зараз')
    press('Стерти остаточно')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })
})
