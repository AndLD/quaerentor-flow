/** The values of a field that holds one value per line: trimmed, with no empty line. */
export function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

/** The text of such a field: a value that holds a line break itself is shown on one line. */
export function textOfLines(values: readonly string[]): string {
  return values.map((value) => value.replace(/\s+/g, ' ')).join('\n')
}
