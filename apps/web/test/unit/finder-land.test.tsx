import { act, render, screen } from '@testing-library/react'
import { AnchorLanding } from '../../src/components/finder/anchor-landing'
import { FoldedAtFirst } from '../../src/components/ui/fold'
import { LAND_EVENT, landOn as landOnAnchor, MARK_MILLISECONDS } from '../../src/lib/finder/land'

// The landing on the anchor of a link of the header's search (I-246): the page opens, scrolls to the card, opens it when it is folded, and marks it.

const mockPathname = '/app'
jest.mock('../../src/i18n/navigation', () => ({ usePathname: () => mockPathname }))

const scrolled = jest.fn()

/** Lands as the browser does, with the clicks on the folds inside React's batch. */
function landOn(anchor: string): () => void {
  let stop = (): void => undefined
  act(() => {
    stop = landOnAnchor(anchor)
  })
  return stop
}

beforeEach(() => {
  jest.useFakeTimers()
  window.location.hash = ''
  Element.prototype.scrollIntoView = scrolled
})
afterEach(() => {
  jest.useRealTimers()
})

describe('landing on an anchor', () => {
  it('scrolls to the card and marks it for a moment', () => {
    render(
      <section id="plain">
        <h2>Plain</h2>
      </section>
    )
    landOn('plain')
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' })
    expect(document.getElementById('plain')).toHaveAttribute('data-landed')
    act(() => {
      jest.advanceTimersByTime(MARK_MILLISECONDS)
    })
    expect(document.getElementById('plain')).not.toHaveAttribute('data-landed')
  })

  it('opens the fold inside a part of a page, as the queues of the dashboard are folded under their heading', () => {
    render(
      <section id="queues">
        <h2>Queues</h2>
        <FoldedAtFirst title="All well">the table</FoldedAtFirst>
      </section>
    )
    expect(screen.getByRole('button', { name: 'All well' })).toHaveAttribute('aria-expanded', 'false')
    landOn('queues')
    expect(screen.getByRole('button', { name: 'All well' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens the fold that holds a card, and a `details`', () => {
    render(
      <>
        <FoldedAtFirst title="Folded">
          <div id="inside">card</div>
        </FoldedAtFirst>
        <details>
          <summary>More</summary>
          <p id="in-details">text</p>
        </details>
      </>
    )
    landOn('inside')
    landOn('in-details')
    expect(screen.getByRole('button', { name: 'Folded' })).toHaveAttribute('aria-expanded', 'true')
    expect(document.querySelector('details')).toHaveAttribute('open')
  })

  it('waits for a page that is still being drawn, and gives up on an anchor that never comes', () => {
    landOn('late')
    const stop = landOn('never')
    expect(scrolled).not.toHaveBeenCalled()
    const late = document.createElement('div')
    late.id = 'late'
    document.body.append(late)
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(scrolled).toHaveBeenCalledTimes(1)
    stop()
    act(() => {
      jest.advanceTimersByTime(10_000)
    })
    expect(scrolled).toHaveBeenCalledTimes(1)
    late.remove()
  })

  it('gives up after its tries when nothing comes', () => {
    landOn('nothing')
    act(() => {
      jest.advanceTimersByTime(10_000)
    })
    expect(scrolled).not.toHaveBeenCalled()
  })
})

describe('the component that lands on the address’s anchor', () => {
  it('lands on a link that was opened with its anchor, on a change of the anchor, and on the search’s own word', () => {
    window.location.hash = '#queues'
    render(
      <>
        <AnchorLanding />
        <section id="queues">
          <h2>Queues</h2>
        </section>
        <section id="other">
          <h2>Other</h2>
        </section>
      </>
    )
    expect(document.getElementById('queues')).toHaveAttribute('data-landed')

    window.location.hash = '#other'
    act(() => {
      window.dispatchEvent(new Event(LAND_EVENT))
    })
    expect(document.getElementById('other')).toHaveAttribute('data-landed')
    expect(scrolled).toHaveBeenCalledTimes(2)
  })

  it('does nothing for an address with no anchor', () => {
    render(<AnchorLanding />)
    expect(scrolled).not.toHaveBeenCalled()
  })
})
