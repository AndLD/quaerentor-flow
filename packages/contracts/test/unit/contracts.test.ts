import { z } from 'zod'
import {
  PERMISSIONS,
  roleInputSchema,
  API_PREFIX,
  API_ROUTES,
  apiErrorSchema,
  buildOpenApiDocument,
  signInMethodsSchema
} from '../../src/index.js'

describe('the contracts', () => {
  it('keeps the API under /api, as the edge routes it', () => {
    expect(API_PREFIX).toBe('api')
  })

  it('knows the one shape of an error', () => {
    expect(apiErrorSchema.safeParse({ code: 'not_found', message: 'No such route' }).success).toBe(true)
    expect(apiErrorSchema.safeParse({ code: 'other', message: '' }).success).toBe(false)
  })

  it('describes its routes in an OpenAPI document, with the body of a request where there is one', () => {
    const route = {
      method: 'post',
      path: '/things',
      operationId: 'makeThing',
      summary: 'Make a thing',
      body: z.object({ name: z.string() }),
      response: z.object({ id: z.string() })
    } as const

    const document = buildOpenApiDocument([API_ROUTES.health, route, { ...route, method: 'put' }])

    expect(document.servers).toEqual([{ url: '/api' }])
    expect(Object.keys(document.paths)).toEqual(['/health', '/things'])
    expect(Object.keys(document.paths['/things'] ?? {})).toEqual(['post', 'put'])
    expect(document.paths['/things']?.['post']).toHaveProperty('requestBody.content.application/json.schema')
    expect(document.paths['/health']?.['get']).not.toHaveProperty('requestBody')
  })

  it('describes the answer of a file by its media type, not as JSON', () => {
    const document = buildOpenApiDocument([API_ROUTES.getAvatarFile])
    const get = document.paths['/files/avatars/{name}']?.['get'] as { responses: Record<string, { content: object }> }

    expect(get.responses['200']?.content).toEqual({
      'image/jpeg': { schema: { type: 'string', format: 'binary' } }
    })
    expect(get.responses['default']?.content).toHaveProperty('application/json')
  })

  it('describes a route that sends the browser on as a 302, with no content', () => {
    const document = buildOpenApiDocument([API_ROUTES.startGoogleSignIn])
    const get = document.paths['/session/google']?.['get'] as { responses: Record<string, object> }

    expect(Object.keys(get.responses)).toEqual(['302', 'default'])
    expect(get.responses['302']).not.toHaveProperty('content')
  })

  it('tells which ways of signing in an environment has', () => {
    expect(signInMethodsSchema.parse({ google: false })).toEqual({ google: false })
    expect(signInMethodsSchema.safeParse({}).success).toBe(false)
  })
})

describe('the roles of the admin area', () => {
  it('take each permission of the catalog once, and no name it does not have', () => {
    expect(roleInputSchema.safeParse({ name: ' support ', permissions: ['users.view'] })).toMatchObject({
      success: true,
      data: { name: 'support' }
    })
    expect(roleInputSchema.safeParse({ name: 'x', permissions: ['users.view', 'users.view'] }).success).toBe(false)
    expect(roleInputSchema.safeParse({ name: 'x', permissions: ['users.everything'] }).success).toBe(false)
    expect(roleInputSchema.safeParse({ name: '', permissions: [] }).success).toBe(false)
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length)
  })
})
