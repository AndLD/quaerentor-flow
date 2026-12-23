/** @jest-environment node */
import { CONSENT_COOKIE, consentCookie, parseConsent } from '../../src/lib/analytics/consent'
import { isMeasuredPath } from '../../src/lib/analytics/events'
import { readUmami, UMAMI_CLOUD_SCRIPT_URL, umamiDashboardUrl } from '../../src/lib/analytics/umami'
import { readWebEnvironment } from '../../src/environment'

const mockConnection = jest.fn<Promise<void>, []>()

jest.mock('next/server', () => ({ connection: () => mockConnection() }))

const SITE = '0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c'
const SCRIPT = 'https://analytics.example.test/script.js'

describe('the visitor’s choice of cookies (task 14.12)', () => {
  it.each([true, false])('is kept and read back with analytics %p', (analytics) => {
    const cookie = consentCookie({ analytics }, true)
    const value = cookie.slice(`${CONSENT_COOKIE}=`.length, cookie.indexOf(';'))

    expect(parseConsent(value)).toEqual({ analytics })
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Secure')
    expect(consentCookie({ analytics }, false)).not.toContain('Secure')
  })

  it.each([
    undefined,
    '',
    'nonsense',
    encodeURIComponent('null'),
    encodeURIComponent('{"v":1}'),
    encodeURIComponent('{"v":1,"analytics":"yes"}'),
    // A choice of another version of the notice is asked again
    encodeURIComponent('{"v":0,"analytics":true}')
  ])('is not a choice when the cookie holds %p', (raw) => {
    expect(parseConsent(raw)).toBeNull()
  })
})

describe('the measured pages (task 14.12)', () => {
  it.each(['/uk', '/en', '/en/terms', '/uk/privacy', '/en/sign-up', '/en/confirm-email', '/en/sign-in', '/en/waiting'])(
    'include the public page %s',
    (path) => {
      expect(isMeasuredPath(path)).toBe(true)
    }
  )

  it.each(['/en/app', '/uk/app/bots', '/en/app/settings/security', '/en/admin', '/uk/admin/users'])(
    'leave out the cabinet and the admin area at %s',
    (path) => {
      expect(isMeasuredPath(path)).toBe(false)
    }
  )

  it.each(['', '/'])('include the address %p, which has no language', (path) => {
    expect(isMeasuredPath(path)).toBe(true)
  })

  it('does not take a public page that only starts like an area for one', () => {
    expect(isMeasuredPath('/en/application')).toBe(true)
    expect(isMeasuredPath('/en/administrators')).toBe(true)
  })
})

describe('Umami’s settings (task 14.12)', () => {
  const saved = { script: process.env['UMAMI_SCRIPT_URL'], site: process.env['UMAMI_WEBSITE_ID'] }

  beforeEach(() => {
    mockConnection.mockResolvedValue(undefined)
  })

  afterEach(() => {
    if (saved.script === undefined) delete process.env['UMAMI_SCRIPT_URL']
    else process.env['UMAMI_SCRIPT_URL'] = saved.script
    if (saved.site === undefined) delete process.env['UMAMI_WEBSITE_ID']
    else process.env['UMAMI_WEBSITE_ID'] = saved.site
  })

  it('are read at the request, after the page has been made dynamic', async () => {
    process.env['UMAMI_SCRIPT_URL'] = SCRIPT
    process.env['UMAMI_WEBSITE_ID'] = SITE

    await expect(readUmami()).resolves.toEqual({ scriptUrl: SCRIPT, websiteId: SITE })
    expect(mockConnection).toHaveBeenCalledTimes(1)
  })

  it('are the site with the script of Umami’s cloud while only the id is set (I-162)', async () => {
    delete process.env['UMAMI_SCRIPT_URL']
    process.env['UMAMI_WEBSITE_ID'] = SITE

    await expect(readUmami()).resolves.toEqual({ scriptUrl: UMAMI_CLOUD_SCRIPT_URL, websiteId: SITE })
    expect(UMAMI_CLOUD_SCRIPT_URL).toBe('https://cloud.umami.is/script.js')
  })

  it('are nothing while neither is set', async () => {
    delete process.env['UMAMI_SCRIPT_URL']
    process.env['UMAMI_WEBSITE_ID'] = ''

    await expect(readUmami()).resolves.toBeNull()
  })

  it('are refused by their names when the script has no id, or one is not valid', () => {
    expect(readWebEnvironment({ UMAMI_SCRIPT_URL: SCRIPT, UMAMI_WEBSITE_ID: SITE })).toMatchObject({
      UMAMI_SCRIPT_URL: SCRIPT,
      UMAMI_WEBSITE_ID: SITE
    })
    expect(readWebEnvironment({ UMAMI_WEBSITE_ID: SITE })).toMatchObject({ UMAMI_WEBSITE_ID: SITE })
    expect(readWebEnvironment({ UMAMI_WEBSITE_ID: SITE }).UMAMI_SCRIPT_URL).toBeUndefined()
    expect(readWebEnvironment({}).UMAMI_WEBSITE_ID).toBeUndefined()
    expect(() => readWebEnvironment({ UMAMI_SCRIPT_URL: SCRIPT })).toThrow('UMAMI_SCRIPT_URL')
    expect(() =>
      readWebEnvironment({ UMAMI_SCRIPT_URL: 'http://analytics.example.test/script.js', UMAMI_WEBSITE_ID: SITE })
    ).toThrow('UMAMI_SCRIPT_URL')
    expect(() => readWebEnvironment({ UMAMI_SCRIPT_URL: SCRIPT, UMAMI_WEBSITE_ID: 'site' })).toThrow('UMAMI_WEBSITE_ID')
  })

  it('give the page of the statistics at the script’s own address', () => {
    expect(umamiDashboardUrl({ scriptUrl: SCRIPT, websiteId: SITE })).toBe(
      `https://analytics.example.test/websites/${SITE}`
    )
  })
})
