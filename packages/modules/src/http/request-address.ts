/** What a request says of where it comes from. */
export interface AddressedRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  readonly socket: { readonly remoteAddress?: string | undefined }
}

/**
 * The network address of a request. The edge's proxy sets `X-Forwarded-For` to the address it took the request from, so its last entry is
 * that one, whatever a client sent before it; without a proxy the connection's own is taken.
 */
export function addressOf({ headers, socket }: AddressedRequest): string | undefined {
  const forwarded = [headers['x-forwarded-for']].flat().join(',')
  const last = forwarded.split(',').at(-1)?.trim()
  return last === undefined || last === '' ? socket.remoteAddress : last
}
