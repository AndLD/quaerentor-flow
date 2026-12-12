import { Module } from '@nestjs/common'
import type { Clock, SecretCipher, SecretEncrypter } from '@news-bot/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, SECRET_CIPHER, SECRET_ENCRYPTER } from '../nest/index.js'
import { API_KEYS, ApiKeys, USER_KEYS, UserKeys } from './application/api-keys.js'
import type { Authenticator } from './application/authenticator.js'
import { SIGN_IN, SignIn } from './application/sign-in.js'
import { PrismaApiKeyRepository } from './infrastructure/prisma-api-key-repository.js'
import { PrismaUserRepository } from './infrastructure/prisma-user-repository.js'
import { ApiKeysController } from './interfaces/api-keys.controller.js'
import { SignedIn } from './interfaces/signed-in.guard.js'

/** The port of the sign-in that the API's composition root provides: the access tokens now, the identity provider from 12.1. */
export const AUTHENTICATOR = Symbol('Authenticator')

/** The API's part of the accounts: the sign-in, and the users' keys encrypted with the public key only. */
@Module({
  controllers: [ApiKeysController],
  providers: [
    {
      provide: SIGN_IN,
      useFactory: (authenticator: Authenticator, database: Database, clock: Clock) =>
        new SignIn(authenticator, new PrismaUserRepository(database), clock),
      inject: [AUTHENTICATOR, DATABASE, CLOCK]
    },
    {
      provide: API_KEYS,
      useFactory: (database: Database, encrypter: SecretEncrypter | null, clock: Clock) =>
        new ApiKeys(new PrismaApiKeyRepository(database), encrypter, clock),
      inject: [DATABASE, SECRET_ENCRYPTER, CLOCK]
    },
    SignedIn
  ],
  exports: [SIGN_IN, SignedIn]
})
export class AccountsModule {}

/** The runner's part of the accounts: the users' keys, opened with the private keys. */
@Module({
  providers: [
    {
      provide: USER_KEYS,
      useFactory: (database: Database, cipher: SecretCipher) =>
        new UserKeys(new PrismaApiKeyRepository(database), cipher),
      inject: [DATABASE, SECRET_CIPHER]
    }
  ],
  exports: [USER_KEYS]
})
export class UserKeysModule {}
