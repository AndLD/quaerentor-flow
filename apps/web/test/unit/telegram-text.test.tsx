import { render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { TelegramText } from '@/components/bots/post/telegram-text'

// The page of a run is drawn on the server first, which has no DOMParser: it draws a placeholder, and the browser draws the text (found by the
// pass at phone width, task 14.9, as a 500 on a run page opened by its address).
describe('TelegramText', () => {
  it('draws a placeholder on the server, where the text cannot be parsed', () => {
    const html = renderToString(<TelegramText html="<b>Bold</b> text" />)

    expect(html).toContain('…')
    expect(html).not.toContain('Bold')
  })

  it('draws the text of the post in the browser', () => {
    render(<TelegramText html="<b>Bold</b> text" />)

    expect(screen.getByText('Bold').tagName).toBe('B')
  })
})
