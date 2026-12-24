/**
 * The languages a browser asks for, with Russian read as Ukrainian: a browser set to Russian opens the website in Ukrainian, with the switch of
 * the language in sight, because the law on the state language asks that the website opens in Ukrainian for people in Ukraine (I-91). Russian
 * opens by the person's own choice only: the switch, the settings or an address with `/ru`.
 */
export function withoutRussianPreference(headers: Headers): Headers {
  const asked = headers.get('accept-language')
  if (asked === null) return headers
  const read = asked.replace(/(^|,)(\s*)ru(?=$|[-;,\s])/gi, '$1$2uk')
  if (read === asked) return headers
  const changed = new Headers(headers)
  changed.set('accept-language', read)
  return changed
}
