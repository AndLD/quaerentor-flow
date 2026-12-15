import { z } from 'zod'
import { apiErrorSchema } from './api-error.js'
import { API_PREFIX } from './prefix.js'
import type { ApiRoute, FileAnswer } from './routes.js'

export interface OpenApiDocument {
  readonly openapi: '3.1.0'
  readonly info: { readonly title: string; readonly version: string }
  readonly servers: readonly { readonly url: string }[]
  readonly paths: Record<string, Record<string, unknown>>
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> {
  const document: Record<string, unknown> = { ...z.toJSONSchema(schema, { io }) }
  delete document['$schema']
  return document
}

const content = (schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> => ({
  'application/json': { schema: jsonSchema(schema, io) }
})

/** The parameters of a path, `{name}` each. */
const pathParameters = (path: string): Record<string, unknown>[] =>
  [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } }))

const fileContent = ({ file }: FileAnswer): Record<string, unknown> => ({
  [file]: { schema: { type: 'string', format: 'binary' } }
})

function operation(route: ApiRoute): Record<string, unknown> {
  const parameters = pathParameters(route.path)
  return {
    operationId: route.operationId,
    ...(parameters.length > 0 && { parameters }),
    summary: route.summary,
    ...(route.body && { requestBody: { required: true, content: content(route.body, 'input') } }),
    responses: {
      '200': {
        description: 'Success',
        content: route.response instanceof z.ZodType ? content(route.response, 'output') : fileContent(route.response)
      },
      default: { description: 'Error', content: content(apiErrorSchema, 'output') }
    }
  }
}

/** The OpenAPI document of the API, made from the routes' schemas. */
export function buildOpenApiDocument(routes: readonly ApiRoute[]): OpenApiDocument {
  const paths: OpenApiDocument['paths'] = {}
  for (const route of routes) paths[route.path] = { ...paths[route.path], [route.method]: operation(route) }

  return {
    openapi: '3.1.0',
    info: { title: 'Quaerentor Flow API', version: '1' },
    servers: [{ url: `/${API_PREFIX}` }],
    paths
  }
}
