export { AccountsModule, IDENTITY, SignUpPruningModule, UserKeysModule } from './accounts.module.js'
export { SessionEnded, tokenOf } from './application/access-tokens.js'
export type { AdminIdentity } from './application/admin-identity.js'
export { API_KEY_VERDICT, type ApiKeyCheck, type ApiKeyVerdict } from './application/api-key-check.js'
export {
  API_KEYS,
  ApiKeys,
  apiKeyPlace,
  botKeyPlace,
  failingBotKey,
  rotateBotApiKeys,
  SERVICE_KEY_HELD,
  USER_KEYS,
  UserKeys,
  type ApiKeyStatus,
  type KeyFinding,
  type KeyOwner,
  type OpenedKey
} from './application/api-keys.js'
export { type ServiceKeySwitch } from './application/service-key-switch.js'
export { PrismaServiceKeySwitch } from './infrastructure/prisma-service-key-switch.js'
export { BOT_API_KEYS, BotApiKeys, type BotWithOwnKeys } from './application/bot-api-keys.js'
export { chooseKey, KEY_SOURCE, type HeldKeys, type KeySource } from './application/choose-key.js'
export { avatarBytesOf, ImageRefused } from './application/avatar.js'
export { FILE_STORAGE, type ByteRange, type FileStorage, FileStorageUnavailable } from './application/file-storage.js'
export { FAILED_SIGN_INS, type FailedSignIns } from './application/failed-sign-ins.js'
export { IDENTITY_REFUSAL, IdentityRefused, IdentityUnavailable } from './application/identity-provider.js'
export { ADMISSION_REFUSAL, type Admission, type ServerAdmission } from './application/server-admission.js'
export {
  ACCEPTED_LEGAL_COLUMNS,
  acceptedLegalOf,
  LEGAL_OPERATOR,
  LEGAL_PAGES,
  LegalPages,
  ownerOf,
  SUPPORT_ADDRESS,
  supportAddressOf
} from './application/legal-pages.js'
export {
  isInForce,
  LEGAL_VERSION_BOOK,
  LegalVersionBook,
  LegalVersionRefused,
  type LegalCancelResult,
  type LegalHistory,
  type LegalVersionEntry
} from './application/legal-versions.js'
export { SESSIONS, type Identity, type Sessions } from './application/sessions.js'
export { SIGN_UP_GATE, SignUpGate, SwitchesRefused } from './application/sign-up-gate.js'
export {
  DEFAULT_SIGN_UP_LIMITS,
  SIGN_UP_LIMIT_SETTINGS,
  type SignUpLimitSettings
} from './application/sign-up-limits.js'
export { SIGN_UP_PRUNING, type SignUpLeavings } from './application/sign-up-pruning.js'
export { SIGN_UP_DEFAULTS, type SignUpSwitches } from './domain/sign-up.js'
export { USER_ACCESS, type User, type UserAccess } from './domain/user.js'
export { signUpLimitEnvironment, signUpLimitsOf } from './infrastructure/sign-up-limit-settings.js'
export { identityEnvironment } from './infrastructure/cognito-settings.js'
export { createFileStorage } from './infrastructure/create-file-storage.js'
export { createServerAdmission } from './infrastructure/create-server-admission.js'
export { createApiKeyRotation, createBotApiKeyRotation } from './infrastructure/create-api-key-rotation.js'
export { createIdentity } from './infrastructure/create-identity.js'
export { fileStorageEnvironment } from './infrastructure/file-storage-settings.js'
export { type KeyRequests, type ProviderAddresses, ProviderKeyCheck } from './infrastructure/provider-key-check.js'
export { accountAnswerOf } from './interfaces/account-answer.js'
export { rethrowAccountError } from './interfaces/account-error.js'
export {
  clearSessionCookie,
  sessionSecretOf,
  type CookieRequest,
  type CookieResponse
} from './interfaces/session-cookie.js'
export { CurrentUser, DeletingAllowed, SignedIn, WaitingAllowed } from './interfaces/signed-in.guard.js'
