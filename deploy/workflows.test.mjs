// Checks of the CI definitions that reach the VM: third-party actions pinned to a full commit; the hosted-process workflow started by hand
// only, and the deployment on a push to main, both in the environment production, reading no secret but its own. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Kind, kindOf, parseEnvFile, WORKFLOW_SECRETS, WORKFLOW_VARIABLES } from './sync-github-env.mjs'

const WORKFLOWS = fileURLToPath(new URL('../.github/workflows/', import.meta.url))
const EXAMPLE = fileURLToPath(new URL('../.env.example', import.meta.url))
const read = (name) => readFileSync(`${WORKFLOWS}${name}`, 'utf8')

describe('the workflows', () => {
  it('pin every action to a full commit, with the version in a comment', () => {
    for (const name of readdirSync(WORKFLOWS).filter((file) => /\.ya?ml$/.test(file))) {
      for (const [line] of read(name).matchAll(/^\s*(?:- )?uses:.*$/gm)) {
        assert.match(line, /uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${name}: ${line.trim()}`)
      }
    }
  })
})

describe('hosted-process.yml', () => {
  const workflow = read('hosted-process.yml')

  it('is started by hand only, with the action stop, start or status', () => {
    const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:'))
    assert.deepEqual(
      [...triggers.matchAll(/^ {2}(\w+):/gm)].map(([, trigger]) => trigger),
      ['workflow_dispatch']
    )
    assert.match(workflow, /options: \[status, stop, start\]/)
  })

  it('has a concurrency group of its own, so a deployment never drops a queued stop or start', () => {
    assert.match(workflow, /^concurrency:\n {2}group: vm-hold\n {2}cancel-in-progress: false$/m)
    assert.doesNotMatch(read('deploy.yml'), /group: vm-hold/)
  })

  it('runs in the environment production with read-only rights', () => {
    assert.match(workflow, /^ {4}environment: production$/m)
    assert.match(workflow, /^permissions:\n {2}contents: read\n/m)
    assert.doesNotMatch(workflow, /secrets: inherit|GITHUB_TOKEN|github\.token/)
  })

  it('reads only the SSH secrets of its environment, which the environment sync keeps', () => {
    const used = new Set([...workflow.matchAll(/secrets\.(\w+)/g)].map(([, name]) => name))
    assert.deepEqual([...used].sort(), [...WORKFLOW_SECRETS].sort())
  })

  it('checks the host key and asks the forced command of the VM for hold.sh with the action', () => {
    assert.match(workflow, /StrictHostKeyChecking=yes/)
    assert.match(workflow, /UserKnownHostsFile="\$dir\/known_hosts"/)
    assert.match(workflow, /"\$VM_USER@\$VM_HOST" hold\.sh "\$ACTION"$/m)
    assert.match(workflow, /ACTION: \$\{\{ inputs\.action \}\}/)
  })
})

describe('deploy.yml', () => {
  const workflow = read('deploy.yml')
  const names = [...parseEnvFile(readFileSync(EXAMPLE, 'utf8')).keys()]
  const used = (context) =>
    new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.(\\w+)`, 'g'))].map(([, name]) => name))

  it('runs on a push to the default branch main and by hand, one deployment of the VM at a time', () => {
    const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:'))
    assert.deepEqual(
      [...triggers.matchAll(/^ {2}(\w+):/gm)].map(([, trigger]) => trigger),
      ['push', 'workflow_dispatch']
    )
    assert.match(triggers, /^ {4}branches: \[develop, main\]$/m)
    assert.match(workflow, /^ {4}if: github\.ref_name == github\.event\.repository\.default_branch$/m)
    assert.match(workflow, /^ {4}concurrency:\n {6}group: vm-deployment\n {6}cancel-in-progress: false$/m)
  })

  it('runs in the environment production, and may only read the sources and push the image', () => {
    assert.match(workflow, /^ {4}environment: production$/m)
    assert.match(workflow, /^permissions:\n {2}contents: read\n {2}packages: write\n\n/m)
    assert.doesNotMatch(workflow, /secrets: inherit|toJSON\(secrets\)|toJSON\(vars\)|secrets\.GITHUB_TOKEN/)
  })

  it('reads only the secrets of its environment: those of .env.example and the SSH secrets', () => {
    const secrets = names.filter((name) => kindOf(name) === Kind.Secret)
    assert.deepEqual([...used('secrets')].sort(), [...secrets, ...WORKFLOW_SECRETS].sort())
  })

  it('reads the variables of .env.example and the platform, which the environment sync keeps', () => {
    const variables = names.filter((name) => kindOf(name) === Kind.Variable)
    assert.deepEqual([...used('vars')].sort(), [...variables, ...WORKFLOW_VARIABLES].sort())
  })

  it('passes every name of .env.example under its own name to deploy/env-file.mjs', () => {
    const step = workflow.slice(
      workflow.indexOf('- name: Write the environment file'),
      workflow.indexOf('deploy/env-file.mjs')
    )
    for (const name of names) {
      const context = kindOf(name) === Kind.Secret ? 'secrets' : 'vars'
      assert.match(step, new RegExp(`^ {10}${name}: \\$\\{\\{ ${context}\\.${name} \\}\\}$`, 'm'), name)
    }
  })

  it('builds for the platform of the VM, tagged with the commit and the version', () => {
    assert.match(workflow, /docker buildx build --platform "\$VM_PLATFORM" --push/)
    assert.match(workflow, /--tag "\$image:\$GITHUB_SHA" --tag "\$image:\$version"/)
    assert.match(workflow, /image="ghcr\.io\/\$\{GITHUB_REPOSITORY_OWNER,,\}\/news-bot"/)
  })

  it('checks the host key and asks the forced command of the VM for update.sh with the commit', () => {
    assert.match(workflow, /StrictHostKeyChecking=yes/)
    assert.match(workflow, /"\$VM_USER@\$VM_HOST" update\.sh "\$GITHUB_SHA"/)
    assert.match(workflow, /^ {8}if: always\(\)\n {8}run: rm -f "\$RUNNER_TEMP\/news-bot\.env"$/m)
  })

  it('says in its summary when the process is held', () => {
    assert.match(workflow, /grep -q '\^news-bot is held'/)
    assert.match(
      readFileSync(fileURLToPath(new URL('./update.sh', import.meta.url)), 'utf8'),
      /echo "news-bot is held \(/
    )
  })
})
