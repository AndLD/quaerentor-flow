import { isIPv6 } from 'node:net'

const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i

/**
 * The address that is counted: an IPv4 address as it is (also when it comes mapped in an IPv6 one, as a socket gives it), and an IPv6 one by its
 * /64 network, the smallest block that one subscriber holds, so that a client does not get a new address by changing the end of its own.
 */
export function limitedAddress(address: string): string {
  const trimmed = address.trim().toLowerCase()
  const mapped = MAPPED_IPV4.exec(trimmed)
  if (mapped?.[1] !== undefined) return mapped[1]
  if (!isIPv6(trimmed)) return trimmed
  const [head = '', tail] = trimmed.split('::')
  const first = head === '' ? [] : head.split(':')
  const last = tail === undefined || tail === '' ? [] : tail.split(':')
  const groups =
    tail === undefined ? first : [...first, ...Array<string>(8 - first.length - last.length).fill('0'), ...last]
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}
