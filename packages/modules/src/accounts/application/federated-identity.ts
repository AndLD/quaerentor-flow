import type { Identification } from './identity-provider.js'

/** What the browser is sent to the provider with: the proofs that the answer it comes back with is the answer to this request. */
export interface AuthorizationRequest {
  /** A random word the answer must carry back, so that no other site's answer is taken. */
  readonly state: string
  /** The digest of the verifier that only the API holds (PKCE, S256). */
  readonly codeChallenge: string
}

/** A sign-in through the provider's pages, with the time the person made it. */
export interface FederatedIdentification extends Identification {
  /** When the person signed in at the provider, as it says; nothing when it does not. */
  readonly signedInAt: Date | null
}

/** A sign-in that passes through the identity provider's own pages: the user pool's, which send the person on to Google (record 0005). */
export interface FederatedSignIn {
  /** The address of the provider's page that starts the sign-in; the browser comes back to the API with a code. */
  authorizationUrlOf(request: AuthorizationRequest): string
  /** The tokens and the person of the code the browser came back with. Throws an `IdentityRefused` for a code the provider does not take. */
  exchange(code: string, codeVerifier: string): Promise<FederatedIdentification>
}
