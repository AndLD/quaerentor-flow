import { fireEvent, screen, within } from '@testing-library/react'
import { Testimonials } from '../../src/components/landing/testimonials'
import { TESTIMONIALS, parseTestimonials, type Testimonial } from '../../src/lib/site/testimonials'
import { renderIn } from './render'

const OLENA: Testimonial = {
  name: { uk: 'Олена', en: 'Olena' },
  text: { uk: 'Бот приносить мені добірку щоранку.', en: 'The bot brings me a digest every morning.' },
  photo: '/testimonials/olena.jpg'
}
const TARAS: Testimonial = {
  name: { uk: 'Тарас', en: 'Taras' },
  text: { uk: 'Ціни стежать за мене.', en: 'The prices are watched for me.' }
}

describe('the testimonials section', () => {
  it('shows nothing while there are no entries', () => {
    const { container } = renderIn('en', <Testimonials entries={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows one entry in a slider with no buttons, with its photo', () => {
    renderIn('en', <Testimonials entries={[OLENA]} />)

    expect(screen.getByRole('heading', { level: 2, name: 'What people say' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Testimonials' })).toBeInTheDocument()
    expect(screen.getAllByTestId('testimonial')).toHaveLength(1)
    expect(screen.getByText('The bot brings me a digest every morning.')).toBeInTheDocument()
    expect(screen.getByText('Olena')).toBeInTheDocument()
    expect(document.querySelector('img')).toHaveAttribute('src', '/testimonials/olena.jpg')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows many entries in the page’s language, with the initial where there is no photo, and steps by a card with the buttons', () => {
    renderIn('uk', <Testimonials entries={[OLENA, TARAS]} />)
    const track = screen.getByTestId('testimonial-track')
    const scrollBy = jest.fn()
    track.scrollBy = scrollBy

    expect(screen.getByRole('heading', { level: 2, name: 'Що кажуть люди' })).toBeInTheDocument()
    const cards = screen.getAllByTestId('testimonial')
    expect(cards).toHaveLength(2)
    expect(within(cards[1] as HTMLElement).getByText('Ціни стежать за мене.')).toBeInTheDocument()
    expect(within(cards[1] as HTMLElement).getByText('Т')).toBeInTheDocument()
    expect(within(cards[1] as HTMLElement).queryByRole('img')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Наступний відгук' }))
    fireEvent.click(screen.getByRole('button', { name: 'Попередній відгук' }))
    expect(scrollBy).toHaveBeenNthCalledWith(1, expect.objectContaining({ left: track.clientWidth }))
    expect(scrollBy).toHaveBeenNthCalledWith(2, expect.objectContaining({ left: -track.clientWidth }))
  })
})

describe('the content file of the testimonials', () => {
  it('is valid, whatever it holds', () => {
    expect(() => parseTestimonials(TESTIMONIALS)).not.toThrow()
  })

  it.each([
    ['a missing language', [{ name: { uk: 'Олена' }, text: OLENA.text }]],
    ['an empty text', [{ name: OLENA.name, text: { uk: ' ', en: 'x' } }]],
    ['a photo that is not a path of the site', [{ ...OLENA, photo: 'https://example.com/a.jpg' }]],
    ['an object that is not a list', {}]
  ])('rejects %s', (_label, raw) => {
    expect(() => parseTestimonials(raw)).toThrow()
  })

  it('accepts entries with and without a photo', () => {
    expect(parseTestimonials([OLENA, TARAS])).toEqual([OLENA, TARAS])
  })
})
