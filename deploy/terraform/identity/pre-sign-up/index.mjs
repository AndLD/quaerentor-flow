// The pre-sign-up trigger of the user pool (task 12.12): a person is one user whether they sign in with a password or with Google.
//
// - The first sign-in with Google of an email that a password account holds, confirmed, is linked into that account: the pool then signs
//   the person in as that user, with its id, its record and its bots. Cognito ends that first sign-in with "Already found an entry for
//   username", and the API begins it again once, which goes through.
// - An account whose email was never confirmed is never linked. It is a sign-up that waits for its code, perhaps by someone who does not own
//   the email; Google has proved that this person owns it, so the waiting sign-up is dropped and the Google account is made.
// - Google's answer with an email it has not verified is refused.
// - A sign-up with a password for an email that a Google account holds is refused as an email that has an account: the person signs in
//   with Google. The one exception is that person themselves, signed in, who adds a password in their settings (task 12.17): the API
//   passes on their access token, and the pool names its holder. Google has verified the email already, so it needs no code.
//
// The runtime of Lambda has the SDK; the tests give the handler a client of a stub instead.
import {
  AdminDeleteUserCommand,
  AdminLinkProviderForUserCommand,
  CognitoIdentityProviderClient,
  GetUserCommand,
  ListUsersCommand
} from '@aws-sdk/client-cognito-identity-provider'

/** The name of Google among the pool's identity providers (deploy/terraform/identity/google.tf). */
export const GOOGLE = 'Google'

/** The message of a refused sign-up with a password; the pool answers it as `UserLambdaValidationException`. */
export const GOOGLE_HOLDS_THE_EMAIL = 'This email signs in with Google'
/** The name of the access token of a Google user who adds a password, in what the API tells the trigger. */
export const GOOGLE_PROOF = 'google_access_token'
export const EMAIL_NOT_VERIFIED = 'Google has not verified this email'

/** A value inside the double quotes of a filter of ListUsers. */
const quoted = (value) => value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')

const attributeOf = (user, name) => user.Attributes?.find((attribute) => attribute.Name === name)?.Value

const isExternal = (user) => user.UserStatus === 'EXTERNAL_PROVIDER'

async function usersOf(client, userPoolId, email) {
  const answer = await client.send(
    new ListUsersCommand({ UserPoolId: userPoolId, Filter: `email = "${quoted(email)}"` })
  )
  return answer.Users ?? []
}

/** The provider and its id of the person, from the name the pool gives a federated user: `<provider>_<id>`, in any case. */
function federatedOf(userName) {
  const split = userName.indexOf('_')
  const provider = userName.slice(0, split)
  return provider.toLowerCase() === GOOGLE.toLowerCase() ? { provider: GOOGLE, id: userName.slice(split + 1) } : null
}

async function linkGoogle(client, event) {
  const federated = federatedOf(event.userName)
  if (federated === null) return
  const { email, email_verified: verified } = event.request.userAttributes
  if (verified !== 'true') throw new Error(EMAIL_NOT_VERIFIED)
  const own = (await usersOf(client, event.userPoolId, email)).filter((user) => !isExternal(user))
  for (const user of own) {
    if (attributeOf(user, 'email_verified') === 'true' && user.UserStatus !== 'UNCONFIRMED') {
      await client.send(
        new AdminLinkProviderForUserCommand({
          UserPoolId: event.userPoolId,
          DestinationUser: { ProviderName: 'Cognito', ProviderAttributeValue: user.Username },
          SourceUser: {
            ProviderName: federated.provider,
            ProviderAttributeName: 'Cognito_Subject',
            ProviderAttributeValue: federated.id
          }
        })
      )
      return
    }
  }
  for (const user of own) {
    await client.send(new AdminDeleteUserCommand({ UserPoolId: event.userPoolId, Username: user.Username }))
  }
}

/** The name of the user an access token of this pool is of, or nothing for one that the pool does not take. */
async function holderOf(client, accessToken) {
  if (accessToken === undefined) return undefined
  try {
    return (await client.send(new GetUserCommand({ AccessToken: accessToken }))).Username
  } catch (error) {
    if (error.name === 'NotAuthorizedException') return undefined
    throw error
  }
}

async function refuseHeldByGoogle(client, event) {
  const users = await usersOf(client, event.userPoolId, event.request.userAttributes.email)
  const google = users.filter(isExternal)
  if (google.length === 0) return
  const holder = await holderOf(client, event.request.clientMetadata?.[GOOGLE_PROOF])
  const own = google.find((user) => user.Username === holder)
  if (own === undefined || attributeOf(own, 'email_verified') !== 'true') throw new Error(GOOGLE_HOLDS_THE_EMAIL)
  event.response.autoConfirmUser = true
  event.response.autoVerifyEmail = true
}

/** The trigger with its client of the pool. */
export function preSignUpWith(client) {
  return async (event) => {
    if (event.triggerSource === 'PreSignUp_ExternalProvider') await linkGoogle(client, event)
    else if (event.triggerSource === 'PreSignUp_SignUp') await refuseHeldByGoogle(client, event)
    return event
  }
}

export const handler = preSignUpWith(new CognitoIdentityProviderClient({}))
