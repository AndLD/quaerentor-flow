import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eslintRuns, workspaceFolders } from './eslint-by-workspace.mjs'

test('a trailing /* stands for each folder that has a package.json', () => {
  const folders = workspaceFolders(
    ['packages/kernel', 'apps/*'],
    (folder) => folder !== 'apps/docs',
    () => ['api', 'docs', 'web']
  )
  assert.deepEqual(folders, ['packages/kernel', 'apps/api', 'apps/web'])
})

test('each workspace is linted alone, then the rest with every workspace ignored', () => {
  assert.deepEqual(eslintRuns(['packages/kernel', 'apps/web']), [
    ['packages/kernel'],
    ['apps/web'],
    ['.', '--ignore-pattern', 'packages/kernel/**', '--ignore-pattern', 'apps/web/**']
  ])
})

test('with no workspace the whole repository is one run', () => {
  assert.deepEqual(eslintRuns([]), [['.']])
})
