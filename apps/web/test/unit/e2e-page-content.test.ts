import { contentOf } from '../../e2e/support/page-content'

const script = (rows: string): string => `<script>self.__next_f.push([1,"${rows}"])</script>`
const PAGE = script(
  String.raw`1:I[7,[],\"Menu\"]\na:[\"$\",\"$L1\",null,{\"label\":\"Sign in\",\"next\":\"$1b:props\"}]\n1b:[\"x\"]\n`
)

describe('the contents of a page, for two answers to be compared', () => {
  it('are the same when the rows of the payload are numbered, ordered and cut in another way', () => {
    const other =
      script(String.raw`2f:[\"x\"]\n3:I[7,[],\"Me`) +
      script(String.raw`nu\"]\nc:[\"$\",\"$L3\",null,{\"label\":\"Sign in\",\"next\":\"$2f:props\"}]\n`)

    expect(contentOf(other)).toBe(contentOf(PAGE))
  })

  it.each([
    ['a word', 'Sign in', 'Sign on'],
    ['a module', 'I[7,', 'I[8,'],
    ['a row', String.raw`1b:[\"x\"]\n`, '']
  ])('differ by %s', (_, from, to) => {
    expect(contentOf(PAGE.replace(from, to))).not.toBe(contentOf(PAGE))
  })
})
