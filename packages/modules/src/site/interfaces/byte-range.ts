const RANGE = /^bytes=(\d*)-(\d*)$/

/**
 * The bytes a `Range` header asks for of a file of `size` bytes, both counted in: none for a header that is absent, is not one range of bytes or
 * asks for none (the whole file is sent then), and `unsatisfiable` for a range that begins after the file's end.
 */
export function byteRangeOf(
  header: string | undefined,
  size: number
): { start: number; end: number } | 'unsatisfiable' | null {
  const match = header === undefined ? null : RANGE.exec(header.trim())
  if (match === null) return null
  const [, first = '', last = ''] = match
  if (first === '' && last === '') return null
  const start = first === '' ? Math.max(size - Number(last), 0) : Number(first)
  const end = first === '' || last === '' ? size - 1 : Math.min(Number(last), size - 1)
  return start > end || start >= size ? 'unsatisfiable' : { start, end }
}
