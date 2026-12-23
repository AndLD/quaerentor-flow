// The tests of the clearing of a wave's worktrees (I-146), on scratch repositories: what is removed, what is kept and why, and the branches.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import {
  WORKTREES_FOLDER,
  clearWorktrees,
  git,
  listWorktrees,
  processesWithFolders,
  reportLines,
  wrapsSession
} from './clear.mjs'

let root
let main
const tree = (name) => join(main, WORKTREES_FOLDER, name)
const add = (name, branch) => git(main, ['worktree', 'add', '-q', '-b', branch, tree(name), 'origin/develop'])
const commit = (cwd, file) => {
  writeFileSync(join(cwd, file), `${file}\n`)
  git(cwd, ['add', file])
  git(cwd, ['commit', '-q', '-m', `add ${file}`])
}

before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'worktrees-clear-')))
  const remote = join(root, 'remote.git')
  main = join(root, 'main')
  git(root, ['init', '-q', '--bare', '-b', 'develop', remote])
  mkdirSync(main)
  git(main, ['init', '-q', '-b', 'develop'])
  git(main, ['config', 'user.email', 'test@example.com'])
  git(main, ['config', 'user.name', 'Test'])
  writeFileSync(join(main, '.gitignore'), '.env*\n!.env.example\n.claude/\nnode_modules/\n')
  commit(main, 'README.md')
  git(main, ['add', '.gitignore'])
  git(main, ['commit', '-q', '-m', 'ignore'])
  git(main, ['remote', 'add', 'origin', remote])
  git(main, ['push', '-q', '-u', 'origin', 'develop'])
  writeFileSync(join(main, '.env.flow'), 'never read\n')
})

after(() => rmSync(root, { recursive: true, force: true }))

describe('clearing the worktrees of a wave', () => {
  it('removes a clean ended worktree, with its ignored env files, and deletes its merged branch', () => {
    add('clean', 'chore/clean')
    add('env', 'chore/env')
    writeFileSync(join(tree('env'), '.env.manual'), 'never read\n')
    writeFileSync(join(tree('env'), '.env.flow'), 'never read\n')
    mkdirSync(join(tree('env'), 'node_modules'))
    writeFileSync(join(tree('env'), 'node_modules', 'x.js'), '')
    const result = clearWorktrees({ cwd: main, names: ['clean', tree('env')], merged: () => false })
    assert.deepEqual(result.removed, [tree('clean'), tree('env')])
    assert.deepEqual(result.kept, [])
    assert.ok(!existsSync(tree('clean')) && !existsSync(tree('env')))
    assert.deepEqual(result.branches.deleted, ['chore/clean', 'chore/env'])
    assert.equal(git(main, ['branch', '--list', 'chore/clean']), '')
    assert.deepEqual(result.notes, [
      '.claude/worktrees/env: .env.manual goes with it; the main checkout has no file of that name'
    ])
    assert.equal(listWorktrees(main).length, 1)
  })

  it('keeps a worktree with an uncommitted change or a commit on no remote branch, and names why', () => {
    add('dirty', 'chore/dirty')
    writeFileSync(join(tree('dirty'), 'README.md'), 'changed\n')
    add('unpushed', 'chore/unpushed')
    commit(tree('unpushed'), 'work.txt')
    const result = clearWorktrees({ cwd: main, names: ['dirty', 'unpushed'], merged: () => false })
    assert.deepEqual(result.removed, [])
    assert.match(result.kept[0].reason, /uncommitted changes/)
    assert.match(result.kept[1].reason, /1 commit\(s\) on no remote branch/)
    assert.ok(existsSync(tree('dirty')) && existsSync(tree('unpushed')))
  })

  it('keeps a worktree that a process holds as its folder', async () => {
    add('busy', 'chore/busy')
    const child = spawn('sleep', ['30'], { cwd: tree('busy'), stdio: 'ignore' })
    await new Promise((done) => child.once('spawn', done))
    try {
      const result = clearWorktrees({ cwd: main, names: ['busy'], merged: () => false })
      assert.deepEqual(result.removed, [])
      assert.match(result.kept[0].reason, new RegExp(`in use by sleep \\(${child.pid}\\)`))
    } finally {
      child.kill()
    }
  })

  it('does not count an idle session of the app whose unit has ended as a use', () => {
    add('idle', 'chore/idle')
    const processes = () => [{ pid: 1, command: 'claude', cwd: tree('idle') }]
    const result = clearWorktrees({ cwd: main, names: ['idle'], processes, merged: () => false })
    assert.deepEqual(result.removed, [tree('idle')])
  })

  describe("the wrapper of the app's session (I-170)", () => {
    const DISCLAIMER = '/Applications/Claude.app/Contents/Helpers/disclaimer'
    const SESSION = '/Users/x/Library/Application Support/Claude/claude-code/a/claude.app/Contents/MacOS/claude'
    const wrapper = (cwd, wrapped = SESSION, tail = '--args-from-env') => ({
      pid: 2,
      command: 'disclaimer',
      args: `${DISCLAIMER} --pgroup -- ${wrapped} ${tail}`,
      cwd
    })

    it('removes a worktree held only by the wrapper and the session it wraps', () => {
      add('wrapped', 'chore/wrapped')
      const processes = () => [
        wrapper(tree('wrapped')),
        { pid: 3, command: 'claude', args: SESSION, cwd: tree('wrapped') }
      ]
      const result = clearWorktrees({ cwd: main, names: ['wrapped'], processes, merged: () => false })
      assert.deepEqual(result.removed, [tree('wrapped')])
    })

    it('keeps a worktree that the wrapper holds with one more process, and names that process', () => {
      add('wrapped-more', 'chore/wrapped-more')
      const processes = () => [
        wrapper(tree('wrapped-more')),
        { pid: 3, command: 'claude', args: SESSION, cwd: tree('wrapped-more') },
        { pid: 4, command: 'zsh', args: '-zsh', cwd: join(tree('wrapped-more'), 'src') }
      ]
      const result = clearWorktrees({ cwd: main, names: ['wrapped-more'], processes, merged: () => false })
      assert.deepEqual(result.removed, [])
      assert.match(result.kept[0].reason, /^in use by zsh \(4\)$/)
    })

    it('keeps a worktree held by a wrapper of another program, or by one whose command line is unknown', () => {
      add('other', 'chore/other')
      add('unknown', 'chore/unknown')
      const processes = () => [
        wrapper(tree('other'), '/usr/bin/sleep', '30'),
        wrapper(tree('other'), '/opt/tools/claude-helper'),
        { ...wrapper(tree('unknown')), args: '' }
      ]
      const result = clearWorktrees({ cwd: main, names: ['other', 'unknown'], processes, merged: () => false })
      assert.deepEqual(result.removed, [])
      assert.match(result.kept[0].reason, /^in use by disclaimer \(2\), disclaimer \(2\)$/)
      assert.match(result.kept[1].reason, /^in use by disclaimer \(2\)$/)
    })

    it('knows a wrapper of a session by its command line only', () => {
      assert.equal(wrapsSession(wrapper('/x')), true)
      assert.equal(wrapsSession(wrapper('/x', '/usr/local/bin/claude')), true)
      assert.equal(wrapsSession(wrapper('/x', '/usr/bin/sleep', '30')), false)
      assert.equal(wrapsSession(wrapper('/x', '/usr/bin/node', '--eval claude')), false)
      assert.equal(wrapsSession({ ...wrapper('/x'), command: 'node' }), false)
      assert.equal(wrapsSession({ command: 'disclaimer', args: `${DISCLAIMER} --pgroup`, cwd: '/x' }), false)
    })

    it('lists the processes of the machine with their command lines', async () => {
      const child = spawn('sleep', ['31'], { cwd: main, stdio: 'ignore' })
      await new Promise((done) => child.once('spawn', done))
      try {
        const found = processesWithFolders().find((each) => each.pid === child.pid)
        assert.equal(found?.command, 'sleep')
        assert.equal(found?.args, 'sleep 31')
      } finally {
        child.kill()
      }
    })
  })

  it('keeps an unmerged branch, and deletes one whose pull request the host merged', () => {
    add('pushed', 'chore/pushed')
    commit(tree('pushed'), 'pushed.txt')
    git(tree('pushed'), ['push', '-q', 'origin', 'chore/pushed'])
    add('squashed', 'chore/squashed')
    commit(tree('squashed'), 'squashed.txt')
    git(tree('squashed'), ['push', '-q', 'origin', 'chore/squashed'])
    const merged = (_, branch) => branch === 'chore/squashed'
    const result = clearWorktrees({ cwd: main, names: ['pushed', 'squashed'], merged })
    assert.deepEqual(result.removed, [tree('pushed'), tree('squashed')])
    assert.deepEqual(result.branches, { deleted: ['chore/squashed'], kept: ['chore/pushed (not merged)'] })
    assert.notEqual(git(main, ['branch', '--list', 'chore/pushed']), '')
  })

  it('never touches the main checkout, the worktree it runs in, or what is not a worktree, and removes nothing in a dry run', () => {
    add('here', 'chore/here')
    add('dry', 'chore/dry')
    const result = clearWorktrees({
      cwd: tree('here'),
      names: [main, 'here', 'missing', 'dry'],
      dryRun: true,
      merged: () => false
    })
    assert.deepEqual(
      result.kept.map((each) => each.reason),
      ['the main checkout', 'the worktree this command runs in (the orchestrator)', 'not a worktree of this repository']
    )
    assert.deepEqual(result.removed, [tree('dry')])
    assert.ok(existsSync(tree('dry')))
    assert.equal(git(main, ['branch', '--list', 'chore/dry']).includes('chore/dry'), true)
    const lines = reportLines(result, main, true)
    assert.match(lines[0], /^Would remove 1: \.claude\/worktrees\/dry\.$/)
    assert.match(lines.at(-1), /^Free space: .* GB before, .* GB after\.$/)
  })
})
