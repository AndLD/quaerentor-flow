/**
 * No key of the service can send another request of a test run: each is spent, refused or at its cap (record 0013). The adapters of the
 * providers let it pass as it is, so that the run fails with it and is not tried again.
 */
export class ServiceKeysExhausted extends Error {
  constructor(readonly provider: string) {
    super(`the service has no key of ${provider} with room left`)
    this.name = 'ServiceKeysExhausted'
  }
}
