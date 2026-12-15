import { API_ERROR_CODE } from '@quaerentor/contracts'
import type { Messages } from '@/i18n/messages'
import { type Failure, NETWORK_FAILURE } from './failure'

export type FailureTextKey = keyof Messages['Errors']

/** The text of each failure; a new code of the API has none until it is added here, and then the typecheck fails. */
export const FAILURE_TEXT: Readonly<Record<Failure, FailureTextKey>> = {
  [API_ERROR_CODE.ValidationFailed]: 'validation',
  [API_ERROR_CODE.NotFound]: 'general',
  [API_ERROR_CODE.Unauthenticated]: 'general',
  [API_ERROR_CODE.SignInRefused]: 'signInRefused',
  [API_ERROR_CODE.EmailNotConfirmed]: 'emailNotConfirmed',
  [API_ERROR_CODE.EmailTaken]: 'emailTaken',
  [API_ERROR_CODE.SignUpClosed]: 'signUpClosed',
  [API_ERROR_CODE.AwaitingApproval]: 'awaitingApproval',
  [API_ERROR_CODE.PasswordRefused]: 'passwordRefused',
  [API_ERROR_CODE.CodeRefused]: 'codeRefused',
  [API_ERROR_CODE.CurrentPasswordRefused]: 'currentPasswordRefused',
  [API_ERROR_CODE.ImageRefused]: 'imageRefused',
  [API_ERROR_CODE.TooManyAttempts]: 'tooManyAttempts',
  [API_ERROR_CODE.IdentityUnavailable]: 'identityUnavailable',
  [API_ERROR_CODE.FilesUnavailable]: 'filesUnavailable',
  [API_ERROR_CODE.VersionConflict]: 'general',
  [API_ERROR_CODE.SecretRefused]: 'general',
  [API_ERROR_CODE.RunLimit]: 'general',
  [API_ERROR_CODE.BotLimit]: 'general',
  [API_ERROR_CODE.TopicLimit]: 'general',
  [API_ERROR_CODE.FixedItemLimit]: 'general',
  [API_ERROR_CODE.RetentionLimit]: 'general',
  [API_ERROR_CODE.RunInProgress]: 'general',
  [API_ERROR_CODE.BotPaused]: 'general',
  [API_ERROR_CODE.RequestRefused]: 'general',
  [API_ERROR_CODE.Internal]: 'general',
  [NETWORK_FAILURE]: 'network'
}
