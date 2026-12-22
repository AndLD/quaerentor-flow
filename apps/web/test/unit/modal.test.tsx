import { act, fireEvent, render, screen } from '@testing-library/react'
import { type JSX, useState } from 'react'
import { Modal, ModalCancel } from '../../src/components/ui/modal'

/** A button that opens the window, which may leave the page while it is open. */
function Opener({
  vanishes = false,
  ...window
}: {
  dirty?: boolean
  vanishes?: boolean
  leave?: { message: string; discard: string; keep: string }
}): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div>
      {!(open && vanishes) && (
        <button
          type="button"
          onClick={() => {
            setOpen(true)
          }}
        >
          Open
        </button>
      )}
      {open && (
        <Modal
          title="Window"
          closeLabel="Close"
          {...window}
          onClose={() => {
            setOpen(false)
          }}
        >
          <input aria-label="Field" />
          <ModalCancel>Cancel</ModalCancel>
        </Modal>
      )}
    </div>
  )
}

const open = async (): Promise<void> => {
  const button = screen.getByRole('button', { name: 'Open' })
  button.focus()
  fireEvent.click(button)
  // The press outside is listened for from the next turn on
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}
const pressOutside = (): void => {
  fireEvent.pointerDown(document.body)
  fireEvent.click(document.body)
}

describe('the window over a page', () => {
  it('takes the focus, has its title as its name, and closes by a press outside while nothing was changed', async () => {
    render(<Opener />)
    await open()
    const window = screen.getByRole('dialog', { name: 'Window' })
    expect(window).toContainElement(document.activeElement as HTMLElement)

    act(pressOutside)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays open at a press outside while it holds changes, and closes by its cross', async () => {
    render(<Opener dirty />)
    await open()

    act(pressOutside)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('gives the focus back to what opened it, and leaves it be when that is gone', async () => {
    const { unmount } = render(<Opener />)
    await open()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
    unmount()

    render(<Opener vanishes />)
    await open()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['cross', 'cancel', 'escape', 'outside'] as const)(
    'asks before it throws away what was typed, whether it is closed by the %s, and keeps it on a refusal',
    async (way) => {
      const leave = { message: 'Throw it away?', discard: 'Yes', keep: 'No' }
      render(<Opener dirty leave={leave} />)
      await open()
      fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'typed' } })

      if (way === 'cross') fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      if (way === 'cancel') fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      if (way === 'escape') fireEvent.keyDown(screen.getByLabelText('Field'), { key: 'Escape' })
      if (way === 'outside') act(pressOutside)

      expect(screen.getByRole('alert')).toHaveTextContent('Throw it away?')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'No' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Field')).toHaveValue('typed')

      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
  )

  it('closes at once with nothing typed, even where it would ask', async () => {
    render(<Opener leave={{ message: 'Throw it away?', discard: 'Yes', keep: 'No' }} />)
    await open()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
