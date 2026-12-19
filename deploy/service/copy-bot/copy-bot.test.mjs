// The script of the copy of 0.1.x's bot (copy-bot.sh, task 16.10) with a made-up VM and server: `ssh` runs the remote command on this
// machine, `podman` runs the script of the store with a made-up driver of MongoDB, and no secret reaches what is printed.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../copy-bot.sh', import.meta.url))
const TOKEN = '123456789:AAtestPublisherTokenOfTheTest0000000'
const MONGO = 'mongodb+srv://bot:mongoPass@cluster0.example.net/news-bot'
const DATABASE = 'postgresql://news:dbPass@ep-1.neon.tech/news?sslmode=require'
const SECRETS = [TOKEN, 'mongoPass', 'dbPass', 'tvly-testkey', 'public-key-of-test']
const COLLECTIONS = ['search_runs', 'news_items', 'posts', 'settings', 'candidates', 'outlets', 'feed_states']

const root = mkdtempSync(join(tmpdir(), 'copy-bot-'))
let box = ''

const file = (path, text, mode = 0o600) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text, { mode })
  chmodSync(path, mode)
}
const command = (name, body) => file(join(box, 'bin', name), `#!/bin/sh\n${body}\n`, 0o755)

beforeEach(() => {
  box = mkdtempSync(join(root, 'case-'))
  // The VM of 0.1.x
  for (const name of ['topics', 'search-criteria', 'post-template', 'language-rules', 'sources']) {
    file(join(box, 'vm', 'config', `${name}.json`), `{"file":"${name}"}`)
  }
  file(
    join(box, 'vm', 'news-bot.env'),
    [
      `PUBLISHER_BOT_TOKEN=${TOKEN}`,
      'TELEGRAM_CHANNELS=@owner_channel',
      'TAVILY_API_KEY=tvly-testkey',
      `MONGODB_URI=${MONGO}`
    ].join('\n') + '\n'
  )
  // A driver of MongoDB, found from the folder the container starts in
  file(
    join(box, 'container', 'node_modules', 'mongodb', 'package.json'),
    '{"name":"mongodb","type":"module","exports":"./index.js"}'
  )
  file(
    join(box, 'container', 'node_modules', 'mongodb', 'index.js'),
    `export const BSON = { EJSON: { stringify: (value) => JSON.stringify(value) } }
export const MongoClient = {
  connect: async (uri) => {
    if (process.env.FAIL_STORE) throw Object.assign(new Error('cannot reach ' + uri), { name: 'MongoServerSelectionError' })
    return {
      db: () => ({ collection: (name) => ({ find: async function* () {
        if (name === 'posts') { yield { id: 'a', text: 'one\\ttab' }; yield { id: 'b' } }
      } }) }),
      close: async () => {}
    }
  }
}
`
  )
  command(
    'podman',
    `echo "$@" >>"${box}/podman.log"
while [ "$1" != --env-file ]; do shift; done
set -a; . "$2"; set +a
cd "${box}/container" && exec "${process.execPath}" --input-type=module -`
  )
  // The key and the options are the script's own; then the user and the host, then the command
  command(
    'ssh',
    `echo "$@" >>"${box}/ssh.log"
shift 4
host="$1"; shift
case "$host" in
  *@vm) HOME="${box}/vm-home" NEWS_BOT_ROOT="${box}/vm" "$@" ;;
  *) printf "DATABASE_URL='%s'\\nSECRETS_PUBLIC_KEY='public-key-of-test'\\n" '${DATABASE}' ;;
esac`
  )
  // Node 24, a name's address, and the built script, which only says what it was given
  command(
    'node',
    `case "$1" in
  -p) echo 24 ;;
  -e) printf 192.0.2.7 ;;
  *) echo "$@" >"${box}/node.args"; printf '%s\\n%s\\n' "$DATABASE_URL" "$SECRETS_PUBLIC_KEY" >"${box}/node.env" ;;
esac`
  )
})

after(() => rmSync(root, { recursive: true, force: true }))

const run = (args, env = {}) => {
  const result = spawnSync('sh', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${join(box, 'bin')}:/usr/bin:/bin`,
      HOME: join(box, 'home'),
      COPY_BOT_FOLDER: join(box, 'folder'),
      COPY_BOT_VM: 'ubuntu@vm',
      COPY_BOT_VALUES: join(box, 'values'),
      COPY_BOT_SKIP_BUILD: '1',
      ...env
    }
  })
  return { ...result, output: `${result.stdout}${result.stderr}` }
}

const silent = (output) => {
  for (const secret of SECRETS) assert.ok(!output.includes(secret), `the output holds ${secret}: ${output}`)
}

describe('the export of the bot of 0.1.x', () => {
  it('brings the five files, the values the copy takes and every collection, and prints counts only', () => {
    const { status, output } = run(['export'])

    assert.equal(status, 0, output)
    const folder = join(box, 'folder', 'export')
    assert.deepEqual(readdirSync(join(folder, 'config')).length, 5)
    assert.deepEqual(readdirSync(join(folder, 'store')).sort(), COLLECTIONS.map((name) => `${name}.jsonl`).sort())
    assert.equal(
      readFileSync(join(folder, 'store', 'posts.jsonl'), 'utf8'),
      '{"id":"a","text":"one\\ttab"}\n{"id":"b"}\n'
    )
    const environment = readFileSync(join(folder, 'news-bot.env'), 'utf8')
    assert.ok(environment.includes('PUBLISHER_BOT_TOKEN=') && environment.includes('TELEGRAM_CHANNELS='))
    assert.ok(!environment.includes('MONGODB_URI') && !environment.includes('TAVILY'), 'a value the copy does not take')
    assert.equal(statSync(join(box, 'folder')).mode & 0o777, 0o700)
    assert.equal(statSync(join(folder, 'news-bot.env')).mode & 0o777, 0o600)
    assert.ok(!existsSync(join(box, 'folder', 'export.tar')))
    assert.match(output, /posts\s+2/)
    silent(output)
  })

  it('only reads on the VM, in a container of its own that goes with it', () => {
    run(['export'])

    assert.match(
      readFileSync(join(box, 'podman.log'), 'utf8'),
      /^run --rm -i --pull=never --memory=256m .*localhost\/news-bot:local/
    )
  })

  it('keeps nothing when the store cannot be read, and does not print its address', () => {
    const { status, output } = run(['export'], { FAIL_STORE: '1' })

    assert.equal(status, 1, output)
    assert.match(output, /MongoServerSelectionError/)
    assert.ok(!existsSync(join(box, 'folder', 'export')))
    assert.ok(!existsSync(join(box, 'folder', 'export.tar')))
    silent(output)
  })
})

describe('the copy', () => {
  const prepared = () => {
    mkdirSync(join(box, 'folder', 'export'), { recursive: true })
    file(join(box, 'values'), 'COPY_TELEGRAM_CHANNEL=-1\n')
  }

  it('gives the built script the address and the public key of the server, in its environment and on no command line', () => {
    prepared()

    const { status, output } = run(['copy', '--server', 'ubuntu@example.test', '--apply'])

    assert.equal(status, 0, output)
    assert.equal(readFileSync(join(box, 'node.env'), 'utf8'), `${DATABASE}\npublic-key-of-test\n`)
    const args = readFileSync(join(box, 'node.args'), 'utf8')
    assert.match(args, /apps\/api\/dist\/copy-owner-bot\.js --from .*\/folder\/export --copy .*\/values --apply/)
    assert.match(readFileSync(join(box, 'ssh.log'), 'utf8'), /quaerentor-production .*ubuntu@192\.0\.2\.7/)
    silent(`${output}${args}${readFileSync(join(box, 'ssh.log'), 'utf8')}`)
  })

  it('is a dry run without --apply', () => {
    prepared()

    run(['copy', '--server', 'ubuntu@example.test'])

    assert.doesNotMatch(readFileSync(join(box, 'node.args'), 'utf8'), /--apply/)
  })

  it('says that Node 24 is needed when there is neither it nor nvm', () => {
    prepared()
    command('node', 'echo 22')

    assert.match(run(['copy', '--server', 'ubuntu@example.test']).output, /Node 24 is needed/)
  })

  it('stops with what is missing: the server, the export, the values, the server’s values', () => {
    assert.match(run(['copy']).output, /--server user@server/)
    assert.match(run(['copy', '--server', 'ubuntu@example.test']).output, /run 'copy-bot\.sh export' first/)
    mkdirSync(join(box, 'folder', 'export'), { recursive: true })
    assert.match(run(['copy', '--server', 'ubuntu@example.test']).output, /values is not there/)
    prepared()
    command('ssh', 'echo "DATABASE_URL=unquoted"')
    assert.match(run(['copy', '--server', 'ubuntu@example.test']).output, /lacks DATABASE_URL or SECRETS_PUBLIC_KEY/)
    assert.ok(!existsSync(join(box, 'node.args')))
    assert.match(run(['other']).output, /usage:/)
  })
})
