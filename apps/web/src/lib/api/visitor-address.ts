import { headers } from 'next/headers'

/**
 * The header that tells the API which address a page is made for (I-198). The web application asks the API itself, so the API would see the
 * web's address for every visitor: the `X-Forwarded-For` that the edge proxy wrote for the visitor's own request is passed on as it is, and the
 * API reads it only on a connection from a trusted proxy, and takes only the entries that the proxies wrote (I-161). What a visitor sends in
 * that header never counts, since the edge proxy replaces it with the address it saw. Nothing is added here, so no one chooses their own address.
 */
export async function visitorAddressHeaders(): Promise<Record<string, string>> {
  const forwarded = (await headers()).get('x-forwarded-for')
  return forwarded === null || forwarded === '' ? {} : { 'x-forwarded-for': forwarded }
}
