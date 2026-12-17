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
  [API_ERROR_CODE.SecondFactorNeeded]: 'secondFactorNeeded',
  [API_ERROR_CODE.SignInExpired]: 'signInExpired',
  [API_ERROR_CODE.PasswordExists]: 'passwordExists',
  [API_ERROR_CODE.LastSignInMethod]: 'lastSignInMethod',
  [API_ERROR_CODE.GoogleConfirmationNeeded]: 'googleConfirmationNeeded',
  [API_ERROR_CODE.SignUpClosed]: 'signUpClosed',
  [API_ERROR_CODE.AwaitingApproval]: 'awaitingApproval',
  [API_ERROR_CODE.AccountDeleting]: 'accountDeleting',
  [API_ERROR_CODE.PasswordRefused]: 'passwordRefused',
  [API_ERROR_CODE.CodeRefused]: 'codeRefused',
  [API_ERROR_CODE.CurrentPasswordRefused]: 'currentPasswordRefused',
  [API_ERROR_CODE.ImageRefused]: 'imageRefused',
  [API_ERROR_CODE.TooManyAttempts]: 'tooManyAttempts',
  [API_ERROR_CODE.IdentityUnavailable]: 'identityUnavailable',
  [API_ERROR_CODE.FilesUnavailable]: 'filesUnavailable',
  [API_ERROR_CODE.VersionConflict]: 'versionConflict',
  [API_ERROR_CODE.SecretRefused]: 'secretRefused',
  [API_ERROR_CODE.FeedNotHttps]: 'feedNotHttps',
  [API_ERROR_CODE.SourceAddress]: 'sourceAddress',
  [API_ERROR_CODE.FeedSiteTaken]: 'feedSiteTaken',
  [API_ERROR_CODE.DataRequestTestLimit]: 'testLimit',
  [API_ERROR_CODE.ProviderUnavailable]: 'providerUnavailable',
  [API_ERROR_CODE.ChannelNotFound]: 'channelNotFound',
  [API_ERROR_CODE.ChannelNotAdmin]: 'channelNotAdmin',
  [API_ERROR_CODE.ChannelNoPostRight]: 'channelNoPostRight',
  [API_ERROR_CODE.ChannelNoDeleteRight]: 'channelNoDeleteRight',
  [API_ERROR_CODE.TelegramUnavailable]: 'telegramUnavailable',
  [API_ERROR_CODE.RunLimit]: 'runLimit',
  [API_ERROR_CODE.BotLimit]: 'botLimit',
  [API_ERROR_CODE.TopicLimit]: 'topicLimit',
  [API_ERROR_CODE.FixedItemLimit]: 'fixedItemLimit',
  [API_ERROR_CODE.RetentionLimit]: 'retentionLimit',
  [API_ERROR_CODE.RunInProgress]: 'runInProgress',
  [API_ERROR_CODE.BotPaused]: 'botPaused',
  [API_ERROR_CODE.RequestRefused]: 'general',
  // The admin area's refusals, whose own texts come with its pages (task 13.2)
  [API_ERROR_CODE.PermissionMissing]: 'permissionMissing',
  [API_ERROR_CODE.PermissionNotHeld]: 'permissionNotHeld',
  [API_ERROR_CODE.RoleBuiltIn]: 'roleBuiltIn',
  [API_ERROR_CODE.RoleNameTaken]: 'roleNameTaken',
  [API_ERROR_CODE.LastSuperAdmin]: 'lastSuperAdmin',
  [API_ERROR_CODE.SecondFactorRequired]: 'secondFactorRequired',
  [API_ERROR_CODE.Internal]: 'general',
  [NETWORK_FAILURE]: 'network'
}
