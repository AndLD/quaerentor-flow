// The gate of a new server (egress-gate.sh): against stub servers on this machine, with the pause off. No key is used or printed.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)
const script = fileURLToPath(new URL('./egress-gate.sh', import.meta.url))

describe('egress-gate.sh of a new server', () => {
  let server
  let base
  let refuseNews = 0
  let asked = []

  before(async () => {
    server = createServer((request, response) => {
      asked.push(request.url)
      const path = new URL(request.url, 'http://x').pathname
      if (path === '/rss/search') {
        if (refuseNews > 0) {
          refuseNews--
          response.writeHead(429).end('Too many requests')
        } else {
          response
            .writeHead(200, { 'content-type': 'application/rss+xml' })
            .end('<rss version="2.0"><channel></channel></rss>')
        }
      } else if (path.startsWith('/bot')) {
        response.writeHead(401).end('{"ok":false,"error_code":401}')
      } else if (path === '/v1beta/models') {
        response.writeHead(403).end('{"error":{"code":403}}')
      } else if (path === '/feed-down') {
        response.writeHead(500).end('')
      } else {
        response.writeHead(200).end('<rss></rss>')
      }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${server.address().port}`
  })

  after(() => server.close())

  const gate = (env = {}, args = []) =>
    run('sh', [script, ...args], {
      env: {
        PATH: process.env.PATH,
        GATE_PAUSE_SECONDS: '0',
        GATE_GOOGLE_NEWS_URL: `${base}/rss/search`,
        GATE_TELEGRAM_URL: `${base}/bot0:gate/getMe`,
        GATE_GEMINI_URL: `${base}/v1beta/models`,
        GATE_TAVILY_URL: `${base}/`,
        ...env
      }
    }).then(
      ({ stdout }) => ({ code: 0, stdout }),
      (error) => ({ code: error.code, stdout: error.stdout, stderr: error.stderr })
    )

  it('is open when the searches are answered and the three APIs are reached, with the keys refused', async () => {
    asked = []
    const { code, stdout } = await gate()
    assert.equal(code, 0, stdout)
    assert.match(stdout, /GATE OPEN/)
    assert.equal(asked.filter((url) => url.startsWith('/rss/search')).length, 5)
    assert.ok(
      asked.some((url) => url.includes('hl=uk') && /ceid=UA(%3[Aa]|:)uk/.test(url)),
      'the search is the kind a bot makes'
    )
  })

  it('stays open when one search of five is refused, and closes at two', async () => {
    refuseNews = 1
    assert.equal((await gate()).code, 0)
    refuseNews = 2
    const { code, stdout } = await gate()
    assert.equal(code, 1)
    assert.match(stdout, /GATE CLOSED: Google News refused 2 of 5/)
    refuseNews = 0
  })

  it('closes when Telegram, Gemini or Tavily is not reached', async () => {
    for (const name of ['TELEGRAM', 'GEMINI', 'TAVILY']) {
      const { code, stdout } = await gate({ [`GATE_${name}_URL`]: 'http://127.0.0.1:1/' })
      assert.equal(code, 1, name)
      assert.match(stdout, new RegExp(`${name.toLowerCase()} not reached`))
    }
  })

  it('reports the feeds by their host alone, and never gates on them', async () => {
    const feeds = [`${base}/ok?token=SECRET-VALUE`, `${base}/feed-down`].join('\n')
    const { code, stdout } = await gate({}, ['--feeds-b64', Buffer.from(feeds).toString('base64')])
    assert.equal(code, 0, stdout)
    assert.match(stdout, /feed 127\.0\.0\.1:\d+: ok/)
    assert.match(stdout, /feed 127\.0\.0\.1:\d+: FAILED \(HTTP 500/)
    assert.match(stdout, /feeds: 1 of 2 answered/)
    assert.doesNotMatch(stdout, /SECRET-VALUE|token/)
  })

  it('refuses a wrong use', async () => {
    assert.equal((await gate({}, ['--surprise'])).code, 2)
    assert.equal((await gate({ GATE_SEARCHES: 'many' })).code, 2)
  })
})
