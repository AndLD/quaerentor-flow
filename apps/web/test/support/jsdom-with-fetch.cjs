// The environment of the component tests: jsdom has no `fetch`, so the client of the API gets Node's own, and a test replaces `fetch` as it
// needs. A request made of a relative address (`/api/...`) is read against the page, as a browser reads it.
const { TestEnvironment } = require('jest-environment-jsdom')

module.exports = class JsdomWithFetch extends TestEnvironment {
  constructor(config, context) {
    super(config, context)
    const page = () => this.global.location.href
    class PageRequest extends Request {
      constructor(input, init) {
        super(typeof input === 'string' ? new URL(input, page()).href : input, init)
      }
    }
    Object.assign(this.global, { fetch, Request: PageRequest, Response, Headers })
  }
}
