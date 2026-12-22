import { fireEvent, screen, waitFor } from '@testing-library/react'
import { EditorTitle } from '../../src/components/bots/editor-title'
import { FixedItemsHelp } from '../../src/components/bots/fixed-items-help'
import { SetupCard } from '../../src/components/bots/setup-card'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

describe('the explanation of the fixed items', () => {
  it.each([
    ['en', 'What are fixed items?', /filled on the days you choose/, /left out and the post still goes out/],
    ['uk', 'Що таке сталі рядки?', /у дні, які ви оберете/, /рядок пропускається, а допис усе одно виходить/]
  ] as const)('opens by a press of its button, and shuts by Escape, in %s', async (locale, name, days, left) => {
    renderIn(locale, <FixedItemsHelp />)
    const button = screen.getByRole('button', { name })
    expect(button).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(button)

    const panel = screen.getByRole('dialog')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(panel).toHaveTextContent(/request of your own to an outside API|власним запитом до стороннього API/i)
    expect(panel).toHaveTextContent(/By a search|Пошуком/)
    expect(panel).toHaveTextContent(days)
    expect(panel).toHaveTextContent(left)
    expect(panel).toHaveTextContent(/costs the service nothing|нічого не коштує сервісу/)

    fireEvent.keyDown(panel, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(button).toHaveFocus()
    })
  })

  it('stands beside the fixed items of the setup and of their editor, and of no other page of the setup', () => {
    const { unmount } = renderIn('en', <SetupCard botId={BOT_ID} />)
    expect(screen.getAllByRole('button', { name: 'What are fixed items?' })).toHaveLength(1)
    unmount()

    const editors = ['channels', 'search', 'sources', 'items', 'post', 'schedule'] as const
    const found = editors.map((editor) => {
      const { unmount: leave } = renderIn('en', <EditorTitle bot={richBot} editor={editor} />)
      const count = screen.queryAllByRole('button', { name: 'What are fixed items?' }).length
      leave()
      return count
    })
    expect(found).toEqual([0, 0, 0, 1, 0, 0])
  })
})
