import { randomUUID } from 'node:crypto'
import type { Clock, SecretEncrypter } from '@quaerentor/kernel'
import type { ApiKeyCheck } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import { ServiceKeys } from '../application/service-keys.js'
import { PrismaServiceKeyRepository } from './prisma-service-key-repository.js'

/** The service's keys on the store alone, for the server's command line. */
export const createServiceKeys = (
  database: Database,
  encrypter: SecretEncrypter | null,
  check: ApiKeyCheck,
  clock: Clock
): ServiceKeys => new ServiceKeys(new PrismaServiceKeyRepository(database), encrypter, check, clock, randomUUID)
