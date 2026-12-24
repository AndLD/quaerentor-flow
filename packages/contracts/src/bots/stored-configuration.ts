import { type BotConfiguration, botConfigurationSchema } from './bot-configuration.js'

/**
 * How a configuration that the store holds is read (I-179). What a user sends stays strict: a field this version does not know refuses
 * the request. A row of the store may hold such a field, because a newer version of the service saved it and the service went back; so
 * reading leaves that field out and says which one it was. A value that this version does not know (a language, an ending among the
 * blocked sites), a missing field or a refused rule leaves the row unreadable: nothing is guessed, and nothing overwrites it.
 */
export type StoredConfigurationReading =
  | { readonly readable: true; readonly configuration: BotConfiguration; readonly ignored: readonly string[] }
  | { readonly readable: false; readonly problems: readonly string[] }

/** One pass takes out every field named at once; the second makes sure that a refinement that waited for them is passed too. */
const PASSES = 2
/** The longest list of problems or ignored fields that a reading keeps, for a log line. */
const MOST_NAMED = 10

type Path = readonly PropertyKey[]

const nameOf = (path: Path): string => path.map(String).join('.') || '(root)'

function without(value: unknown, path: Path, keys: readonly string[]): unknown {
  const [head, ...rest] = path
  if (head === undefined) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
  }
  if (Array.isArray(value) && typeof head === 'number') {
    return value.map((each: unknown, index) => (index === head ? without(each, rest, keys) : each))
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, key === String(head) ? without(each, rest, keys) : each])
    )
  }
  return value
}

/** Reads a stored configuration by the rule above, and never throws. */
export function readStoredConfiguration(stored: unknown): StoredConfigurationReading {
  let value = stored
  const ignored: string[] = []
  for (let pass = 0; ; pass += 1) {
    const parsed = botConfigurationSchema.safeParse(value)
    if (parsed.success) return { readable: true, configuration: parsed.data, ignored: ignored.slice(0, MOST_NAMED) }
    const unknown = parsed.error.issues.flatMap((issue) => (issue.code === 'unrecognized_keys' ? [issue] : []))
    // What is left to name once the unknown fields are out is the whole trouble of the row
    if (unknown.length === 0 || pass >= PASSES) {
      const problems = parsed.error.issues.map((issue) => `${nameOf(issue.path)}: ${issue.message}`)
      return { readable: false, problems: problems.slice(0, MOST_NAMED) }
    }
    for (const { path, keys } of unknown) {
      value = without(value, path, keys)
      ignored.push(...keys.map((key) => nameOf([...path, key])))
    }
  }
}
