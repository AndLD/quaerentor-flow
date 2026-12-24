import { API_ROUTES, buildOpenApiDocument } from '@quaerentor/contracts'
import { testServices } from '../support/services.js'
import { createApp } from '../../src/create-app.js'

describe('the contract with the web app', () => {
  it("publishes the document that the web's client is generated from", async () => {
    const app = await createApp({ logger: false }, testServices())
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/openapi.json`)
    const published = await response.json()
    await app.close()

    // The web's typecheck, lint and build make the client's types from this very document (apps/web/scripts/generate-api-client.mjs)
    expect(published).toEqual(JSON.parse(JSON.stringify(buildOpenApiDocument(Object.values(API_ROUTES)))))
  })
})
