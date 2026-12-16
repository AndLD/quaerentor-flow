// The install of the build stages of the service's images (I-50, I-51). Two failures of a download are repeated, within the same bound:
// `npm ci` failing for the network's reason, and npm leaving out a package that the lockfile marks optional, which it does not report (the
// native binaries of Next.js and of other tools are such packages: without them the build fails later, or the image differs). Any other
// failure stops the build at once. Arguments are passed to `npm ci`; an install narrowed by them is not checked for native packages.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const ATTEMPTS = 3
/** How long a download may stand still before npm gives it up; npm waits 5 minutes by default */
export const FETCH_TIMEOUT_MS = 90_000

// The codes that npm prints for a failure of the network or of the registry, not of the project
const NETWORK_FAILURE =
  /^npm error code (EIDLETIMEOUT|ETIMEDOUT|ERR_SOCKET_TIMEOUT|ECONNRESET|ECONNREFUSED|ECONNABORTED|EPIPE|EAI_AGAIN|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|E429|E5\d\d)$/m

// The base image is Debian, so a binary for another C library is never loaded
const OTHER_LIBC = 'musl'

/** The folders of the packages of a lockfile that hold a native binary for this platform */
export function nativePackages(lock, { platform, arch }) {
  return Object.entries(lock.packages)
    .filter(([, entry]) => entry.os?.includes(platform) && entry.cpu?.includes(arch))
    .filter(([folder, entry]) => (entry.libc ? !entry.libc.includes(OTHER_LIBC) : !folder.includes(OTHER_LIBC)))
    .map(([folder]) => folder)
}

/** The network's code of a failed `npm ci`, from what it wrote to its error output; undefined for another failure */
export function networkFailure(errorOutput) {
  return NETWORK_FAILURE.exec(errorOutput)?.[1]
}

/**
 * Runs the install until it succeeds with no package missing, at most `attempts` times.
 * `run` returns the reason of a failure that another attempt may mend, and throws for any other.
 */
export function install({ run, missing, report, attempts = ATTEMPTS }) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const failure = run() ?? leftOut(missing())
    if (!failure) return
    report(`install, attempt ${attempt} of ${attempts}: ${failure}`)
  }
  throw new Error(`install: not complete after ${attempts} attempts; a download fails (see the npm log)`)
}

function leftOut(names) {
  return names.length === 0 ? undefined : `npm left out ${names.join(', ')}`
}

function npmCi(args) {
  const { status, stderr } = spawnSync(
    'npm',
    ['ci', '--ignore-scripts', `--fetch-timeout=${FETCH_TIMEOUT_MS}`, ...args],
    { stdio: ['inherit', 'inherit', 'pipe'], encoding: 'utf8', maxBuffer: Infinity }
  )
  process.stderr.write(stderr ?? '')
  if (status === 0) return undefined
  const code = networkFailure(stderr ?? '')
  if (code) return `npm ci failed with ${code}`
  throw new Error(`install: npm ci failed with status ${status}`)
}

function expectedPackages(args) {
  if (args.length > 0) return []
  return nativePackages(JSON.parse(readFileSync('package-lock.json', 'utf8')), process)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const expected = expectedPackages(args)
  const missing = () => expected.filter((folder) => !existsSync(`${folder}/package.json`))
  try {
    install({ run: () => npmCi(args), missing, report: (line) => process.stderr.write(`${line}\n`) })
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
