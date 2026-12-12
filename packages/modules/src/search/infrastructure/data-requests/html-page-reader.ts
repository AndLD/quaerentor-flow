import { parse } from 'node-html-parser'
import type { PageReader } from '../../application/guarded-fetcher.js'

/** The adapter of `PageReader` on node-html-parser: the text of the first match, its spaces folded; nothing for no match or a bad selector. */
export class HtmlPageReader implements PageReader {
  textAt(html: string, selector: string): string | undefined {
    try {
      const text = parse(html).querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim()
      return text === '' ? undefined : text
    } catch {
      return undefined
    }
  }
}
