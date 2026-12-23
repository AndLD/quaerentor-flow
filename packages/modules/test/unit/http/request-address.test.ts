import { z } from 'zod'
import {
  addressOf,
  type AddressedRequest,
  PROXIES_IN_FRONT,
  proxyTrustEnvironment,
  proxyTrustOf,
  type ProxyTrust
} from '../../../src/http/index.js'

const schema = z.object(proxyTrustEnvironment)
const trustOf = (environment: Record<string, string> = {}): ProxyTrust => proxyTrustOf(schema.parse(environment))
const requestOf = (forwarded: string | string[] | undefined, remoteAddress: string | undefined): AddressedRequest => ({
  headers: { 'x-forwarded-for': forwarded },
  socket: { remoteAddress }
})

describe('the address of a request (I-161)', () => {
  it('is the last forwarded entry behind one edge proxy, whatever the client put before it', () => {
    expect(addressOf(requestOf('198.51.100.9, 203.0.113.7', '172.18.0.2'))).toBe('203.0.113.7')
    expect(addressOf(requestOf(['198.51.100.9', '203.0.113.7'], '172.18.0.2'))).toBe('203.0.113.7')
    expect(addressOf(requestOf('203.0.113.7', '::ffff:172.18.0.2'))).toBe('203.0.113.7')
    expect(addressOf(requestOf('203.0.113.7', '127.0.0.1'), PROXIES_IN_FRONT)).toBe('203.0.113.7')
  })

  it('is the connections own when the request carries no forwarded address', () => {
    expect(addressOf(requestOf(undefined, '172.18.0.2'))).toBe('172.18.0.2')
    expect(addressOf(requestOf('', '172.18.0.2'))).toBe('172.18.0.2')
    expect(addressOf(requestOf(' , ', '172.18.0.2'))).toBe('172.18.0.2')
    expect(addressOf(requestOf('', undefined))).toBeUndefined()
  })

  it('is the connections own when it comes from no trusted proxy, a forged header being the sender’s word', () => {
    expect(addressOf(requestOf('203.0.113.7', '198.51.100.20'))).toBe('198.51.100.20')
    expect(addressOf(requestOf('1.1.1.1, 2.2.2.2', '2001:db8::5'))).toBe('2001:db8::5')
    expect(addressOf(requestOf('203.0.113.7', undefined))).toBeUndefined()
  })

  it('skips the address a CDN gave to the proxy when two proxies are in front, and cannot be led by what the client put first', () => {
    const behindCdn = trustOf({ API_PROXY_HOPS: '2' })

    // The CDN saw 203.0.113.7 and told it to the edge proxy, which added the CDN's own address
    expect(addressOf(requestOf('203.0.113.7, 198.51.100.30', '172.18.0.2'), behindCdn)).toBe('203.0.113.7')
    expect(addressOf(requestOf('9.9.9.9, 203.0.113.7, 198.51.100.30', '172.18.0.2'), behindCdn)).toBe('203.0.113.7')
    // With one hop told, the same request would put every user under the CDN
    expect(addressOf(requestOf('203.0.113.7, 198.51.100.30', '172.18.0.2'))).toBe('198.51.100.30')
  })

  it('takes the first entry of a header that is shorter than the hops told', () => {
    expect(addressOf(requestOf('203.0.113.7', '172.18.0.2'), trustOf({ API_PROXY_HOPS: '3' }))).toBe('203.0.113.7')
  })

  it('takes the connections own address when the entry is no address', () => {
    expect(addressOf(requestOf('not-an-address', '172.18.0.2'))).toBe('172.18.0.2')
    expect(addressOf(requestOf('203.0.113.7, <script>', '172.18.0.2'))).toBe('172.18.0.2')
  })

  it('trusts the proxies the deployment names and no other', () => {
    const named = trustOf({ API_TRUSTED_PROXIES: '198.51.100.0/24, 2001:db8::7' })

    expect(addressOf(requestOf('203.0.113.7', '198.51.100.20'), named)).toBe('203.0.113.7')
    expect(addressOf(requestOf('203.0.113.7', '2001:db8::7'), named)).toBe('203.0.113.7')
    expect(addressOf(requestOf('203.0.113.7', '172.18.0.2'), named)).toBe('172.18.0.2')
    expect(addressOf(requestOf('203.0.113.7', '198.51.101.20'), named)).toBe('198.51.101.20')
  })

  it('trusts none when the deployment names none', () => {
    expect(addressOf(requestOf('203.0.113.7', '172.18.0.2'), trustOf({ API_TRUSTED_PROXIES: 'none' }))).toBe(
      '172.18.0.2'
    )
  })
})

describe('the settings of the proxies in front of the API (I-161)', () => {
  it('are one edge proxy in the private network or on the machine when the deployment sets none', () => {
    const trust = trustOf()

    expect(trust.hops).toBe(1)
    for (const own of [
      '127.0.0.1',
      '::1',
      '10.1.2.3',
      '172.16.0.9',
      '172.31.255.1',
      '192.168.1.5',
      'fd12::1',
      '::ffff:10.0.0.2'
    ]) {
      expect(trust.trusts(own)).toBe(true)
    }
    for (const other of ['8.8.8.8', '172.32.0.1', '2001:db8::1', '::ffff:8.8.8.8', 'proxy', '']) {
      expect(trust.trusts(other)).toBe(false)
    }
  })

  it.each([
    ['API_PROXY_HOPS', '0'],
    ['API_PROXY_HOPS', '11'],
    ['API_PROXY_HOPS', 'two'],
    ['API_TRUSTED_PROXIES', 'edge'],
    ['API_TRUSTED_PROXIES', 'constructor'],
    ['API_TRUSTED_PROXIES', '10.0.0.0/33'],
    ['API_TRUSTED_PROXIES', '10.0.0.0/8/8'],
    ['API_TRUSTED_PROXIES', 'private,300.1.1.1']
  ])('refuse %s=%j', (name, value) => {
    expect(schema.safeParse({ [name]: value }).success).toBe(false)
  })
})
