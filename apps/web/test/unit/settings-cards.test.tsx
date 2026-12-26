import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { DataCard } from '../../src/components/settings/data-card'
import { DeletionCard } from '../../src/components/account/deletion-card'
import { EmailCard } from '../../src/components/security/email-card'
import { PasswordCard } from '../../src/components/security/password-card'
import { PreferencesCard } from '../../src/components/settings/preferences-card'
import { ProfileCard } from '../../src/components/settings/profile-card'
import { initialsOf } from '../../src/components/settings/avatar'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockAvatarImage = jest.fn<Promise<string>, [Blob]>()

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/settings', useRouter: () => mockRouter }))
jest.mock('../../src/lib/avatar/avatar-image', () => ({
  avatarImageOf: (file: Blob) => mockAvatarImage(file)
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
}

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('the profile card', () => {
  it.each([
    ['en', 'Profile', 'Your email: ann@example.com', 'Change the email or the password'],
    ['uk', 'Профіль', 'Ваша пошта: ann@example.com', 'Змінити пошту чи пароль']
  ] as const)('shows the email in %s, and leads to where it is changed', (locale, title, email, link) => {
    renderIn(locale, <ProfileCard name="Ann" email={ann.email} avatarUrl={null} />)
    const region = screen.getByRole('region', { name: title })

    expect(region).toHaveTextContent(email)
    expect(within(region).getByRole('link', { name: link })).toHaveAttribute('href', `/${locale}/app/settings/security`)
  })

  it('saves the name, says so, and has the page read the account again', async () => {
    const asked = stubApi({ 'PATCH /api/account': () => json({ ...ann, name: 'Ann Lee' }) })
    renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl={null} />)
    const region = screen.getByRole('region', { name: 'Profile' })
    expect(within(region).getByLabelText('Name')).toHaveAttribute('autocomplete', 'name')

    fill('Name', '  Ann Lee ')
    fireEvent.click(within(region).getByRole('button', { name: 'Save' }))

    expect(await within(region).findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([{ method: 'PATCH', path: '/api/account', body: { name: 'Ann Lee' } }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('names a name that is too long, and says what the API refused', async () => {
    stubApi({ 'PATCH /api/account': () => refusal('too_many_attempts', 429) })
    renderIn('uk', <ProfileCard name={null} email={null} avatarUrl={null} />)

    fill('Ім’я', 'x'.repeat(81))
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    expect(screen.getByLabelText('Ім’я')).toHaveAccessibleDescription('Не більше 80 символів')

    fill('Ім’я', 'Ганна')
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Забагато спроб.')
  })

  it('shows the first letter of the name, or of the email, where there is no photo', () => {
    const { unmount } = renderIn('en', <ProfileCard name="ann" email={ann.email} avatarUrl={null} />)
    expect(screen.getByText('A')).toHaveAttribute('aria-hidden', 'true')
    unmount()
    renderIn('en', <ProfileCard name={null} email="bob@example.com" avatarUrl={null} />)
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(initialsOf(null, '')).toBe('?')
    expect(initialsOf('  émile', null)).toBe('É')
    expect(initialsOf('Ann van Lee', 'a@example.com')).toBe('AL')
    expect(initialsOf(null, 'ann@example.com')).toBe('A')
  })

  it('shows the photo with an alternative text, and takes a chosen picture as the one the browser made', async () => {
    mockAvatarImage.mockResolvedValue('JPEGBASE64')
    const asked = stubApi({
      'PUT /api/account/avatar': () => json({ ...ann, avatarUrl: '/api/files/avatars/new.jpg' })
    })
    renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl="/api/files/avatars/old.jpg" />)
    expect(screen.getByRole('img', { name: 'Your photo' })).toHaveAttribute('src', '/api/files/avatars/old.jpg')
    const input = screen.getByLabelText<HTMLInputElement>('Change photo')
    expect(input).toHaveAttribute('accept', 'image/*')

    fireEvent.change(input, { target: { files: [new File(['photo'], 'photo.png', { type: 'image/png' })] } })

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([{ method: 'PUT', path: '/api/account/avatar', body: { image: 'JPEGBASE64' } }])
    expect(mockAvatarImage).toHaveBeenCalledWith(expect.objectContaining({ name: 'photo.png' }))
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('tells a file that is not a picture, and sends nothing; a choice of no file does nothing', async () => {
    mockAvatarImage.mockRejectedValue(new Error('not an image'))
    const asked = stubApi({})
    renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl={null} />)
    const input = screen.getByLabelText('Change photo')

    fireEvent.change(input, { target: { files: [] } })
    fireEvent.change(input, { target: { files: [new File(['text'], 'notes.txt', { type: 'text/plain' })] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('This file is not a picture.')
    expect(asked).toEqual([])
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('says what the API refused to a picture, and the failure to reach it', async () => {
    mockAvatarImage.mockResolvedValue('JPEGBASE64')
    stubApi({ 'PUT /api/account/avatar': () => refusal('files_unavailable', 503) })
    renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl={null} />)

    fireEvent.change(screen.getByLabelText('Change photo'), {
      target: { files: [new File(['photo'], 'photo.png', { type: 'image/png' })] }
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('Photos cannot be saved or shown now.')
  })

  it('removes the photo, which only a user who has one is offered', async () => {
    const asked = stubApi({ 'DELETE /api/account/avatar': () => json(ann) })
    const { unmount } = renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl={null} />)
    expect(screen.queryByRole('button', { name: 'Remove photo' })).not.toBeInTheDocument()
    unmount()
    renderIn('en', <ProfileCard name="Ann" email={ann.email} avatarUrl="/api/files/avatars/old.jpg" />)

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/account/avatar', body: undefined }])
  })
})

describe('the email card', () => {
  it('shows the email, asks for the new one, then for the code, and keeps what the pool confirms', async () => {
    const asked = stubApi({
      'POST /api/account/email': () => json({ sent: true }),
      'POST /api/account/email/confirm': () => json({ ...ann, email: 'new@example.com' })
    })
    renderIn('en', <EmailCard email="ann@example.com" />)
    const region = screen.getByRole('region', { name: 'Email' })
    expect(region).toHaveTextContent('Your email: ann@example.com')
    expect(within(region).getByLabelText('New email')).toHaveAttribute('autocomplete', 'email')

    fill('New email', ' new@example.com ')
    fill('Your password', 'the password')
    fireEvent.click(within(region).getByRole('button', { name: 'Send the code' }))

    expect(await within(region).findByRole('status')).toHaveTextContent('A code is on its way to new@example.com.')
    expect(within(region).getByLabelText('Code from the email')).toHaveAttribute('autocomplete', 'one-time-code')
    fill('Code from the email', '123456')
    fireEvent.click(within(region).getByRole('button', { name: 'Confirm the new email' }))

    await waitFor(() => {
      expect(within(region).getByRole('status')).toHaveTextContent('Saved.')
    })
    expect(within(region).getByLabelText('New email')).toBeInTheDocument()
    expect(asked).toEqual([
      { method: 'POST', path: '/api/account/email', body: { email: 'new@example.com', password: 'the password' } },
      { method: 'POST', path: '/api/account/email/confirm', body: { code: '123456' } }
    ])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('names an address that is none, and says that an address is taken', async () => {
    stubApi({ 'POST /api/account/email': () => refusal('email_taken', 409) })
    renderIn('en', <EmailCard email={null} />)
    expect(screen.queryByText(/Your email/)).not.toBeInTheDocument()

    fill('New email', 'not an email')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))
    expect(screen.getByLabelText('New email')).toHaveAccessibleDescription('Enter a valid email address')

    fill('New email', 'taken@example.com')
    fill('Your password', 'the password')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email exists already.')
  })

  it('names a code that is not six digits, says that a code is wrong, and goes back to another address', async () => {
    stubApi({
      'POST /api/account/email': () => json({ sent: true }),
      'POST /api/account/email/confirm': () => refusal('code_refused')
    })
    renderIn('uk', <EmailCard email="ann@example.com" />)
    fill('Нова електронна пошта', 'new@example.com')
    fill('Ваш пароль', 'the password')
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати код' }))
    await screen.findByRole('status')

    fill('Код із листа', '12')
    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити нову пошту' }))
    expect(screen.getByLabelText('Код із листа')).toHaveAccessibleDescription('Код складається з шести цифр')
    fill('Код із листа', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити нову пошту' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Код неправильний або застарів.')

    fireEvent.click(screen.getByRole('button', { name: 'Вказати іншу пошту' }))
    expect(screen.getByLabelText('Нова електронна пошта')).toBeInTheDocument()
  })
})

describe('the password card', () => {
  it('changes the password, and leaves neither of the two on the page', async () => {
    const asked = stubApi({ 'POST /api/account/password': () => json({ changed: true }) })
    renderIn('en', <PasswordCard />)
    expect(screen.getByLabelText('Current password')).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password')

    fill('Current password', 'the old password')
    fill('New password', 'the new password')
    fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([
      {
        method: 'POST',
        path: '/api/account/password',
        body: { currentPassword: 'the old password', newPassword: 'the new password' }
      }
    ])
    expect(screen.getByLabelText('Current password')).toHaveValue('')
    expect(screen.getByLabelText('New password')).toHaveValue('')
    // The page reads the sessions again: the change ended the others
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('names the fields that are not right, and says that the current password is wrong', async () => {
    stubApi({ 'POST /api/account/password': () => refusal('current_password_refused') })
    renderIn('en', <PasswordCard />)

    fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('Enter your password')
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      'Use at least 10 characters, with no space at the start or the end'
    )

    fill('Current password', 'not the password')
    fill('New password', 'the new password')
    fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The current password is wrong.')
    expect(screen.getByLabelText('Current password')).toHaveValue('not the password')
  })
})

describe('the card of the language and the time zone', () => {
  const zones = ['Asia/Tokyo', 'Europe/Kyiv', 'Europe/London', 'UTC']

  it('shows the account’s values, and saves a time zone, with the page reading the account again', async () => {
    const asked = stubApi({ 'PATCH /api/account': () => json({ ...ann, timeZone: 'Asia/Tokyo' }) })
    renderIn('en', <PreferencesCard language="en" timeZone="Europe/Kiev" timeZones={zones} />)
    const region = screen.getByRole('region', { name: 'Language and time zone' })
    expect(region).toHaveTextContent('Both are also the defaults of a new bot.')
    expect(within(region).getByRole('combobox', { name: 'Language' })).toHaveValue('en')
    expect(within(region).getByRole('combobox', { name: 'Time zone' })).toHaveValue('Europe/Kyiv')
    expect(
      within(region)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Українська', 'English', 'Русский', 'Français', 'Deutsch', 'Polski', ...zones])

    fireEvent.change(within(region).getByRole('combobox', { name: 'Time zone' }), { target: { value: 'Asia/Tokyo' } })
    fireEvent.click(within(region).getByRole('button', { name: 'Save' }))

    expect(await within(region).findByRole('status')).toHaveTextContent('Saved.')
    expect(asked).toEqual([{ method: 'PATCH', path: '/api/account', body: { language: 'en', timeZone: 'Asia/Tokyo' } }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('goes to the same page in the new language when the language is changed', async () => {
    stubApi({ 'PATCH /api/account': () => json({ ...ann, language: 'uk' }) })
    renderIn('en', <PreferencesCard language="en" timeZone="Europe/Kyiv" timeZones={zones} />)

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'uk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/uk/app/settings')
    })
    expect(mockRouter.refresh).not.toHaveBeenCalled()
  })

  it('says what the API refused', async () => {
    stubApi({ 'PATCH /api/account': () => refusal('identity_unavailable', 503) })
    renderIn('en', <PreferencesCard language="en" timeZone="Europe/Kyiv" timeZones={zones} />)

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Signing in is not available now.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('the card of the data', () => {
  const open = (password: boolean): HTMLElement => {
    renderIn('en', <DataCard password={password} />)
    const region = screen.getByRole('region', { name: 'Your data' })
    expect(within(region).getByRole('link', { name: 'Download my data' })).toHaveAttribute(
      'href',
      '/api/account/export'
    )
    expect(within(region).getByRole('link', { name: 'Download my data' })).toHaveAttribute('download')
    expect(within(region).queryByText('Delete your account?')).not.toBeInTheDocument()
    fireEvent.click(within(region).getByRole('button', { name: 'Delete my account' }))
    return region
  }

  it('opens the confirmation with a first button, which says what happens, offers the export again and can be closed', () => {
    const region = open(true)

    expect(within(region).getByRole('heading', { level: 3, name: 'Delete your account?' })).toBeInTheDocument()
    expect(within(region).getByText('Your bots stop at once.')).toBeInTheDocument()
    expect(within(region).getByText('The posts already published stay in their channels.')).toBeInTheDocument()
    expect(within(region).getByText(/erased after 30 days/)).toBeInTheDocument()
    expect(within(region).getAllByRole('link', { name: 'Download my data' })).toHaveLength(2)
    fireEvent.click(within(region).getByRole('button', { name: 'Keep the account' }))
    expect(within(region).queryByText('Delete your account?')).not.toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Delete my account' })).toBeInTheDocument()
  })

  it('asks an account with a password for it, sends it, and goes to the sign-in with the notice', async () => {
    const asked = stubApi({ 'POST /api/account/deletion': () => json({ eraseAt: '2027-01-14T10:00:00.000Z' }) })
    const region = open(true)

    fireEvent.click(within(region).getByRole('button', { name: 'Delete the account' }))
    expect(within(region).getByLabelText('Your password')).toHaveAccessibleDescription('Enter your password')
    expect(asked).toHaveLength(0)
    fill('Your password', 'the password')
    fireEvent.click(within(region).getByRole('button', { name: 'Delete the account' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in?notice=deletion-scheduled')
    })
    expect(asked).toEqual([{ method: 'POST', path: '/api/account/deletion', body: { password: 'the password' } }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('asks an account made with Google for no password, and tells a wrong one', async () => {
    const asked = stubApi({ 'POST /api/account/deletion': () => json({ eraseAt: '2027-01-14T10:00:00.000Z' }) })
    const region = open(false)

    expect(within(region).queryByLabelText('Your password')).not.toBeInTheDocument()
    expect(within(region).getByText('You sign in with Google, so no password is needed.')).toBeInTheDocument()
    fireEvent.click(within(region).getByRole('button', { name: 'Delete the account' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'POST', path: '/api/account/deletion', body: {} }])
    })
  })

  it('tells a refusal of the password and stays where it is', async () => {
    stubApi({ 'POST /api/account/deletion': () => refusal('current_password_refused') })
    const region = open(true)
    fill('Your password', 'wrong')
    fireEvent.click(within(region).getByRole('button', { name: 'Delete the account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The current password is wrong.')
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })
})

describe('the card of an account that is being deleted', () => {
  it('keeps the account and brings the cabinet back', async () => {
    const asked = stubApi({ 'DELETE /api/account/deletion': () => json({ ...ann, access: 'active', eraseAt: null }) })
    renderIn('en', <DeletionCard email={ann.email} eraseAt="2027-01-14T10:00:00.000Z" timeZone="Europe/Kyiv" />)

    fireEvent.click(screen.getByRole('button', { name: 'Keep my account' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/app')
    })
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/account/deletion', body: undefined }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('tells what went wrong when the account is not kept', async () => {
    stubApi({})
    renderIn('uk', <DeletionCard email={null} eraseAt="2027-01-14T10:00:00.000Z" timeZone="Europe/Kyiv" />)

    fireEvent.click(screen.getByRole('button', { name: 'Залишити обліковий запис' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Немає зв’язку з сервісом')
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })
})
