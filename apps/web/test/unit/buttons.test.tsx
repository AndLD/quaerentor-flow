import { render, screen } from '@testing-library/react'
import { SearchButton } from '../../src/components/account/search-button'
import { SubmitButton } from '../../src/components/account/submit-button'

describe('the button of a form', () => {
  it('is as wide as its words, and as wide as its form only where it is asked to', () => {
    render(
      <>
        <SubmitButton pending={false} label="Save" pendingLabel="Saving…" />
        <SubmitButton wide pending={false} label="Sign in" pendingLabel="Signing in…" />
      </>
    )

    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('w-fit')
    expect(screen.getByRole('button', { name: 'Save' })).not.toHaveClass('w-full')
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveClass('w-full')
  })

  it('is named for what is going on while it waits, with the words of both states in one place, so its width stays', () => {
    const { rerender } = render(<SubmitButton pending={false} label="Save" pendingLabel="Saving…" />)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveTextContent('SaveSaving…')

    rerender(<SubmitButton pending label="Save" pendingLabel="Saving…" />)

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByText('Save')).toHaveClass('invisible')
  })
})

describe('the button of a search', () => {
  it('is an icon with the search’s name in its tooltip, and says that the search runs', () => {
    const { rerender } = render(<SearchButton pending={false} label="Find" pendingLabel="Searching…" />)
    expect(screen.getByRole('button', { name: 'Find' })).toHaveAttribute('title', 'Find')
    expect(screen.getByRole('button', { name: 'Find' })).toHaveTextContent('')

    rerender(<SearchButton pending label="Find" pendingLabel="Searching…" />)

    const running = screen.getByRole('button', { name: 'Searching…' })
    expect(running).toBeDisabled()
    expect(running.querySelector('svg')).toHaveClass('animate-spin')
  })
})
