// The install of the build stage of the service's images (I-50). npm does not fail when a package that the lockfile marks optional cannot be
// downloaded, and the native binaries of Next.js and of other tools are such packages: without them the build fails later, or the image differs.
// So the install is checked and repeated, and the build stops here with the names when a package is still missing.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const ATTEMPTS = 3

// The base image is Debian, so a binary for another C library is never loaded
const OTHER_LIBC = 'musl'

/** The folders of the packages of a lockfile that hold a native binary for this platform */
export function nativePackages(lock, { platform, arch }) {
  return Object.entries(lock.packages)
    .filter(([, entry]) => entry.os?.includes(platform) && entry.cpu?.includes(arch))
    .filter(([folder, entry]) => (entry.libc ? !entry.libc.includes(OTHER_LIBC) : !folder.includes(OTHER_LIBC)))
    .map(([folder]) => folder)
}

/** Runs the install until no package is missing, at most `attempts` times; an install that fails is not repeated */
export function install({ run, missing, report, attempts = ATTEMPTS }) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    run()
    const names = missing()
    if (names.length === 0) return
    report(`install, attempt ${attempt} of ${attempts}: npm left out ${names.join(', ')}`)
  }
  throw new Error(
    `install: a native package is still missing after ${attempts} attempts; its download fails (see the npm log)`
  )
}

function npmCi() {
  const { status } = spawnSync('npm', ['ci', '--ignore-scripts'], { stdio: 'inherit' })
  if (status !== 0) throw new Error(`install: npm ci failed with status ${status}`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const expected = nativePackages(JSON.parse(readFileSync('package-lock.json', 'utf8')), process)
  const missing = () => expected.filter((folder) => !existsSync(`${folder}/package.json`))
  try {
    install({ run: npmCi, missing, report: (line) => process.stderr.write(`${line}\n`) })
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
