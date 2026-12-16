import { SecretRefused, type SecretCipher } from '@quaerentor/kernel'

/** The cipher of a runner with no key pair configured: it serves the runs that need no secret, and refuses every one that does. */
export class MissingSecretKeys implements SecretCipher {
  encrypt(): string {
    throw new SecretRefused('no key pair of the secrets is configured')
  }

  decrypt(): string {
    throw new SecretRefused('no key pair of the secrets is configured')
  }

  keyIdOf(): string {
    return ''
  }
}
