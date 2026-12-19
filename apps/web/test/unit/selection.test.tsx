import { render, screen } from '@testing-library/react'
import { DescribedField } from '../../src/components/account/described-field'
import { FormFailure } from '../../src/components/account/form-failure'
import { PostMessage } from '../../src/components/bots/post/post-messages'
import { SourceFacts } from '../../src/components/bots/sources/source-facts'
import { DataTable } from '../../src/components/data/data-table'
import { SettingsCard } from '../../src/components/settings/settings-card'
import { renderIn } from './render'

/** Whether a text stands inside a part of the page that carries the mark of what can be copied (I-89). */
const marked = (text: string): boolean => screen.getByText(text).closest('[data-selectable]') !== null

describe('the mark of what can be copied', () => {
  it('is on the values of a table, not on its column headings', () => {
    render(
      <DataTable
        label="Users"
        columns={[
          { key: 'email', heading: 'Email', cell: () => 'ann@example.com' },
          { key: 'plan', heading: 'Plan', cell: () => 'free' }
        ]}
        rows={[{ id: '1' }]}
        rowKey={({ id }) => id}
      />
    )

    expect(marked('ann@example.com')).toBe(true)
    expect(marked('free')).toBe(true)
    expect(screen.getByRole('columnheader', { name: 'Email' }).closest('[data-selectable]')).toBeNull()
  })

  it('is on an error of a field and of a form', () => {
    renderIn(
      'en',
      <>
        <DescribedField label="Name" hint="A hint" error="Too long" control={(props) => <input {...props} />} />
        <FormFailure failure="not_found" />
      </>
    )

    expect(marked('Too long')).toBe(true)
    expect(screen.getByRole('alert')).toHaveAttribute('data-selectable')
  })

  it('is on a message of a post and on a source’s name and address', () => {
    renderIn(
      'en',
      <>
        <PostMessage kind="text" body="The preview" />
        <SourceFacts kind="feed" name="A feed" address="https://example.com/rss" marks={[]} />
      </>
    )

    expect(marked('The preview')).toBe(true)
    expect(marked('https://example.com/rss')).toBe(true)
  })

  it('is on the heading of a card only where the heading is a user’s data', () => {
    renderIn(
      'en',
      <>
        <SettingsCard title="keepers" lead="Nobody holds it" selectable>
          x
        </SettingsCard>
        <SettingsCard title="Make a role">y</SettingsCard>
      </>
    )

    expect(marked('keepers')).toBe(true)
    expect(marked('Nobody holds it')).toBe(true)
    expect(marked('Make a role')).toBe(false)
  })
})
