import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { createTestDatabase } from '../../support/test-database.js'

// The select of 28.2's log that counts, on production, the searches asked, the requests refused, the tries made again and the searches left out of each
// source, from what the runs keep of their search stage. Here it runs on a real PostgreSQL over runs written as the stage writes them.

const SELECT = `
select o->>'sourceId' as source,
       count(*)::int as runs,
       sum((o->>'searches')::int)::int as searches,
       sum((o->>'refused')::int)::int as refused,
       sum((o->>'triedAgain')::int)::int as tried_again,
       sum((o->>'leftOut')::int)::int as left_out
from runs r, jsonb_array_elements(r.stages->'search'->'outside') as o
where r.created_at > now() - interval '3 days'
group by 1
order by 1`

const outside = (...sources: object[]): string =>
  JSON.stringify({ search: { state: 'done', attempts: 1, outside: sources } })

describe('the select that counts the searches refused, tried again and left out', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('outside_tries_selects')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('adds up each source over the runs of the last days, and skips a run whose search says nothing of the door', async () => {
    const google = { sourceId: 'google-news', reason: '' }
    const rows = await database.$queryRawUnsafe<
      { source: string; runs: number; searches: number; refused: number; tried_again: number; left_out: number }[]
    >(`
with runs(created_at, stages) as (values
  (now(), '${outside({ ...google, searches: 12, leftOut: 0, refused: 0, triedAgain: 0, waitedMs: 0 })}'::jsonb),
  (now() - interval '1 day', '${outside({ ...google, searches: 10, leftOut: 1, refused: 4, triedAgain: 3, waitedMs: 150000, reason: 'refused' }, { sourceId: 'rss', searches: 3, leftOut: 0, refused: 1, triedAgain: 1, waitedMs: 30000, reason: '' })}'::jsonb),
  (now() - interval '2 days', '{"search":{"state":"done","attempts":1}}'::jsonb),
  (now() - interval '9 days', '${outside({ ...google, searches: 99, leftOut: 99, refused: 99, triedAgain: 99, waitedMs: 0 })}'::jsonb)
)
${SELECT}`)

    expect(rows).toEqual([
      { source: 'google-news', runs: 2, searches: 22, refused: 4, tried_again: 3, left_out: 1 },
      { source: 'rss', runs: 1, searches: 3, refused: 1, tried_again: 1, left_out: 0 }
    ])
  })
})
