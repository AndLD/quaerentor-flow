import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.js'

export type Database = PrismaClient

/** The client of the store on the pooled connection (record 0003). It connects on its first query and stops with `$disconnect()`. */
export function createDatabase(url: string): Database {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
}
