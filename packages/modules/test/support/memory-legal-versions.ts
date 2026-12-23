import type { LegalDocument, LegalTexts } from '@quaerentor/contracts'
import {
  type LegalVersionStore,
  type NewLegalVersion,
  type StoredLegalVersion
} from '../../src/accounts/application/legal-versions.js'

/** The legal versions of a test, in memory. */
export class MemoryLegalVersions implements LegalVersionStore {
  readonly rows: NewLegalVersion[] = []

  list(): Promise<readonly StoredLegalVersion[]> {
    return Promise.resolve(
      this.rows.map(({ document, version, effectiveAt, publishedAt, summary }) => ({
        document,
        version,
        effectiveAt,
        publishedAt,
        summary
      }))
    )
  }

  textsOf(document: LegalDocument, version: string): Promise<LegalTexts | null> {
    return Promise.resolve(this.rows.find((row) => row.document === document && row.version === version)?.texts ?? null)
  }

  add(row: NewLegalVersion): Promise<void> {
    this.rows.push(row)
    return Promise.resolve()
  }

  removeScheduled(document: LegalDocument, version: string, now: Date): Promise<boolean> {
    const index = this.rows.findIndex(
      (row) => row.document === document && row.version === version && row.effectiveAt > now
    )
    if (index < 0) return Promise.resolve(false)
    this.rows.splice(index, 1)
    return Promise.resolve(true)
  }
}

const text = (title: string): LegalTexts['uk'] => ({
  title,
  lead: `${title} lead`,
  sections: [{ heading: 'One', paragraphs: ['A'] }]
})

/** Texts for a new version in a test. */
export const textsOf = (title: string): LegalTexts => ({ uk: text(`${title} uk`), en: text(`${title} en`) })

export const SUMMARY = { uk: 'Що змінилося', en: 'What changed' }
