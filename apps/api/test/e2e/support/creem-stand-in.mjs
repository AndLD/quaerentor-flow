// A stand-in of one of Creem's stores for the end-to-end specs (task 17.15): the stub of the API's own tests (`creem-stub.ts`, whose shapes are
// those of Creem's documentation and NOT RECORDED) served over HTTP, with a page of its own in place of the gateway's checkout. That page has no
// field of a card: a press on "Pay" makes the stub pay the checkout, sends the signed event to the API's route of that store, and sends the
// buyer back where the checkout said. No spec reaches Creem itself.
import { createServer } from 'node:http'
import { CreemStub } from '../../../../../packages/modules/test/support/creem-stub.ts'

/** The text of a request's body. */
async function bodyOf(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const escape = (text) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

/**
 * Starts a stand-in of a store: `mode` is `test` or `live`, `secret` the secret its events are signed with, `webhookUrl` the API's route of that
 * store, and `answerOf` what may change an answer of the API before it is sent (the prices of the catalog, task 17.7). Answers its address, its stub
 * and how to stop it.
 */
export async function startCreemStandIn({
  port,
  mode,
  secret,
  webhookUrl,
  answerOf = (_path, text) => Promise.resolve(text)
}) {
  const stub = new CreemStub(secret, () => new Date(), mode)
  const origin = `http://127.0.0.1:${String(port)}`
  /** Where the buyer of each checkout goes back to, by the stub's id of the checkout. */
  const returns = new Map()
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', origin)
    const page = /^\/checkout\/([^/]+)(\/pay)?$/.exec(url.pathname)
    if (page !== null && request.method === 'GET' && page[2] === undefined) {
      const id = escape(decodeURIComponent(page[1] ?? ''))
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(
        `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Creem stand-in (${mode})</title></head>` +
          `<body><h1>Creem stand-in: ${mode} checkout</h1><p>No card is asked here.</p>` +
          `<form method="post" action="/checkout/${id}/pay"><button type="submit">Pay</button></form></body></html>`
      )
      return
    }
    if (page !== null && request.method === 'POST' && page[2] === '/pay') {
      const id = decodeURIComponent(page[1] ?? '')
      const delivery = stub.pay(id)
      fetch(webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...delivery.headers },
        body: delivery.body
      })
        .then((answer) => {
          if (!answer.ok) throw new Error(`the API answered ${String(answer.status)}`)
          response.writeHead(303, { location: returns.get(id) ?? '/' })
          response.end()
        })
        .catch((error) => {
          response.writeHead(502, { 'content-type': 'text/plain' })
          response.end(`The event was not taken: ${String(error)}`)
        })
      return
    }
    bodyOf(request)
      .then(async (text) => {
        const answer = await stub.send(url.href, {
          method: request.method,
          headers: { 'x-api-key': String(request.headers['x-api-key'] ?? '') },
          ...(text !== '' && { body: text })
        })
        let body = await answerOf(`${url.pathname}${url.search}`, await answer.text())
        // The checkout's page is the stand-in's own, and the buyer goes back where the checkout said
        if (request.method === 'POST' && url.pathname === '/v1/checkouts' && answer.ok) {
          const made = JSON.parse(body)
          returns.set(made.id, JSON.parse(text).success_url)
          body = JSON.stringify({ ...made, checkout_url: `${origin}/checkout/${encodeURIComponent(made.id)}` })
        }
        response.writeHead(answer.status, { 'content-type': 'application/json' })
        response.end(body)
      })
      .catch((error) => {
        response.writeHead(500, { 'content-type': 'text/plain' })
        response.end(String(error))
      })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return { url: origin, stub, stop: () => new Promise((resolve) => server.close(resolve)) }
}
