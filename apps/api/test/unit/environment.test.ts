import { readEnvironment } from '@quaerentor/kernel'
import { createFileStorage, createIdentity, signUpLimitsOf } from '@quaerentor/modules/accounts'
import { environmentSchema } from '../../src/environment.js'

describe("the API's environment", () => {
  it('needs the addresses of the store and the queue', () => {
    expect(() => readEnvironment(environmentSchema, {})).toThrow(/DATABASE_URL.*DIRECT_DATABASE_URL.*REDIS_URL/)
    expect(
      readEnvironment(environmentSchema, {
        DATABASE_URL: 'postgresql://a:b@c/d',
        DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
        REDIS_URL: 'redis://c'
      })
    ).toMatchObject({ API_PORT: 3001, LOG_LEVEL: 'info' })
  })

  it('reads the limits of the sign-up, 20 an address and 5 an email an hour unless the deployment sets others (I-153)', () => {
    const needed = {
      DATABASE_URL: 'postgresql://a:b@c/d',
      DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
      REDIS_URL: 'redis://c'
    }

    expect(signUpLimitsOf(readEnvironment(environmentSchema, needed))).toEqual({ perAddress: 20, perEmail: 5 })
    expect(
      signUpLimitsOf(
        readEnvironment(environmentSchema, {
          ...needed,
          SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR: '50',
          SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: '2'
        })
      )
    ).toEqual({ perAddress: 50, perEmail: 2 })
    expect(() => readEnvironment(environmentSchema, { ...needed, SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: '0' })).toThrow(
      /SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR/
    )
  })

  it('reads the proxies in front of it: one edge proxy in the private network unless the deployment tells of more (I-161)', () => {
    const needed = {
      DATABASE_URL: 'postgresql://a:b@c/d',
      DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
      REDIS_URL: 'redis://c'
    }

    expect(readEnvironment(environmentSchema, needed)).toMatchObject({
      API_TRUSTED_PROXIES: ['loopback', 'private'],
      API_PROXY_HOPS: 1
    })
    expect(
      readEnvironment(environmentSchema, { ...needed, API_TRUSTED_PROXIES: '192.0.2.0/24', API_PROXY_HOPS: '2' })
    ).toMatchObject({ API_TRUSTED_PROXIES: ['192.0.2.0/24'], API_PROXY_HOPS: 2 })
    // An empty value counts as missing, so it is the default and not "none": no proxy is told by `none`
    expect(readEnvironment(environmentSchema, { ...needed, API_TRUSTED_PROXIES: '' })).toMatchObject({
      API_TRUSTED_PROXIES: ['loopback', 'private']
    })
    expect(readEnvironment(environmentSchema, { ...needed, API_TRUSTED_PROXIES: 'none' })).toMatchObject({
      API_TRUSTED_PROXIES: ['none']
    })
    expect(() => readEnvironment(environmentSchema, { ...needed, API_PROXY_HOPS: '0' })).toThrow(/API_PROXY_HOPS/)
  })

  it('reads the operator of the legal pages from LEGAL_OPERATOR_NAME, LEGAL_CONTACT_EMAIL and the optional LEGAL_OPERATOR_ADDRESS (I-155)', () => {
    const needed = {
      DATABASE_URL: 'postgresql://a:b@c/d',
      DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
      REDIS_URL: 'redis://c'
    }
    expect(readEnvironment(environmentSchema, needed)).toMatchObject({
      LEGAL_OPERATOR_NAME: '',
      LEGAL_CONTACT_EMAIL: '',
      LEGAL_OPERATOR_ADDRESS: ''
    })
    expect(
      readEnvironment(environmentSchema, {
        ...needed,
        LEGAL_OPERATOR_NAME: 'Ann',
        LEGAL_CONTACT_EMAIL: 'a@example.test'
      })
    ).toMatchObject({ LEGAL_OPERATOR_NAME: 'Ann', LEGAL_CONTACT_EMAIL: 'a@example.test', LEGAL_OPERATOR_ADDRESS: '' })
  })

  it('reads the address of support from SUPPORT_EMAIL, trimmed, empty where it is not set (18.8)', () => {
    const needed = {
      DATABASE_URL: 'postgresql://a:b@c/d',
      DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
      REDIS_URL: 'redis://c'
    }
    expect(readEnvironment(environmentSchema, needed).SUPPORT_EMAIL).toBe('')
    expect(
      readEnvironment(environmentSchema, { ...needed, SUPPORT_EMAIL: ' support@example.test ' }).SUPPORT_EMAIL
    ).toBe('support@example.test')
  })
})

describe("the API's sign-in", () => {
  const needed = {
    DATABASE_URL: 'postgresql://a:b@c/d',
    DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
    REDIS_URL: 'redis://c'
  }

  it('is left out of an environment that sets none of it, whatever else is set', async () => {
    const { provider } = createIdentity(readEnvironment(environmentSchema, needed))

    await expect(provider.signIn('ann@example.com', 'password')).rejects.toThrow('gave no answer')
  })

  it('names what is missing of it, and nothing else', () => {
    const partly = readEnvironment(environmentSchema, { ...needed, COGNITO_CLIENT_ID: 'client', SESSIONS_KEY: 'key' })

    expect(() => createIdentity(partly)).toThrow(/valid: COGNITO_USER_POOL_ID: [^;]+; COGNITO_CLIENT_SECRET: [^;]+$/)
  })
})

describe("the API's secrets", () => {
  it('take a public key only: the API has no private key to open a token with (record 0008)', () => {
    const names = Object.keys(environmentSchema.shape)

    expect(names).toContain('SECRETS_PUBLIC_KEY')
    expect(names.filter((name) => /PRIVATE/.test(name))).toEqual([])
  })

  it('takes the user pool by its id, and names a wrong one without its value', () => {
    const pool = environmentSchema.pick({ COGNITO_USER_POOL_ID: true })

    expect(readEnvironment(pool, {})).toEqual({ COGNITO_USER_POOL_ID: '' })
    expect(readEnvironment(pool, { COGNITO_USER_POOL_ID: 'eu-central-1_AbC123' })).toBeDefined()
    expect(() => readEnvironment(pool, { COGNITO_USER_POOL_ID: 'a-name' })).toThrow(
      'COGNITO_USER_POOL_ID: <region>_<id>'
    )
  })
})

describe("the API's file storage", () => {
  const needed = {
    DATABASE_URL: 'postgresql://a:b@c/d',
    DIRECT_DATABASE_URL: 'postgresql://a:b@c/d',
    REDIS_URL: 'redis://c'
  }

  it('is left out of an environment that sets none of it, and keeps no file', async () => {
    const files = createFileStorage(readEnvironment(environmentSchema, needed))

    await expect(files.get('avatars/a.jpg')).rejects.toThrow('gave no answer')
  })

  it('names what is missing of it, and the address by its name only', () => {
    const partly = readEnvironment(environmentSchema, {
      ...needed,
      FILES_BUCKET: 'avatars',
      FILES_REGION: 'eu-milan-1'
    })

    expect(() => createFileStorage(partly)).toThrow(
      /FILES_ENDPOINT: [^;]+; FILES_ACCESS_KEY_ID: [^;]+; FILES_SECRET_ACCESS_KEY: /
    )
    expect(() => readEnvironment(environmentSchema, { ...needed, FILES_ENDPOINT: 'a bucket' })).toThrow(
      'FILES_ENDPOINT: an address'
    )
  })
})
