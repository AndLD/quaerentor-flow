/**
 * What an answer of the model needed to be read (I-29): a few wrong references are corrected instead of refusing the whole answer, which the
 * schema sent to the model cannot prevent (I-14: it does not list the references).
 */
export interface Correction<Kind extends string = string> {
  readonly kind: Kind
  /** The reference it is about, cut short since the model wrote it. */
  readonly ref: string
}

/** The number of the corrections of each kind, and the first few of them: what the log and a refusal say, never the whole answer. */
export interface CorrectionSummary {
  readonly counts: Readonly<Record<string, number>>
  readonly first: readonly string[]
}

const REF_LENGTH = 20
const NAMED = 5
/** An answer is refused when more than one in this many of the items it was asked about is left with nothing said of it. */
const UNANSWERED_ONE_IN = 5

export function correctionOf<Kind extends string>(kind: Kind, ref: string): Correction<Kind> {
  return { kind, ref: ref.slice(0, REF_LENGTH) }
}

export function summaryOfCorrections(corrections: readonly Correction[]): CorrectionSummary {
  const counts: Record<string, number> = {}
  for (const { kind } of corrections) {
    counts[kind] = (counts[kind] ?? 0) + 1
  }
  return { counts, first: corrections.slice(0, NAMED).map(({ kind, ref }) => `${kind} ${ref}`) }
}

/**
 * Why an answer is refused: more than a fifth of the `total` items has nothing said of it (`what` says how that is told); undefined for an
 * answer that is used with its corrections.
 */
export function refusalOf(
  what: string,
  unanswered: number,
  total: number,
  corrections: readonly Correction[]
): string | undefined {
  if (unanswered * UNANSWERED_ONE_IN <= total) {
    return undefined
  }
  const { counts, first } = summaryOfCorrections(corrections)
  const kinds = Object.entries(counts).map(([kind, count]) => `${kind} ${String(count)}`)
  return `${String(unanswered)} of ${String(total)} ${what} (${kinds.join(', ')}; first: ${first.join(', ')})`
}
