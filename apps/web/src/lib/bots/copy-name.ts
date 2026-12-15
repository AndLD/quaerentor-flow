/** The longest name of a bot, as the API takes it. */
const NAME_MAX = 100

/** The name of a copy: the original's name in the language's pattern, with the original's name cut short enough for the whole to fit. */
export function copyNameOf(name: string, pattern: (name: string) => string): string {
  const overflow = pattern(name).length - NAME_MAX
  return overflow > 0 ? pattern(name.slice(0, Math.max(1, name.length - overflow)).trimEnd()) : pattern(name)
}
