import { randomUUID } from 'node:crypto'
import type { Clock, SecretEncrypter } from '@quaerentor/kernel'
import type { ApiKeyCheck } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import { ServiceKeyRoom } from '../application/service-key-pool.js'
import { ServiceKeys } from '../application/service-keys.js'
import { PrismaServiceKeyRepository } from './prisma-service-key-repository.js'

/** The service's keys on the store alone, for the server's command line. */
export const createServiceKeys = (
  database: Database,
  encrypter: SecretEncrypter | null,
  check: ApiKeyCheck,
  clock: Clock
): ServiceKeys => new ServiceKeys(new PrismaServiceKeyRepository(database), encrypter, check, clock, randomUUID)

/** Whether the service has a key with room, on the store alone: the API asks before a test run starts. */
export const createServiceKeyRoom = (database: Database, clock: Clock): ServiceKeyRoom =>
  new ServiceKeyRoom(new PrismaServiceKeyRepository(database), clock)
