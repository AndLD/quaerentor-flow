// Creem's API on this machine for the specs of billing (task 17.7). The adapter speaks to Creem's own address, which the specs must never reach, so
// this is loaded into the API's process of the specs only: the calls to Creem's test store are sent to the stand-in of its API that the backend runs
// (`creem-stub.ts` of the modules' tests, whose every shape is from the documentation and not recorded). Every other address stays as deployed. With the
// key of the real test store in the environment (the owner's machine) nothing here is set and the calls go out as they are.
const PORT = process.env.E2E_CREEM_PORT ?? ''
const CREEM_TEST_HOST = 'test-api.creem.io'

if (PORT !== '') {
  const real = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    if (url.hostname !== CREEM_TEST_HOST) return real(input, init)
    return real(`http://127.0.0.1:${PORT}${url.pathname}${url.search}`, init)
  }
}
