import { blockDomainSchema, blockedDomainOf } from '../../src/admin/data-requests.js'

describe('the domain of the block list', () => {
  it('is read from a name as it is typed or from an address, in lower case, without the final dot', () => {
    expect(blockedDomainOf('example.com')).toBe('example.com')
    expect(blockedDomainOf('  Sub.Example.COM. ')).toBe('sub.example.com')
    expect(blockedDomainOf('https://www.example.com:8443/a/b?c=d#e')).toBe('www.example.com')
    expect(blockedDomainOf('com')).toBe('com')
    expect(blockedDomainOf('1.2.3.4')).toBe('1.2.3.4')
    expect(blockedDomainOf('my_host.example.com')).toBe('my_host.example.com')
    expect(blockedDomainOf('-edge-.example')).toBe('-edge-.example')
    expect(blockedDomainOf('2606:4700::1111')).toBe('2606:4700::1111')
    expect(blockedDomainOf('https://[2606:4700::1111]:8443/x')).toBe('2606:4700::1111')
  })

  it('is kept in ASCII as the host of a request is read', () => {
    expect(blockedDomainOf('приклад.укр')).toBe('xn--80aikifvh.xn--j1amh')
  })

  it('is nothing for what is no domain name', () => {
    for (const text of ['', ' ', 'two words', 'http://', 'a..b', 'a b.example', 'a:b:zz', 'x@y.example']) {
      expect(blockedDomainOf(text)).toBeNull()
    }
    expect(blockedDomainOf(`${'a'.repeat(64)}.example`)).toBeNull()
    expect(blockedDomainOf(`${'a.'.repeat(130)}com`)).toBeNull()
  })

  it('is what the schema of a block takes and refuses', () => {
    expect(blockDomainSchema.safeParse({ domain: ' https://bad.example/ ' }).success).toBe(true)
    expect(blockDomainSchema.safeParse({ domain: 'not a domain' }).success).toBe(false)
    expect(blockDomainSchema.safeParse({ domain: '' }).success).toBe(false)
    expect(blockDomainSchema.safeParse({ domain: 'bad.example', extra: 1 }).success).toBe(false)
  })
})
