/** The generated text as a post shows it: one line, with single spaces. */
export function cleanGeneratedText(text: string): string {
  return text.replaceAll(/\s+/g, ' ').trim()
}

/** The text without regard to case, spaces and punctuation: its letters and digits. */
function comparable(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('uk-UA')
    .replaceAll(/[^\p{L}\p{M}\p{N}]/gu, '')
}

/** Why a post cannot show a generated text (task 6.14): it is empty, too long or a repeat of an earlier one; undefined when it can. */
export function generatedTextProblem(
  text: string,
  maxLength: number,
  earlierTexts: readonly string[]
): string | undefined {
  const compared = comparable(text)
  if (compared === '') {
    return 'the text is empty'
  }
  const length = Array.from(text).length
  if (length > maxLength) {
    return `the text has ${String(length)} characters, over the limit of ${String(maxLength)}`
  }
  return earlierTexts.some((earlier) => comparable(earlier) === compared)
    ? 'the text repeats the one of an earlier post'
    : undefined
}
