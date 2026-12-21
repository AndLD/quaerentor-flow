import { randomUUID } from 'node:crypto'
import type { Clock, SecretEncrypter } from '@quaerentor/kernel'
import type { ApiKeyCheck } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import { ServiceKeyRoom } from '../application/service-key-pool.js'
import { ServiceKeys } from '../application/service-keys.js'
import type { ServiceKeyRepository } from '../application/service-key-repository.js'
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

/** The store of the service's keys, for what reads or changes them without their private key: the watch and the admin area (task 21.7). */
export const createServiceKeyRepository = (database: Database): ServiceKeyRepository =>
  new PrismaServiceKeyRepository(database)
