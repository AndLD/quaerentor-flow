import { AdminSetUserMFAPreferenceCommand, UserNotFoundException } from '@aws-sdk/client-cognito-identity-provider'
import type { AdminIdentity } from '../application/admin-identity.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'

const RATE_LIMIT_ONLY: Refusals = new Map(RATE_LIMITS)

/** The pool's administrator's calls, signed with the key of the settings. */
export class CognitoAdminIdentity implements AdminIdentity {
  private readonly calls: CognitoCalls

  constructor(private readonly settings: CognitoSettings) {
    this.calls = new CognitoCalls(settings)
  }

  resetAuthenticator(subject: string): Promise<boolean> {
    return this.calls.ask(async () => {
      try {
        await this.calls.client.send(
          new AdminSetUserMFAPreferenceCommand({
            UserPoolId: this.settings.userPoolId,
            Username: subject,
            SoftwareTokenMfaSettings: { Enabled: false, PreferredMfa: false }
          })
        )
        return true
      } catch (error) {
        if (error instanceof UserNotFoundException) return false
        throw error
      }
    }, RATE_LIMIT_ONLY)
  }
}
