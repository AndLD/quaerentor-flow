import type { IdentityMethods, OwnIdentity } from '../../../src/accounts/application/own-identity.js'

/** What a signed-in person asks of their own account, written down; fails as the test says. */
export class FakeOwnIdentity implements OwnIdentity {
  /** The calls it took, in order: the name and the values (a password among them). */
  readonly calls: string[] = []
  /** The email the provider has after a confirmation. */
  confirmedEmail = 'new@example.com'
  /** How the provider signs the person in. */
  methods: IdentityMethods = { password: true, google: false, authenticator: false }
  /** What the next call fails with. */
  failure: Error | null = null

  setLanguage(accessToken: string, language: string): Promise<void> {
    return this.take(`setLanguage ${accessToken} ${language}`, undefined)
  }

  requestEmailChange(accessToken: string, email: string): Promise<void> {
    return this.take(`requestEmailChange ${accessToken} ${email}`, undefined)
  }

  confirmEmailChange(accessToken: string, code: string): Promise<string> {
    return this.take(`confirmEmailChange ${accessToken} ${code}`, this.confirmedEmail)
  }

  changePassword(accessToken: string, currentPassword: string, newPassword: string): Promise<void> {
    return this.take(`changePassword ${accessToken} ${currentPassword} ${newPassword}`, undefined)
  }

  methodsOf(accessToken: string): Promise<IdentityMethods> {
    return this.take(`methodsOf ${accessToken}`, this.methods)
  }

  startAuthenticator(accessToken: string): Promise<string> {
    return this.take(`startAuthenticator ${accessToken}`, 'THESECRET')
  }

  confirmAuthenticator(accessToken: string, code: string): Promise<void> {
    return this.take(`confirmAuthenticator ${accessToken} ${code}`, undefined)
  }

  turnOffAuthenticator(accessToken: string): Promise<void> {
    return this.take(`turnOffAuthenticator ${accessToken}`, undefined)
  }

  deleteIdentity(accessToken: string): Promise<void> {
    return this.take(`deleteIdentity ${accessToken}`, undefined)
  }

  private take<Answer>(call: string, answer: Answer): Promise<Answer> {
    this.calls.push(call)
    const failure = this.failure
    this.failure = null
    return failure === null ? Promise.resolve(answer) : Promise.reject(failure)
  }
}
