#!/usr/bin/env node
// `npm run --silent worktrees-clear -- <worktree>... [--dry-run]` (I-146): removes the worktrees of a wave's units once they have ended, so that several
// waves in a row do not fill the disk. A worktree is named by its folder or its path, and only one in the repository's worktrees folder is touched. Before
// it removes one, it checks without opening any file in it: not in use, no work that would be lost. An ignored env file never keeps a worktree (the main
// checkout holds every env file of the owner); the report notes only one whose name the main checkout lacks. A local branch goes only when merged.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, readlinkSync, statfsSync } from 'node:fs'
import { basename, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The folder of the worktrees of the agent runtime's sessions, from the root of the main checkout. */
export const WORKTREES_FOLDER = join('.claude', 'worktrees')
/** The integration branch that a merged branch is in. */
export const INTEGRATION = 'develop'
/** A process of the app's session: a session whose unit has ended may still hold its worktree as its folder, idle. */
export const SESSION_PROCESS = /claude/i
/** The app's wrapper of a session (I-170): `disclaimer --pgroup -- <path>/claude --args-from-env`; it holds the same folder as the session it starts. */
export const SESSION_WRAPPER = 'disclaimer'

/**
 * Whether `process` is the app's wrapper of a session: the program `disclaimer` whose command line, after the `--` that ends its own options, starts a program
 * named exactly `claude`. A wrapper of any other program, or one whose command line is unknown, is not.
 */
export function wrapsSession(process) {
  if (basename(process.command ?? '') !== SESSION_WRAPPER || !process.args) return false
  const wrapped = process.args
    .split(/\s--\s/)
    .slice(1)
    .join(' -- ')
  const program = wrapped.split(/\s-/)[0]
  return /^claude$/i.test(basename(program))
}

const isSession = (process) => SESSION_PROCESS.test(process.command) || wrapsSession(process)

/** Runs git in `cwd` and returns its output, trimmed. */
export const git = (cwd, args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** The worktrees git lists for a checkout: `[{ path, head, branch, locked }]`, the main checkout first. */
export function listWorktrees(cwd, run = git) {
  return run(cwd, ['worktree', 'list', '--porcelain'])
    .split(/\n\n+/)
    .filter(Boolean)
    .map((block) => {
      const field = (name) => block.match(new RegExp(`^${name}(?: (.*))?$`, 'm'))
      return {
        path: field('worktree')[1],
        head: field('HEAD')?.[1] ?? null,
        branch: field('branch')?.[1]?.replace(/^refs\/heads\//, '') ?? null,
        locked: Boolean(field('locked'))
      }
    })
}

/**
 * The processes of this machine with their working folder: `[{ pid, command, args, cwd }]` (`args` is the whole command line). Linux reads `/proc`, other systems ask `lsof`; a process whose folder
 * cannot be read is left out.
 */
export function processesWithFolders() {
  if (process.platform === 'linux') {
    return readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .flatMap((pid) => {
        try {
          return [
            {
              pid: Number(pid),
              command: (() => {
                try {
                  return basename(readlinkSync(`/proc/${pid}/exe`))
                } catch {
                  return readFileSync(`/proc/${pid}/comm`, 'utf8').trim()
                }
              })(),
              args: readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' ').trim(),
              cwd: readlinkSync(`/proc/${pid}/cwd`)
            }
          ]
        } catch {
          return []
        }
      })
  }
  let out
  try {
    out = execFileSync('lsof', ['-a', '-d', 'cwd', '-F', 'pcn'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch (error) {
    out = error.stdout ?? ''
  }
  const found = []
  let current = null
  for (const line of out.split('\n')) {
    if (line.startsWith('p')) {
      current = { pid: Number(line.slice(1)), command: '', args: '', cwd: '' }
      found.push(current)
    } else if (current && line.startsWith('c')) current.command = line.slice(1)
    else if (current && line.startsWith('n')) current.cwd = line.slice(1)
  }
  const listed = found.filter((each) => each.cwd)
  // lsof names a process by its title, which an agent's binary may set to its version: ps names it by its program, and gives its whole command line
  const psColumn = (field) =>
    new Map(
      execFileSync('ps', ['-o', `pid=,${field}=`, '-p', listed.map((each) => each.pid).join(',')], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      })
        .split('\n')
        .map((line) => line.trim().match(/^(\d+)\s+(.+)$/))
        .filter(Boolean)
        .map((match) => [Number(match[1]), match[2]])
    )
  try {
    const names = psColumn('comm')
    for (const each of listed) each.command = basename(names.get(each.pid) ?? each.command)
  } catch {
    // ps may refuse a list of processes that ended meanwhile; the titles of lsof stay
  }
  try {
    const lines = psColumn('args')
    for (const each of listed) each.args = lines.get(each.pid) ?? ''
  } catch {
    // without a command line a wrapper is not known to wrap a session, and keeps the worktree
  }
  return listed
}

const inside = (folder, path) => path === folder || path.startsWith(`${folder}${sep}`)

/** Whether a merged pull request of the host has `branch` with `tip` as its head (a squash merge leaves the branch out of the integration branch). */
export function mergedOnHost(cwd, branch, tip) {
  try {
    const out = execFileSync(
      'gh',
      ['pr', 'list', '--head', branch, '--state', 'merged', '--json', 'headRefOid', '-q', '.[].headRefOid'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    return out.split('\n').includes(tip)
  } catch {
    return false
  }
}

/** The free space of the disk that holds `path`, in bytes. */
export function freeBytes(path) {
  const stats = statfsSync(path)
  return stats.bavail * stats.bsize
}

const gigabytes = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`

// Why a worktree must be kept, or null: in use, or holding work that is on no remote
function keepReason(tree, { main, here, processes, run }) {
  if (tree.path === main) return 'the main checkout'
  if (inside(tree.path, here)) return 'the worktree this command runs in (the orchestrator)'
  if (!inside(join(main, WORKTREES_FOLDER), tree.path)) return `outside ${WORKTREES_FOLDER}`
  if (tree.locked) return 'locked'
  if (!existsSync(tree.path)) return null
  const users = processes.filter((each) => inside(tree.path, each.cwd) && !isSession(each))
  if (users.length) return `in use by ${users.map((each) => `${each.command || 'a process'} (${each.pid})`).join(', ')}`
  const changes = run(tree.path, ['status', '--porcelain'])
  if (changes) return `uncommitted changes (${changes.split('\n').length} path(s))`
  const unpushed = run(tree.path, ['rev-list', 'HEAD', '--not', '--remotes'])
  if (unpushed) return `${unpushed.split('\n').length} commit(s) on no remote branch`
  return null
}

// The ignored env files of a worktree (never opened, listed by git) whose names the main checkout lacks
function envNotes(tree, main, run) {
  if (!existsSync(tree.path)) return []
  return run(tree.path, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'])
    .split('\n')
    .filter((path) => path && /^\.env/.test(basename(path)) && basename(path) !== '.env.example' && !path.endsWith('/'))
    .filter((path) => !existsSync(join(main, path)))
}

/**
 * Clears the named worktrees. `names` are folders of the worktrees folder or paths. Returns `{ removed, kept, branches, notes, free }` and does nothing with
 * `dryRun`. The seams (`run`, `processes`, `merged`, `free`) are git, the processes of the machine, the host's merged pull requests and the free space.
 */
export function clearWorktrees({
  cwd = process.cwd(),
  names,
  dryRun = false,
  run = git,
  processes = processesWithFolders,
  merged = mergedOnHost,
  free = freeBytes
}) {
  const trees = listWorktrees(cwd, run)
  const main = trees[0].path
  const here = resolve(run(cwd, ['rev-parse', '--show-toplevel']))
  const before = free(main)
  const seen = processes()
  const result = {
    removed: [],
    kept: [],
    branches: { deleted: [], kept: [] },
    notes: [],
    free: { before, after: before }
  }
  for (const name of names) {
    const wanted = resolve(name.includes(sep) ? name : join(main, WORKTREES_FOLDER, name))
    const tree = trees.find((each) => each.path === wanted)
    if (!tree) {
      result.kept.push({ path: wanted, reason: 'not a worktree of this repository' })
      continue
    }
    const reason = keepReason(tree, { main, here, processes: seen, run })
    if (reason) {
      result.kept.push({ path: tree.path, reason })
      continue
    }
    for (const path of envNotes(tree, main, run))
      result.notes.push(
        `${relative(main, tree.path)}: ${path} goes with it; the main checkout has no file of that name`
      )
    if (!dryRun) {
      try {
        run(main, ['worktree', 'remove', '--force', tree.path])
      } catch (error) {
        result.kept.push({ path: tree.path, reason: `git refused: ${String(error.stderr ?? error.message).trim()}` })
        continue
      }
    }
    result.removed.push(tree.path)
    if (!tree.branch) continue
    const ancestor = (() => {
      try {
        run(main, ['merge-base', '--is-ancestor', tree.branch, `origin/${INTEGRATION}`])
        return true
      } catch {
        return false
      }
    })()
    if (ancestor || merged(main, tree.branch, tree.head)) {
      if (!dryRun) run(main, ['branch', '-D', tree.branch])
      result.branches.deleted.push(tree.branch)
    } else result.branches.kept.push(`${tree.branch} (not merged)`)
  }
  if (!dryRun) {
    run(main, ['worktree', 'prune'])
    result.free.after = free(main)
  }
  return result
}

/** The report of a clearing, a line each. */
export function reportLines(result, main, dryRun = false) {
  const name = (path) => relative(main, path) || path
  return [
    `${dryRun ? 'Would remove' : 'Removed'} ${result.removed.length}: ${result.removed.map(name).join(', ') || 'none'}.`,
    `Kept ${result.kept.length}${result.kept.length ? `: ${result.kept.map((each) => `${name(each.path)} (${each.reason})`).join('; ')}` : ''}.`,
    `Branches ${dryRun ? 'to delete' : 'deleted'}: ${result.branches.deleted.join(', ') || 'none'}; kept: ${result.branches.kept.join(', ') || 'none'}.`,
    ...result.notes.map((note) => `Note: ${note}.`),
    `Free space: ${gigabytes(result.free.before)} before, ${gigabytes(result.free.after)} after.`
  ]
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const names = args.filter((arg) => !arg.startsWith('--'))
  if (!names.length) {
    process.stdout.write('Usage: npm run --silent worktrees-clear -- <worktree>... [--dry-run]\n')
    process.exitCode = 2
  } else {
    try {
      const result = clearWorktrees({ names, dryRun: args.includes('--dry-run') })
      const main = listWorktrees(process.cwd())[0].path
      process.stdout.write(`${reportLines(result, main, args.includes('--dry-run')).join('\n')}\n`)
    } catch (error) {
      process.stderr.write(`${error.message}\n`)
      process.exitCode = 1
    }
  }
}
