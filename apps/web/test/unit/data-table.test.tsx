import { render, screen, within } from '@testing-library/react'
import { DataTable } from '../../src/components/data/data-table'

const rows = [{ id: '1', email: 'ann@example.com', plan: 'free' }]

describe('the table of a list', () => {
  it('names each row by its first column, and repeats a heading beside a value only where the value needs it', () => {
    render(
      <DataTable
        label="Users"
        columns={[
          { key: 'email', heading: 'Email', cell: (row) => row.email },
          { key: 'plan', heading: 'Plan', cell: (row) => row.plan },
          { key: 'actions', heading: 'Actions', actions: true, cell: () => <button type="button">Open</button> }
        ]}
        rows={rows}
        rowKey={(row) => row.id}
      />
    )
    const row = screen.getByRole('row', { name: /ann@example\.com/ })

    expect(within(row).getByRole('rowheader')).toHaveTextContent('ann@example.com')
    const [plan, actions] = within(row).getAllByRole('cell')
    // Shown where the rows are stacked, and kept from a screen reader, which has the column's heading already
    expect(within(plan as HTMLElement).getByText('Plan')).toHaveAttribute('aria-hidden', 'true')
    expect(actions).toHaveTextContent(/^Open$/)
    expect(within(actions as HTMLElement).getByRole('button', { name: 'Open' })).toBeInTheDocument()
  })

  it('keeps its headings when there is no row', () => {
    render(
      <DataTable
        label="Bots"
        columns={[{ key: 'name', heading: 'Bot', cell: () => null }]}
        rows={[] as { id: string }[]}
        rowKey={(row) => row.id}
      />
    )

    expect(screen.getByRole('columnheader')).toHaveTextContent('Bot')
    expect(screen.queryByRole('rowheader')).not.toBeInTheDocument()
  })
})
