import type { JSX, ReactNode } from 'react'

/** One column of a table: its heading, and what a row shows under it. */
export interface Column<Row> {
  readonly key: string
  readonly heading: string
  readonly cell: (row: Row) => ReactNode
  /** A cell of buttons needs no heading beside it where the rows are stacked: the buttons say what they do. */
  readonly actions?: boolean
  /** A value of one long word, an address: it may break anywhere in a column too, where other values break between words. */
  readonly address?: boolean
}

const CELL = 'min-w-0 [overflow-wrap:anywhere] @4xl:border-t @4xl:px-3 @4xl:py-3 @4xl:align-top'
// In a column a value breaks between its words; an address keeps a quarter of the table and breaks where it must
const WORDS = '@4xl:[overflow-wrap:break-word]'
const ADDRESS = '@4xl:w-1/4'

/**
 * The table of the admin area's lists: a heading for each column, one row for each entry, the first column naming the row. Where there is no
 * room for columns, as on a phone, each row stacks into a card that repeats the headings beside its values, so nothing is cut off and the page
 * never scrolls sideways. The roles are written on the elements: some browsers drop a table's meaning when its display changes.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey
}: {
  label: string
  columns: readonly [Column<Row>, ...Column<Row>[]]
  rows: readonly Row[]
  rowKey: (row: Row) => string
}): JSX.Element {
  const [first, ...rest] = columns
  return (
    <div className="@container">
      <div className="@4xl:overflow-x-auto @4xl:rounded-xl @4xl:border @4xl:bg-card">
        <table role="table" aria-label={label} className="block w-full text-sm @4xl:table">
          <thead role="rowgroup" className="sr-only @4xl:not-sr-only @max-4xl:[&>tr]:flex @max-4xl:[&>tr]:flex-wrap">
            <tr role="row">
              {columns.map((column) => (
                <th
                  key={column.key}
                  role="columnheader"
                  scope="col"
                  className="text-left font-medium text-muted-foreground @4xl:px-3 @4xl:py-2"
                >
                  {column.heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="grid gap-3 @4xl:table-row-group">
            {rows.map((row) => (
              <tr key={rowKey(row)} role="row" className="grid gap-2 rounded-xl border bg-card p-4 @4xl:table-row">
                <th
                  role="rowheader"
                  scope="row"
                  data-selectable
                  className={`text-left text-base font-semibold @4xl:text-sm ${ADDRESS} ${CELL}`}
                >
                  {first.cell(row)}
                </th>
                {rest.map((column) => (
                  <td
                    key={column.key}
                    role="cell"
                    className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 @4xl:table-cell ${CELL} ${column.address === true ? ADDRESS : WORDS}`}
                  >
                    {column.actions !== true && (
                      <span aria-hidden="true" className="text-muted-foreground @4xl:hidden">
                        {column.heading}
                      </span>
                    )}
                    <div className="min-w-0" data-selectable>
                      {column.cell(row)}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
