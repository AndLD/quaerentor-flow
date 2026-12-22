// ESLint of the whole repository, one process per workspace and one for the rest (I-156). A single `eslint .` over the typed rules peaks at
// about 4.7 GB, which runs out of Node's heap on the CI's runner now and then; each group alone peaks at about 2.3 GB at most, and the groups
// together lint exactly the files that `eslint .` does: the rest group ignores every workspace, so a file is linted once and none is missed.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))

/** The workspace folders of a package.json's `workspaces`, a trailing `/*` standing for each folder with a package.json. */
export function workspaceFolders(patterns, folderExists, listFolders) {
  return patterns.flatMap((pattern) =>
    pattern.endsWith('/*')
      ? listFolders(pattern.slice(0, -2))
          .map((name) => `${pattern.slice(0, -2)}/${name}`)
          .filter(folderExists)
      : [pattern]
  )
}

/** The arguments of each ESLint run: one per workspace folder, then the rest of the repository with every workspace ignored. */
export function eslintRuns(folders) {
  return [
    ...folders.map((folder) => [folder]),
    ['.', ...folders.flatMap((folder) => ['--ignore-pattern', `${folder}/**`])]
  ]
}

function main() {
  const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const folders = workspaceFolders(
    workspaces,
    (folder) => existsSync(join(root, folder, 'package.json')),
    (parent) => readdirSync(join(root, parent))
  )
  const eslint = join(dirname(createRequire(import.meta.url).resolve('eslint/package.json')), 'bin', 'eslint.js')
  for (const args of eslintRuns(folders)) {
    const { status } = spawnSync(process.execPath, [eslint, ...args], { cwd: root, stdio: 'inherit' })
    if (status !== 0) process.exit(status ?? 1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
