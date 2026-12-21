/**
 * A sealed record with another first character after its header: every bit of it is of the sealed bytes. Characters written over the end of
 * a record can leave it as it was (its last one carries spare bits), and the record then opens now and then (I-117).
 */
export const changedRecord = (record: string): string => {
  const at = record.lastIndexOf('.') + 1
  return `${record.slice(0, at)}${record[at] === 'A' ? 'B' : 'A'}${record.slice(at + 1)}`
}
