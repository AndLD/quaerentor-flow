import { fireEvent, screen } from '@testing-library/react'
import type { JSX } from 'react'
import { SecretField, SecretNameField } from '../../src/components/account/secret-field'
import { Channels } from '../../src/components/bots/channels/channels'
import { ItemsForm } from '../../src/components/bots/items/items-form'
import { KeyCard } from '../../src/components/keys/key-card'
import { SignInForm } from '../../src/components/account/sign-in-form'
import { richBot } from './bot-fixture'
import { renderIn } from './render'

jest.mock('../../src/components/bots/channels/digest-card', () => ({ DigestCard: () => null }))
jest.mock('../../src/components/bots/channels/connect-channel-card', () => ({ ConnectChannelCard: () => null }))

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

/** The marks that keep Chrome and the three common password managers from filling a field or offering to save it as a sign-in (I-224). */
function expectNoSignIn(field: HTMLElement, type: 'password' | 'text'): void {
  expect(field).toHaveAttribute('type', type)
  expect(field).toHaveAttribute('autocomplete', type === 'password' ? 'new-password' : 'off')
  expect(field).toHaveAttribute('data-1p-ignore')
  expect(field).toHaveAttribute('data-lpignore', 'true')
  expect(field).toHaveAttribute('data-bwignore')
  expect(field).toHaveAttribute('data-form-type', 'other')
  expect(field).toHaveAttribute('spellcheck', 'false')
  expect(field).toHaveValue('')
}

const byName = (name: string): HTMLElement => {
  const field = document.querySelector<HTMLElement>(`[name="${name}"]`)
  if (field === null) throw new Error(`no field named ${name}`)
  return field
}

describe('the fields of a secret that is no password of the account', () => {
  it('hide the value, are empty, and are marked for the browser and the password managers', () => {
    renderIn(
      'en',
      <form>
        <SecretNameField name="a" label="A name" />
        <SecretField name="b" label="A value" />
      </form>
    )

    expectNoSignIn(screen.getByLabelText('A name'), 'text')
    expectNoSignIn(screen.getByLabelText('A value'), 'password')
  })

  it('cannot be given another autocomplete or type by the form that uses them', () => {
    const loose = { type: 'text', autoComplete: 'current-password' } as unknown as Parameters<typeof SecretField>[0]
    renderIn('en', <SecretField {...loose} name="b" label="A value" />)

    expectNoSignIn(screen.getByLabelText('A value'), 'password')
  })

  it('keep the marks of the password managers when a form passes its own', () => {
    const loose = { 'data-1p-ignore': false, 'data-lpignore': 'false' } as unknown as Parameters<
      typeof SecretNameField
    >[0]
    renderIn('en', <SecretNameField {...loose} name="a" label="A name" />)

    expectNoSignIn(screen.getByLabelText('A name'), 'text')
  })
})

describe('the forms that ask for a secret', () => {
  it('mark the key of a provider, new or replacing one', () => {
    renderIn(
      'en',
      <KeyCard
        provider="tavily"
        name="Tavily"
        keysUrl="https://app.tavily.com"
        status={{ provider: 'tavily', hint: '…kkkk', state: 'valid', updatedAt: '2026-12-16T10:00:00.000Z' }}
      />
    )

    expectNoSignIn(screen.getByLabelText('New Tavily key'), 'password')
  })

  it('mark the token of a channel that is added and of one that is kept', () => {
    const [main] = richBot.configuration.destinations
    const bot = {
      ...richBot,
      configuration: { ...richBot.configuration, destinations: main === undefined ? [] : [main] }
    }
    const view: JSX.Element = <Channels bot={bot} />
    renderIn('en', view)

    expectNoSignIn(screen.getByLabelText('New token for @news_channel'), 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Add a channel' }))
    expectNoSignIn(screen.getByLabelText('Bot token'), 'password')
    expectNoSignIn(screen.getByLabelText('Channel address'), 'text')
  })

  it('mark the name and the value of a new secret of a bot, and the value of a saved one', () => {
    renderIn(
      'en',
      <ItemsForm
        bot={richBot}
        itemLimit={5}
        savedSecrets={[
          { name: 'API_KEY', hint: '…1234', updatedAt: '2026-12-16T10:00:00.000Z', origins: [], unbound: [] }
        ]}
      />
    )

    expectNoSignIn(byName('secret-name'), 'text')
    expectNoSignIn(byName('secret-new-value'), 'password')
    expectNoSignIn(byName('secret-API_KEY'), 'password')
  })
})

describe('the sign-in of the account', () => {
  it('keeps the help of the password manager', () => {
    renderIn('en', <SignInForm next={null} notice={null} />)

    const password = byName('password')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    expect(password).not.toHaveAttribute('data-1p-ignore')
  })
})
