#!/usr/bin/env node
// Copies the values of an environment file (`.env.<environment>`, for example `.env.production`) into the GitHub environment of the same name: the tokens, keys and connection strings as
// secrets, the rest as variables, which a deployment job reads. It prints names only, never a value, and hands each value to the GitHub CLI on
// its standard input, so a value never appears in a command line, a shell history or this output. GitHub never shows a secret again: keep your
// own copy of the file.
//
// Usage: node deploy/sync-github-env.mjs <environment> [--file .env.<environment>] [--example .env.example] [--repo owner/name] [--exclude NAME,NAME] [--only NAME,NAME] [--create] [--prune] [--dry-run]
//   --file     the environment file to read (default: .env.<environment>, for example .env.production)
//   --example  the file that names what is sent (default: .env.example; the service's is deploy/service/.env.example)
//   --repo     the repository (default: the one of the current folder, as the GitHub CLI finds it)
//   --exclude  names to leave out, for example the local paths of the `*_FILE` variables
//   --only     send these names alone (a file that holds more names than the release needs, such as the values of the owner's whole list)
//   --create   create the GitHub environment when it does not exist
//   --prune    delete the secrets and variables of the GitHub environment that the file does not name, except those of the workflows themselves
//   --dry-run  print what would change and change nothing
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The kinds of value a GitHub environment holds. */
export const Kind = { Secret: 'secret', Variable: 'variable' }

/** The names whose values are secret: tokens, keys, passwords and connection strings, which carry credentials. */
const SECRET_NAME =
  /(TOKEN|KEYS?|SECRET|PASSWORD|URI|DATABASE_URL|KEY_ID|ENDPOINT|BUCKET|POOL_ID|CLIENT_ID|ALARM_TELEGRAM_CHAT|LEGAL_(OPERATOR_(NAME|ADDRESS)|CONTACT_EMAIL))$/
const NAME = /^[A-Z_][A-Z0-9_]*$/
const ENVIRONMENT = /^[\w.-]+$/
const EXAMPLE_FILE = '.env.example'
/** The example files of the deployments that share the environment production: --prune keeps the names of the one not synced. */
export const EXAMPLE_FILES = Object.freeze([EXAMPLE_FILE, 'deploy/service/.env.example'])

/** The secrets the workflows reach the VM with (.github/workflows/hosted-process.yml and deploy.yml); no environment file names them, so --prune keeps them. */
export const BOT_VM_SECRETS = Object.freeze(['VM_SSH_KEY', 'VM_HOST', 'VM_USER', 'VM_HOST_KEY'])
/** Those of the service's server, and of the one that takes over from it. */
export const SERVICE_VM_SECRETS = Object.freeze([
  'SERVICE_VM_SSH_KEY',
  'SERVICE_VM_USER',
  'SERVICE_VM_HOST',
  'SERVICE_VM_HOST_KEY',
  'SERVICE_NEXT_VM_HOST',
  'SERVICE_NEXT_VM_HOST_KEY'
])
export const WORKFLOW_SECRETS = Object.freeze([...BOT_VM_SECRETS, ...SERVICE_VM_SECRETS])

/** The variables of the workflows themselves (.github/workflows/deploy.yml: the platform of the VM's image); --prune keeps them too. */
export const WORKFLOW_VARIABLES = Object.freeze(['VM_PLATFORM'])

/** Thrown for a wrong use or a refused change; its message names no value. */
export class SyncError extends Error {}

/**
 * Reads the `KEY=value` lines of an environment file as Docker Compose does: blank lines and `#` comments are skipped, an `export ` prefix is
 * dropped, matching quotes around a value are removed, and an unquoted value ends before a ` #` comment.
 */
export function parseEnvFile(text) {
  const entries = new Map()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) {
      continue
    }
    const separator = line.indexOf('=')
    if (separator <= 0) {
      continue
    }
    const name = line
      .slice(0, separator)
      .replace(/^export\s+/, '')
      .trim()
    if (!NAME.test(name)) {
      continue
    }
    entries.set(name, valueOf(line.slice(separator + 1).trim()))
  }
  return entries
}

function valueOf(raw) {
  const quote = raw[0]
  if ((quote === '"' || quote === "'") && raw.length >= 2 && raw.endsWith(quote)) {
    return raw.slice(1, -1)
  }
  const comment = raw.search(/\s#/)
  return (comment < 0 ? raw : raw.slice(0, comment)).trim()
}

/** Whether a name holds a secret value. */
export function kindOf(name) {
  return SECRET_NAME.test(name) ? Kind.Secret : Kind.Variable
}

/**
 * What to send: the names of the file that the example file also names, less the excluded and the empty ones, each with its kind, and with `only`
 * (a set, none for all) no others; and what is left out, by name, with why.
 */
export function planSync(entries, knownNames, excluded, exampleFile = EXAMPLE_FILE, only = null) {
  const send = []
  const skipped = []
  for (const [name, value] of entries) {
    if (excluded.has(name)) {
      skipped.push({ name, reason: 'excluded' })
    } else if (only && !only.has(name)) {
      skipped.push({ name, reason: 'not chosen by --only' })
    } else if (!knownNames.has(name)) {
      skipped.push({ name, reason: `not in ${exampleFile}` })
    } else if (value === '') {
      skipped.push({ name, reason: 'empty' })
    } else {
      send.push({ name, kind: kindOf(name), value })
    }
  }
  return { send, skipped }
}

/** Reads the arguments; throws a `SyncError` for a wrong use. */
export function parseArguments(argv) {
  const options = {
    file: undefined,
    repo: undefined,
    excluded: new Set(),
    only: null,
    create: false,
    prune: false,
    dryRun: false
  }
  const positional = []
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]
    const valueAfter = () => {
      const value = argv[++index]
      if (value === undefined || value.startsWith('--')) {
        throw new SyncError(`${argument} needs a value`)
      }
      return value
    }
    if (argument === '--file') options.file = valueAfter()
    else if (argument === '--example') options.example = valueAfter()
    else if (argument === '--repo') options.repo = valueAfter()
    else if (argument === '--exclude')
      valueAfter()
        .split(',')
        .filter(Boolean)
        .forEach((name) => options.excluded.add(name.trim()))
    else if (argument === '--only') {
      const names = valueAfter()
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
      if (names.length === 0) throw new SyncError('--only needs at least one name')
      options.only = new Set(names)
    } else if (argument === '--create') options.create = true
    else if (argument === '--prune') options.prune = true
    else if (argument === '--dry-run') options.dryRun = true
    else if (argument.startsWith('--')) throw new SyncError(`unknown option ${argument}`)
    else positional.push(argument)
  }
  if (options.only && options.prune)
    throw new SyncError('--prune deletes what the file does not name, so it is not used with --only')
  if (positional.length !== 1 || !ENVIRONMENT.test(positional[0])) {
    throw new SyncError('give one GitHub environment name, for example: node deploy/sync-github-env.mjs production')
  }
  return { ...options, environment: positional[0], file: options.file ?? `.env.${positional[0]}` }
}

/** Calls the GitHub CLI; `input` goes to its standard input. */
function runGh(args, input) {
  const result = spawnSync('gh', args, { input: input ?? '', encoding: 'utf8' })
  if (result.error) {
    throw new SyncError(`the GitHub CLI could not be run (${result.error.message}); install it and run gh auth login`)
  }
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

/**
 * Syncs the file into the GitHub environment. `deps` gives the GitHub CLI, the file reader and the output, so that a test passes fakes.
 * Returns the exit code.
 */
export function sync(options, deps) {
  const { gh, readFile, write } = deps
  const repoArgs = options.repo ? ['--repo', options.repo] : []
  const target = ['--env', options.environment, ...repoArgs]

  const entries = parseEnvFile(readFile(options.file))
  const namesOf = (file) => [...parseEnvFile(readFile(file) ?? '').keys()]
  const example = options.example ?? EXAMPLE_FILE
  const { send, skipped } = planSync(entries, new Set(namesOf(example)), options.excluded, example, options.only)
  // A deployment whose example file is not here names nothing to keep
  const others = EXAMPLE_FILES.filter((file) => file !== example).flatMap((file) => {
    try {
      return namesOf(file)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return []
    }
  })

  const repoPath = options.repo ?? '{owner}/{repo}'
  const exists = gh(['api', `repos/${repoPath}/environments/${options.environment}`, '--silent'])
  if (exists.status !== 0) {
    if (!options.create) {
      throw new SyncError(
        `the GitHub environment "${options.environment}" was not found (or the repository could not be read); add --create to create it`
      )
    }
    write(`create the environment ${options.environment}\n`)
    if (!options.dryRun) {
      const created = gh([
        'api',
        '--method',
        'PUT',
        `repos/${repoPath}/environments/${options.environment}`,
        '--silent'
      ])
      if (created.status !== 0) {
        throw new SyncError(`the environment could not be created: ${created.stderr.trim()}`)
      }
    }
  }

  const prefix = options.dryRun ? 'would set' : 'set'
  let setFailures = 0
  let deleteFailures = 0
  for (const { name, kind, value } of send) {
    write(`${prefix} ${kind} ${name}\n`)
    if (options.dryRun) {
      continue
    }
    // The value goes on standard input only, never as an argument
    const result = gh([kind, 'set', name, ...target], value)
    if (result.status !== 0) {
      setFailures++
      write(`  failed: ${result.stderr.trim()}\n`)
    }
  }
  for (const { name, reason } of skipped) {
    write(`skip ${name}: ${reason}\n`)
  }

  // What the workflows and the other deployment hold is never an extra
  const kept = new Set([
    ...send.map(({ name, kind }) => `${kind}:${name}`),
    ...WORKFLOW_SECRETS.map((name) => `${Kind.Secret}:${name}`),
    ...WORKFLOW_VARIABLES.map((name) => `${Kind.Variable}:${name}`),
    ...others.map((name) => `${kindOf(name)}:${name}`)
  ])
  for (const kind of [Kind.Secret, Kind.Variable]) {
    const listed = exists.status === 0 ? gh([kind, 'list', ...target, '--json', 'name', '--jq', '.[].name']) : undefined
    const names = listed?.status === 0 ? listed.stdout.split('\n').filter(Boolean) : []
    for (const name of names.filter((listedName) => !kept.has(`${kind}:${listedName}`))) {
      if (!options.prune) {
        write(`extra ${kind} ${name} in GitHub, not in the file (--prune deletes it)\n`)
        continue
      }
      write(`${options.dryRun ? 'would delete' : 'delete'} ${kind} ${name}\n`)
      if (!options.dryRun && gh([kind, 'delete', name, ...target]).status !== 0) {
        deleteFailures++
        write(`  failed to delete ${name}\n`)
      }
    }
  }

  write(
    `${options.dryRun ? 'Dry run: nothing changed.' : `Done: ${String(send.length - setFailures)} of ${String(send.length)} set.`} ` +
      `Restrict the environment to the branch main (Settings → Environments → ${options.environment} → Deployment branches).\n`
  )
  return setFailures + deleteFailures === 0 ? 0 : 1
}

function main() {
  const write = (text) => process.stdout.write(text)
  try {
    const options = parseArguments(process.argv.slice(2))
    process.exitCode = sync(options, { gh: runGh, readFile: (path) => readFileSync(path, 'utf8'), write })
  } catch (error) {
    if (!(error instanceof SyncError) && error?.code !== 'ENOENT') {
      throw error
    }
    process.stderr.write(
      `sync-github-env: ${error instanceof SyncError ? error.message : `no file ${String(error.path)}`}\n`
    )
    process.exitCode = 2
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
