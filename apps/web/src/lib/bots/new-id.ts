const ID_BYTES = 4

/** A new id for a part of a bot's configuration, such as `topic-1f0c9a3e`: random, so that what is added never takes the id of what was removed. */
export function newIdOf(prefix: string): string {
  const bytes = [...crypto.getRandomValues(new Uint8Array(ID_BYTES))]
  return `${prefix}-${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`
}
