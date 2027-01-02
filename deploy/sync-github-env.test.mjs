// Tests of deploy/sync-github-env.mjs, with a fake GitHub CLI: no call leaves the machine. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { Kind, SyncError, kindOf, parseArguments, parseEnvFile, planSync, sync } from './sync-github-env.mjs'

const EXAMPLE = [
  'PUBLISHER_BOT_TOKEN=x',
  'ADMIN_CHAT_ID=-100',
  'TELEGRAM_CHANNELS=@x',
  'MONGODB_URI=mongodb://x',
  'LOG_LEVEL=info'
].join('\n')

/** A fake GitHub CLI: records each call with its standard input, and answers from `answers` by the first two arguments. */
function fakeGh(answers = {}) {
  const calls = []
  const gh = (args, input) => {
    calls.push({ args, input })
    const answer = answers[`${args[0]} ${args[1]}`]
    return { status: 0, stdout: '', stderr: '', ...(typeof answer === 'function' ? answer(args) : answer) }
  }
  return { gh, calls }
}

function run(envText, argv, answers) {
  const { gh, calls } = fakeGh(answers)
  const output = []
  const files = { '.env.production': envText, '.env.example': EXAMPLE }
  const code = sync(parseArguments(argv), {
    gh,
    readFile: (path) => files[path],
    write: (text) => output.push(text)
  })
  return { code, calls, output: output.join('') }
}

describe('parseEnvFile', () => {
  it('reads KEY=value lines as Docker Compose does', () => {
    const entries = parseEnvFile(
      [
        '# a comment',
        '',
        'PLAIN=value',
        'export EXPORTED=1',
        'DOUBLE="quoted # kept"',
        "SINGLE='x y'",
        'COMMENTED=abc # dropped',
        'HASH=a#b',
        'EMPTY=',
        'lower=skipped',
        'NO_EQUALS'
      ].join('\r\n')
    )
    assert.deepEqual(Object.fromEntries(entries), {
      PLAIN: 'value',
      EXPORTED: '1',
      DOUBLE: 'quoted # kept',
      SINGLE: 'x y',
      COMMENTED: 'abc',
      HASH: 'a#b',
      EMPTY: ''
    })
  })
})

describe('kindOf', () => {
  it('keeps tokens, keys and connection strings secret, and the rest as variables', () => {
    assert.equal(kindOf('ADMIN_BOT_TOKEN'), Kind.Secret)
    assert.equal(kindOf('GEMINI_API_KEY'), Kind.Secret)
    assert.equal(kindOf('MONGODB_URI'), Kind.Secret)
    assert.equal(kindOf('ALARM_TELEGRAM_CHAT'), Kind.Secret)
    assert.equal(kindOf('LEGAL_OPERATOR_NAME'), Kind.Secret)
    assert.equal(kindOf('LEGAL_CONTACT_EMAIL'), Kind.Secret)
    assert.equal(kindOf('LEGAL_OPERATOR_ADDRESS'), Kind.Secret)
    assert.equal(kindOf('SUPPORT_EMAIL'), Kind.Variable)
    assert.equal(kindOf('TELEGRAM_CHANNELS'), Kind.Variable)
    assert.equal(kindOf('TELEGRAM_API_URL'), Kind.Variable)
  })
})

describe('planSync', () => {
  it('sends the names of the example file and says why it leaves the others out', () => {
    const entries = new Map([
      ['MONGODB_URI', 'mongodb://u:p@h/db'],
      ['LOG_LEVEL', 'info'],
      ['TOPICS_FILE', '/local/path'],
      ['ADMIN_CHAT_ID', ''],
      ['OTHER', '1']
    ])
    const known = new Set(['MONGODB_URI', 'LOG_LEVEL', 'TOPICS_FILE', 'ADMIN_CHAT_ID'])
    const { send, skipped } = planSync(entries, known, new Set(['TOPICS_FILE']))
    assert.deepEqual(
      send.map(({ name, kind }) => [name, kind]),
      [
        ['MONGODB_URI', Kind.Secret],
        ['LOG_LEVEL', Kind.Variable]
      ]
    )
    assert.deepEqual(skipped, [
      { name: 'TOPICS_FILE', reason: 'excluded' },
      { name: 'ADMIN_CHAT_ID', reason: 'empty' },
      { name: 'OTHER', reason: 'not in .env.example' }
    ])
  })
})

describe('parseArguments', () => {
  it('reads the environment and the options', () => {
    assert.deepEqual(
      parseArguments([
        'production',
        '--file',
        'x.env',
        '--repo',
        'o/r',
        '--exclude',
        'A,B',
        '--create',
        '--prune',
        '--dry-run'
      ]),
      {
        environment: 'production',
        file: 'x.env',
        repo: 'o/r',
        excluded: new Set(['A', 'B']),
        only: null,
        create: true,
        prune: true,
        dryRun: true
      }
    )
  })

  it('reads the file of the environment by default', () => {
    assert.equal(parseArguments(['production']).file, '.env.production')
    assert.equal(parseArguments(['development']).file, '.env.development')
  })

  it('refuses a wrong use', () => {
    assert.throws(() => parseArguments([]), SyncError)
    assert.throws(() => parseArguments(['a', 'b']), SyncError)
    assert.throws(() => parseArguments(['prod/uction']), SyncError)
    assert.throws(() => parseArguments(['production', '--file']), SyncError)
    assert.throws(() => parseArguments(['production', '--repo', '--prune']), SyncError)
    assert.throws(() => parseArguments(['production', '--force']), SyncError)
  })
})

describe('--only', () => {
  it('reads the names, and refuses none and the use with --prune', () => {
    assert.deepEqual(parseArguments(['production', '--only', 'A, B,,C']).only, new Set(['A', 'B', 'C']))
    assert.throws(() => parseArguments(['production', '--only', ',']), /at least one name/)
    assert.throws(() => parseArguments(['production', '--only', 'A', '--prune']), /not used with --only/)
  })

  it('sends the chosen names alone and says what it left out, by name', () => {
    const { send, skipped } = planSync(
      new Map([
        ['CREEM_TEST_API_KEY', 'creem_test_k'],
        ['SUPPORT_URL', 'https://example.com/donate'],
        ['SEARCH_INDEXING', 'on']
      ]),
      new Set(['CREEM_TEST_API_KEY', 'SUPPORT_URL', 'SEARCH_INDEXING']),
      new Set(),
      '.env.example',
      new Set(['CREEM_TEST_API_KEY'])
    )

    assert.deepEqual(send, [{ name: 'CREEM_TEST_API_KEY', kind: 'secret', value: 'creem_test_k' }])
    assert.deepEqual(skipped, [
      { name: 'SUPPORT_URL', reason: 'not chosen by --only' },
      { name: 'SEARCH_INDEXING', reason: 'not chosen by --only' }
    ])
  })

  it('touches in GitHub nothing but the chosen names', () => {
    const { code, calls, output } = run(
      'PUBLISHER_BOT_TOKEN=123:secret-token\nTELEGRAM_CHANNELS=-100123/42\nMONGODB_URI=mongodb://u:pw@h/db\n',
      ['production', '--only', 'MONGODB_URI', '--repo', 'o/r']
    )

    assert.equal(code, 0)
    assert.deepEqual(
      calls.filter(({ args }) => args[1] === 'set').map(({ args }) => args[2]),
      ['MONGODB_URI']
    )
    assert.match(output, /skip PUBLISHER_BOT_TOKEN: not chosen by --only/)
    assert.ok(!output.includes('secret-token'))
  })
})

describe('sync', () => {
  const ENV = 'PUBLISHER_BOT_TOKEN=123:secret-token\nTELEGRAM_CHANNELS=-100123/42\nMONGODB_URI=mongodb://u:pw@h/db\n'

  it('sets each value through standard input and prints names only', () => {
    const { code, calls, output } = run(ENV, ['production', '--repo', 'o/r'])
    assert.equal(code, 0)
    const sets = calls.filter(({ args }) => args[1] === 'set')
    assert.deepEqual(
      sets.map(({ args, input }) => [args.join(' '), input]),
      [
        ['secret set PUBLISHER_BOT_TOKEN --env production --repo o/r', '123:secret-token'],
        ['variable set TELEGRAM_CHANNELS --env production --repo o/r', '-100123/42'],
        ['secret set MONGODB_URI --env production --repo o/r', 'mongodb://u:pw@h/db']
      ]
    )
    for (const value of ['secret-token', '-100123/42', 'pw@h']) {
      assert.ok(!output.includes(value), `the output shows a value: ${value}`)
      assert.ok(!calls.some(({ args }) => args.join(' ').includes(value)), `a command line holds a value: ${value}`)
    }
    assert.match(output, /set secret PUBLISHER_BOT_TOKEN/)
    assert.match(output, /Done: 3 of 3 set\./)
  })

  it('changes nothing in a dry run', () => {
    const { code, calls, output } = run(ENV, ['production', '--dry-run'])
    assert.equal(code, 0)
    assert.ok(calls.every(({ args }) => args[1] !== 'set' && args[1] !== 'delete'))
    assert.match(output, /would set variable TELEGRAM_CHANNELS/)
    assert.match(output, /Dry run: nothing changed\./)
  })

  it('stops when the environment is missing, and creates it with --create', () => {
    const missing = { 'api repos/{owner}/{repo}/environments/production': { status: 1 } }
    const notFound = (argv) => run(ENV, argv, { [`api repos/{owner}/{repo}/environments/production`]: { status: 1 } })
    assert.throws(() => notFound(['production']), /was not found/)

    const created = run(ENV, ['production', '--create'], {
      ...missing,
      'api --method': { status: 0 }
    })
    assert.equal(created.code, 0)
    assert.ok(
      created.calls.some(
        ({ args }) => args.join(' ') === 'api --method PUT repos/{owner}/{repo}/environments/production --silent'
      )
    )
    assert.match(created.output, /create the environment production/)
  })

  it('reports a refused creation', () => {
    assert.throws(
      () =>
        run(ENV, ['production', '--create'], {
          'api repos/{owner}/{repo}/environments/production': { status: 1 },
          'api --method': { status: 1, stderr: 'HTTP 403' }
        }),
      /could not be created: HTTP 403/
    )
  })

  it('lists what GitHub holds and the file does not, and deletes it only with --prune', () => {
    const answers = {
      'secret list': { stdout: 'PUBLISHER_BOT_TOKEN\nOLD_KEY\nVM_SSH_KEY\nVM_HOST_KEY\n' },
      'variable list': { stdout: 'TELEGRAM_CHANNELS\nMONGODB_URI\nVM_PLATFORM\n' }
    }
    const listed = run(ENV, ['production'], answers)
    assert.match(listed.output, /extra secret OLD_KEY in GitHub/)
    assert.match(listed.output, /extra variable MONGODB_URI in GitHub/)
    assert.ok(listed.calls.every(({ args }) => args[1] !== 'delete'))
    assert.doesNotMatch(
      listed.output,
      /VM_/,
      'the SSH secrets and the platform variable of the workflows are not extra'
    )

    const pruned = run(ENV, ['production', '--prune'], answers)
    assert.deepEqual(
      pruned.calls.filter(({ args }) => args[1] === 'delete').map(({ args }) => args.slice(0, 3).join(' ')),
      ['secret delete OLD_KEY', 'variable delete MONGODB_URI']
    )

    const dry = run(ENV, ['production', '--prune', '--dry-run'], answers)
    assert.match(dry.output, /would delete secret OLD_KEY/)
    assert.ok(dry.calls.every(({ args }) => args[1] !== 'delete'))
  })

  it('returns 1 and names what failed, without its value', () => {
    const { code, output } = run(ENV, ['production', '--prune'], {
      'secret set': (args) => (args[2] === 'MONGODB_URI' ? { status: 1, stderr: 'HTTP 422' } : {}),
      'secret list': { stdout: 'OLD_KEY\n' },
      'secret delete': { status: 1 }
    })
    assert.equal(code, 1)
    assert.match(output, /failed: HTTP 422/)
    assert.match(output, /failed to delete OLD_KEY/)
    assert.match(output, /Done: 2 of 3 set\./)
  })
})

describe('the command', () => {
  const script = fileURLToPath(new URL('./sync-github-env.mjs', import.meta.url))
  const runScript = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

  it('explains a wrong use and exits with 2', () => {
    const result = runScript([])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /give one GitHub environment name/)
  })

  it('names a missing file and exits with 2', () => {
    const result = runScript(['production', '--file', 'no-such-file.env'])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /no file no-such-file\.env/)
  })
})

describe('sync with the example file of the service', () => {
  it('sends the names of that file, and keeps those of packages/bot when it prunes', () => {
    const calls = []
    const files = {
      'x.env': 'DATABASE_URL=a\nPUBLISHER_BOT_TOKEN=b\n',
      'deploy/service/.env.example': 'DATABASE_URL=\n',
      '.env.example': 'PUBLISHER_BOT_TOKEN=\n'
    }
    const gh = (args) => {
      calls.push(args.join(' '))
      const listed = args[1] === 'list' && args[0] === 'secret' ? 'PUBLISHER_BOT_TOKEN\nSERVICE_VM_HOST\nOLD_KEY\n' : ''
      return { status: 0, stdout: listed, stderr: '' }
    }
    const written = []

    sync(parseArguments(['production', '--file', 'x.env', '--example', 'deploy/service/.env.example', '--prune']), {
      gh,
      readFile: (path) => files[path],
      write: (text) => written.push(text)
    })

    assert.ok(calls.includes('secret set DATABASE_URL --env production'))
    assert.ok(calls.includes('secret delete OLD_KEY --env production'))
    assert.ok(!calls.some((call) => /delete (PUBLISHER_BOT_TOKEN|SERVICE_VM_HOST)/.test(call)))
    assert.match(written.join(''), /skip PUBLISHER_BOT_TOKEN: not in deploy\/service\/\.env\.example/)
  })
})
