import type { LegalText } from '@quaerentor/contracts'

/**
 * The editor of a legal page (task 14.11) writes the body of a text as plain lines: a line `## Heading` begins a section, a paragraph is
 * lines up to a blank line, and a line `- item` is an item of the list that follows the paragraphs of its section.
 */
export function bodyToMarkup(sections: LegalText['sections']): string {
  return sections
    .map(({ heading, paragraphs = [], items = [] }) =>
      [
        `## ${heading}`,
        ...paragraphs.flatMap((paragraph) => ['', paragraph]),
        ...(items.length === 0 ? [] : ['', ...items.map((item) => `- ${item}`)])
      ].join('\n')
    )
    .join('\n\n')
}

/** The sections a body of lines holds; none when it has text before its first heading, or no section at all. */
export function markupToBody(markup: string): LegalText['sections'] | null {
  const sections: { heading: string; paragraphs: string[]; items: string[] }[] = []
  let paragraph: string[] = []
  const closeParagraph = (): void => {
    const current = sections[sections.length - 1]
    if (paragraph.length > 0 && current !== undefined) current.paragraphs.push(paragraph.join(' '))
    paragraph = []
  }
  for (const raw of markup.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('## ')) {
      closeParagraph()
      sections.push({ heading: line.slice(3).trim(), paragraphs: [], items: [] })
    } else if (line === '') {
      closeParagraph()
    } else if (sections.length === 0) {
      return null
    } else if (line.startsWith('- ')) {
      closeParagraph()
      sections[sections.length - 1]?.items.push(line.slice(2).trim())
    } else {
      paragraph.push(line)
    }
  }
  closeParagraph()
  if (sections.length === 0) return null
  return sections.map(({ heading, paragraphs, items }) => ({
    heading,
    ...(paragraphs.length > 0 && { paragraphs }),
    ...(items.length > 0 && { items })
  }))
}
