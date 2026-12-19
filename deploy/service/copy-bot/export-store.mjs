// Runs in a container of 0.1.x's image on its VM (deploy/service/copy-bot.sh sends it): reads every collection that the move takes and
// prints each document as `<collection>\t<extended JSON>`, the form of mongoexport. It only reads.
import { BSON, MongoClient } from 'mongodb'

const COLLECTIONS = ['search_runs', 'news_items', 'posts', 'settings', 'candidates', 'outlets', 'feed_states']

try {
  const client = await MongoClient.connect(process.env.MONGODB_URI)
  try {
    for (const name of COLLECTIONS) {
      for await (const document of client
        .db()
        .collection(name)
        .find({}, { projection: { _id: 0 } })) {
        if (!process.stdout.write(`${name}\t${BSON.EJSON.stringify(document, { relaxed: true })}\n`)) {
          await new Promise((resolve) => process.stdout.once('drain', resolve))
        }
      }
    }
  } finally {
    await client.close()
  }
} catch (error) {
  // The name only: a message of the driver can hold the address of the store
  process.stderr.write(`copy-bot: the store of 0.1.x cannot be read (${error.name})\n`)
  process.exitCode = 1
}
