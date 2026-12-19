import { act, fireEvent, render, screen } from '@testing-library/react'
import { type JSX, useState } from 'react'
import { Modal } from '../../src/components/ui/modal'

/** A button that opens the window, which may leave the page while it is open. */
function Opener({ vanishes = false, ...window }: { dirty?: boolean; vanishes?: boolean }): JSX.Element {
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
})
