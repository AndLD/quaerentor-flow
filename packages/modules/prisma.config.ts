import { defineConfig } from 'prisma/config'

// The command line's connection is the direct (unpooled) one: a migration through the pooler can leave its lock held (record 0003)
const url = process.env['DIRECT_DATABASE_URL']

export default defineConfig({
  schema: 'prisma/schema',
  migrations: { path: 'prisma/migrations' },
  ...(url && { datasource: { url } })
})
