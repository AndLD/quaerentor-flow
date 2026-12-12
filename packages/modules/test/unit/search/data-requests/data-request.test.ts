import { domainsOf, hostOf, isForbiddenAddress } from '../../../../src/search/domain/data-request.js'

describe('the guard of the addresses of a data request', () => {
  it.each([
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '127.255.0.9',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fe80::1',
    'fe80::1%eth0',
    'fc00::1',
    'fd12:3456::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:a9fe:a9fe',
    '64:ff9b::7f00:1',
    'localhost',
    '1.2.3',
    '256.1.1.1',
    '1::2::3'
  ])('refuses %s', (address) => {
    expect(isForbiddenAddress(address)).toBe(true)
  })

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '172.32.0.1',
    '100.128.0.1',
    '2a00:1450:4001:81c::200e',
    '::ffff:8.8.8.8',
    '2001:4860::8888'
  ])('lets %s through', (address) => {
    expect(isForbiddenAddress(address)).toBe(false)
  })

  it('reads a host as the block list does, and gives it with every domain above it', () => {
    expect(hostOf(new URL('https://API.Example.com./x'))).toBe('api.example.com')
    expect(hostOf(new URL('https://[::1]/'))).toBe('::1')
    expect(domainsOf('a.b.example.com')).toEqual(['a.b.example.com', 'b.example.com', 'example.com', 'com'])
  })
})
