import { fireEvent, screen, waitFor } from '@testing-library/react'
import { ResetPasswordForm } from '../../src/components/account/reset-password-form'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/reset-password', useRouter: () => mockRouter }))

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

const FORGOT = 'POST /api/password/forgot'
const RESET = 'POST /api/password/reset'

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('the reset of a password', () => {
  it('first asks for the email only, and names it when it is not one', () => {
    const asked = stubApi({})
    renderIn('en', <ResetPasswordForm />)

    expect(screen.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Code from the email')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address')
    expect(asked).toHaveLength(0)
  })

  it('goes on to the code and the new password once the code is sent, with the email it was asked for', async () => {
    const asked = stubApi({ [FORGOT]: () => json({ sent: true }) })
    renderIn('en', <ResetPasswordForm />)
    fill('Email', 'ann@example.com')

    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))

    expect(await screen.findByLabelText('Code from the email')).toHaveAttribute('autocomplete', 'one-time-code')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('Email')).toHaveValue('ann@example.com')
    expect(screen.getByRole('status')).toHaveTextContent('If an account with this email exists')
    expect(asked).toEqual([{ method: 'POST', path: '/api/password/forgot', body: { email: 'ann@example.com' } }])
  })

  it('changes the password with the code, and goes to the sign-in page with the word that it is changed', async () => {
    const asked = stubApi({ [FORGOT]: () => json({ sent: true }), [RESET]: () => json({ changed: true }) })
    renderIn('uk', <ResetPasswordForm />)
    fill('Електронна пошта', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати код' }))
    await screen.findByLabelText('Код із листа')
    fill('Код із листа', ' 123456 ')
    fill('Пароль', 'a long enough password')

    fireEvent.click(screen.getByRole('button', { name: 'Змінити пароль' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/uk/sign-in?notice=password-changed')
    })
    expect(asked[1]).toEqual({
      method: 'POST',
      path: '/api/password/reset',
      body: { email: 'ann@example.com', code: '123456', password: 'a long enough password' }
    })
  })

  it.each([
    ['code_refused', 'The code is wrong or has expired.'],
    ['password_refused', 'This password is not accepted.']
  ] as const)('tells a refusal by its code (%s)', async (code, text) => {
    stubApi({ [FORGOT]: () => json({ sent: true }), [RESET]: () => refusal(code) })
    renderIn('en', <ResetPasswordForm />)
    fill('Email', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))
    await screen.findByLabelText('Code from the email')
    fill('Code from the email', '123456')
    fill('Password', 'a long enough password')

    fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(mockRouter.push).not.toHaveBeenCalled()
  })

  it('names the fields that are not right, and sends no request for them', async () => {
    const asked = stubApi({ [FORGOT]: () => json({ sent: true }) })
    renderIn('en', <ResetPasswordForm />)
    fill('Email', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))
    await screen.findByLabelText('Email')
    fill('Email', 'nobody')

    fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))

    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Code from the email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
    expect(asked).toHaveLength(1)
  })

  it('sends a new code on request, and tells what the API refused', async () => {
    const asked = stubApi({ [FORGOT]: () => json({ sent: true }) })
    renderIn('en', <ResetPasswordForm />)
    fill('Email', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Send a new code' }))
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })

    fill('Email', 'nobody')
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address')
  })

  it('tells too many attempts of a new code', async () => {
    const answers = [json({ sent: true }), refusal('too_many_attempts', 429)]
    stubApi({ [FORGOT]: () => answers.shift() ?? json({ sent: true }) })
    renderIn('en', <ResetPasswordForm />)
    fill('Email', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send the code' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Send a new code' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts.')
  })
})
