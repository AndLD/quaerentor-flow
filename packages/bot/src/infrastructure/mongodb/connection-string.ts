/**
 * The options a driver before 7 accepted and ignored, which driver 7 refuses as unknown (I-38): a connection string that holds one would
 * otherwise stop the start.
 */
const IGNORED_OPTION = /^(useNewUrlParser|useUnifiedTopology)(=|$)/i

/** The scheme and the credentials of a connection string, as the driver reads them: a `?` inside a password starts no option. */
const CREDENTIALS = /^[^/]+:\/\/(?:[^:@]*(?::[^@]*)?@)?/

/** The connection string without the options the driver no longer takes; one that holds none of them is given back as it is. */
export function withoutIgnoredOptions(uri: string): string {
  const question = uri.indexOf('?', CREDENTIALS.exec(uri)?.[0].length)
  if (question === -1) {
    return uri
  }
  const address = uri.slice(0, question)
  const options = uri.slice(question + 1).split('&')
  const kept = options.filter((option) => !IGNORED_OPTION.test(option))
  if (kept.length === options.length) {
    return uri
  }
  return kept.length === 0 ? address : `${address}?${kept.join('&')}`
}
