import { testServices } from '../support/services.js'
import { readFileSync } from 'node:fs'
import openapiTS, { astToString } from 'openapi-typescript'
import { createApp } from '../../src/create-app.js'

const CLIENT_TYPES = new URL('../../../web/src/lib/api/schema.gen.d.ts', import.meta.url)

describe('the contract with the web app', () => {
  it("has the web's client generated from the document the API publishes", async () => {
    const app = await createApp({ logger: false }, testServices())
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/openapi.json`)
    const document = (await response.json()) as Parameters<typeof openapiTS>[0]
    await app.close()

    // A difference means the client is stale: `npm run generate:api-client`
    expect(readFileSync(CLIENT_TYPES, 'utf8')).toContain(astToString(await openapiTS(document)))
  })
})
