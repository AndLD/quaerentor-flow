// An outside API on this machine for the specs of the editor of the requests. The guards refuse a local address and plain HTTP, as they
// must, so the specs load this into the API's process alone: the requests to one host that no DNS knows are answered by a local server.
// Every other guard, and every other host, stays as deployed.
import { createServer } from 'node:http'
import { HttpsGuardedFetcher } from '@quaerentor/modules/search'

const HOST = 'data.e2e.test'

const server = createServer((request, response) => {
  response
    .writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ rate: 41.5, key: request.headers['x-api-key'] ?? null }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
server.unref()

const send = HttpsGuardedFetcher.prototype.send
HttpsGuardedFetcher.prototype.send = async function (step) {
  if (step.url.hostname !== HOST) return send.call(this, step)
  const local = `http://127.0.0.1:${String(server.address().port)}${step.url.pathname}${step.url.search}`
  const response = await fetch(local, { headers: step.headers, signal: step.signal })
  return { status: response.status, contentType: 'application/json', body: await response.text() }
}
