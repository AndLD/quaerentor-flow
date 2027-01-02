import { Logger, Module } from '@nestjs/common'
import type { LegalOwner } from '@quaerentor/contracts'
import type { Notifier, Clock, JobQueue, SecretCipher, SecretEncrypter } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { NOTIFIER, API_KEY_CHECK, CLOCK, DATABASE, JOB_QUEUE, SECRET_CIPHER, SECRET_ENCRYPTER } from '../nest/index.js'
import { announceJoined } from './application/announce-joined.js'
import { ACCOUNT_CREDENTIALS, AccountCredentials } from './application/account-credentials.js'
import { ACCOUNT_SECURITY, AccountSecurity } from './application/account-security.js'
import { ACCOUNT_SETTINGS, AccountSettings } from './application/account-settings.js'
import type { ApiKeyCheck } from './application/api-key-check.js'
import { API_KEYS, ApiKeys, USER_KEYS, UserKeys } from './application/api-keys.js'
import { PrismaServiceKeySwitch } from './infrastructure/prisma-service-key-switch.js'
import { BOT_API_KEYS, BotApiKeys } from './application/bot-api-keys.js'
import { GOOGLE_SIGN_IN, GoogleSignIn } from './application/federated-sign-in.js'
import { FILE_STORAGE, type FileStorage } from './application/file-storage.js'
import { type Identity, SESSIONS, Sessions } from './application/sessions.js'
import { LEGAL_OPERATOR, LEGAL_PAGES, LegalPages, SUPPORT_ADDRESS } from './application/legal-pages.js'
import { LEGAL_VERSION_BOOK, LegalVersionBook } from './application/legal-versions.js'
import { FAILED_SIGN_INS, FailedSignIns } from './application/failed-sign-ins.js'
import { SIGN_IN_DEVICES, SignInDevices } from './application/sign-in-devices.js'
import { SIGN_UP_GATE, SignUpGate } from './application/sign-up-gate.js'
import {
  SIGN_UP_LIMIT_SETTINGS,
  SIGN_UP_LIMITS,
  SignUpLimits,
  type SignUpLimitSettings
} from './application/sign-up-limits.js'
import { SIGN_UP_PRUNING, SignUpPruning } from './application/sign-up-pruning.js'
import { QueuedApprovalNotice } from './infrastructure/queued-approval-notice.js'
import { PrismaSignUpSettings } from './infrastructure/prisma-sign-up-settings.js'
import { PrismaLegalAcceptanceRepository } from './infrastructure/prisma-legal-acceptance-repository.js'
import { PrismaLegalVersionStore } from './infrastructure/prisma-legal-version-store.js'
import { PrismaAccountLookup } from './infrastructure/prisma-account-lookup.js'
import { PrismaRequestCounts } from './infrastructure/prisma-request-counts.js'
import { PrismaApiKeyRepository } from './infrastructure/prisma-api-key-repository.js'
import { PrismaBotKeyRepository } from './infrastructure/prisma-bot-key-repository.js'
import { PrismaSessionRepository } from './infrastructure/prisma-session-repository.js'
import { PrismaUserRepository } from './infrastructure/prisma-user-repository.js'
import { AccountController } from './interfaces/account.controller.js'
import { ApiKeysController } from './interfaces/api-keys.controller.js'
import { BotApiKeysController } from './interfaces/bot-api-keys.controller.js'
import { CredentialsController } from './interfaces/credentials.controller.js'
import { FilesController } from './interfaces/files.controller.js'
import { GoogleSignInController } from './interfaces/google-sign-in.controller.js'
import { LegalAcceptanceController, LegalNoticeController } from './interfaces/legal.controller.js'
import { SecurityController } from './interfaces/security.controller.js'
import { SessionController } from './interfaces/session.controller.js'
import { SignedIn } from './interfaces/signed-in.guard.js'

/** The identity of the environment, which the API's composition root provides: the user pool, the check of its tokens, the sessions' key. */
export const IDENTITY = Symbol('Identity')

/** The API's part of the accounts: the sign-in, the sign-up and the reset of a password, the profile and the settings, and the users' keys encrypted with the public key only. */
@Module({
  controllers: [
    SessionController,
    GoogleSignInController,
    CredentialsController,
    LegalNoticeController,
    LegalAcceptanceController,
    AccountController,
    SecurityController,
    FilesController,
    ApiKeysController,
    BotApiKeysController
  ],
  providers: [
    {
      provide: SESSIONS,
      useFactory: (identity: Identity, database: Database, clock: Clock, notifier: Notifier, legal: LegalPages) =>
        new Sessions(
          identity,
          new PrismaUserRepository(database, announceJoined(notifier), () => legal.published),
          new PrismaSessionRepository(database),
          clock
        ),
      inject: [IDENTITY, DATABASE, CLOCK, NOTIFIER, LEGAL_PAGES]
    },
    {
      provide: LEGAL_VERSION_BOOK,
      useFactory: (database: Database, clock: Clock) =>
        new LegalVersionBook(new PrismaLegalVersionStore(database), clock),
      inject: [DATABASE, CLOCK]
    },
    {
      provide: LEGAL_PAGES,
      useFactory: (
        owner: LegalOwner | null,
        database: Database,
        book: LegalVersionBook,
        clock: Clock,
        support: string | null
      ) => new LegalPages(owner, new PrismaLegalAcceptanceRepository(database), book, clock, support),
      inject: [LEGAL_OPERATOR, DATABASE, LEGAL_VERSION_BOOK, CLOCK, SUPPORT_ADDRESS]
    },
    {
      provide: GOOGLE_SIGN_IN,
      useFactory: (identity: Identity, sessions: Sessions, database: Database, notifier: Notifier) =>
        new GoogleSignIn(identity.federation, sessions, identity, new PrismaUserRepository(database), notifier),
      inject: [IDENTITY, SESSIONS, DATABASE, NOTIFIER]
    },
    {
      provide: ACCOUNT_SECURITY,
      useFactory: (identity: Identity, sessions: Sessions, database: Database) =>
        new AccountSecurity(
          new PrismaUserRepository(database),
          sessions,
          { ...identity, google: identity.federation !== null },
          new Logger(AccountSecurity.name)
        ),
      inject: [IDENTITY, SESSIONS, DATABASE]
    },
    {
      provide: SIGN_UP_GATE,
      useFactory: (database: Database, clock: Clock, queue: JobQueue) =>
        new SignUpGate(
          new PrismaSignUpSettings(database),
          new PrismaUserRepository(database),
          new QueuedApprovalNotice(queue),
          clock
        ),
      inject: [DATABASE, CLOCK, JOB_QUEUE]
    },
    {
      provide: SIGN_UP_LIMITS,
      useFactory: (identity: Identity, database: Database, clock: Clock, settings: SignUpLimitSettings) =>
        new SignUpLimits(new PrismaRequestCounts(database), identity.hashAddress, clock, settings),
      inject: [IDENTITY, DATABASE, CLOCK, SIGN_UP_LIMIT_SETTINGS]
    },
    {
      provide: ACCOUNT_CREDENTIALS,
      useFactory: (
        identity: Identity,
        gate: SignUpGate,
        sessions: Sessions,
        database: Database,
        notifier: Notifier,
        legal: LegalPages,
        limits: SignUpLimits
      ) =>
        new AccountCredentials(
          identity.accounts,
          gate,
          sessions,
          new PrismaUserRepository(database),
          notifier,
          legal,
          limits
        ),
      inject: [IDENTITY, SIGN_UP_GATE, SESSIONS, DATABASE, NOTIFIER, LEGAL_PAGES, SIGN_UP_LIMITS]
    },
    {
      provide: ACCOUNT_SETTINGS,
      useFactory: (identity: Identity, sessions: Sessions, files: FileStorage, database: Database) =>
        new AccountSettings(
          new PrismaUserRepository(database),
          sessions,
          identity.own,
          files,
          new Logger(AccountSettings.name),
          identity.provider
        ),
      inject: [IDENTITY, SESSIONS, FILE_STORAGE, DATABASE]
    },
    {
      provide: API_KEYS,
      useFactory: (
        database: Database,
        encrypter: SecretEncrypter | null,
        check: ApiKeyCheck,
        clock: Clock,
        notifier: Notifier
      ) =>
        new ApiKeys(
          new PrismaApiKeyRepository(database),
          encrypter,
          check,
          clock,
          notifier,
          new PrismaServiceKeySwitch(database)
        ),
      inject: [DATABASE, SECRET_ENCRYPTER, API_KEY_CHECK, CLOCK, NOTIFIER]
    },
    {
      provide: BOT_API_KEYS,
      useFactory: (
        database: Database,
        encrypter: SecretEncrypter | null,
        check: ApiKeyCheck,
        clock: Clock,
        notifier: Notifier
      ) =>
        new BotApiKeys(
          new PrismaBotKeyRepository(database),
          encrypter,
          check,
          clock,
          notifier,
          new PrismaServiceKeySwitch(database)
        ),
      inject: [DATABASE, SECRET_ENCRYPTER, API_KEY_CHECK, CLOCK, NOTIFIER]
    },
    {
      provide: FAILED_SIGN_INS,
      useFactory: (identity: Identity, database: Database, notifier: Notifier, clock: Clock) =>
        new FailedSignIns(
          new PrismaRequestCounts(database),
          identity.hashAddress,
          new PrismaAccountLookup(database),
          notifier,
          clock,
          new Logger(FailedSignIns.name)
        ),
      inject: [IDENTITY, DATABASE, NOTIFIER, CLOCK]
    },
    {
      provide: SIGN_IN_DEVICES,
      useFactory: (identity: Identity, notifier: Notifier, clock: Clock) =>
        new SignInDevices(identity.cipher, notifier, clock),
      inject: [IDENTITY, NOTIFIER, CLOCK]
    },
    SignedIn
  ],
  exports: [API_KEYS, SESSIONS, SIGN_UP_GATE, LEGAL_PAGES, LEGAL_VERSION_BOOK, SignedIn]
})
export class AccountsModule {}

/** The runner's part of the accounts: the users' keys, opened with the private keys. */
@Module({
  providers: [
    {
      provide: USER_KEYS,
      useFactory: (database: Database, cipher: SecretCipher, notifier: Notifier) =>
        new UserKeys(
          new PrismaApiKeyRepository(database),
          cipher,
          notifier,
          new PrismaBotKeyRepository(database),
          new PrismaServiceKeySwitch(database)
        ),
      inject: [DATABASE, SECRET_CIPHER, NOTIFIER]
    }
  ],
  exports: [USER_KEYS]
})
export class UserKeysModule {}

/** The runner's part of the sign-up (I-153): the pruning of what it leaves behind, which the maintenance schedule runs. */
@Module({
  providers: [
    {
      provide: SIGN_UP_PRUNING,
      useFactory: (database: Database, clock: Clock) =>
        new SignUpPruning(new PrismaLegalAcceptanceRepository(database), new PrismaRequestCounts(database), clock),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [SIGN_UP_PRUNING]
})
export class SignUpPruningModule {}
