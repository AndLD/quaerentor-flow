import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const cli = join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs')

/** A fixture tree with the layout of the service, checked by the rules of the repository. */
function cruise(files: Record<string, string>): { status: number | null; output: string } {
  const directory = mkdtempSync(join(tmpdir(), 'boundaries-'))
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true })
      writeFileSync(join(directory, path), content)
    }
    writeFileSync(join(directory, 'tsconfig.service.json'), '{}')
    const config = join(root, 'dependency-cruiser.service.cjs')
    const result = spawnSync(process.execPath, [cli, 'packages', '--config', config, '--output-type', 'err'], {
      cwd: directory,
      encoding: 'utf8'
    })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

const module = (name: string): string => `packages/modules/src/${name}`

describe('the boundaries of the service', () => {
  it("refuses a module that imports inside another module's folders", () => {
    const { status, output } = cruise({
      [`${module('bots')}/application/use-case.ts`]:
        "import { rule } from '../../runs/domain/rule.js'\nexport const used = rule\n",
      [`${module('runs')}/domain/rule.ts`]: 'export const rule = 1\n'
    })

    expect(status).not.toBe(0)
    expect(output).toContain('module-only-through-its-entry')
  })

  it('accepts an import of another module through its entry', () => {
    const { status } = cruise({
      [`${module('bots')}/application/use-case.ts`]:
        "import { facade } from '../../runs/index.js'\nexport const used = facade\n",
      [`${module('runs')}/index.ts`]: 'export const facade = 1\n'
    })

    expect(status).toBe(0)
  })

  it('keeps the generated client of the store to the repositories', () => {
    const client = { [`packages/modules/src/generated/prisma/client.ts`]: 'export const client = 1\n' }
    const use = "import { client } from '../../generated/prisma/client.js'\nexport const used = client\n"

    expect(cruise({ ...client, [`${module('bots')}/application/use-case.ts`]: use }).output).toContain(
      'the-database-client-only-in-infrastructure'
    )
    expect(cruise({ ...client, [`${module('bots')}/infrastructure/repository.ts`]: use }).status).toBe(0)
  })

  it('keeps the library of the queue to its adapter', () => {
    const library = { ['node_modules/bullmq/index.js']: 'module.exports = {}\n' }
    const use = "import * as broker from 'bullmq'\nexport const used = broker\n"

    expect(cruise({ ...library, [`${module('runs')}/application/use-case.ts`]: use }).output).toContain(
      'the-queue-library-only-in-its-adapter'
    )
    expect(cruise({ ...library, [`${module('queue')}/adapter.ts`]: use }).status).toBe(0)
  })

  it('refuses a domain that imports its adapters', () => {
    const { status, output } = cruise({
      [`${module('bots')}/domain/rule.ts`]:
        "import { adapter } from '../infrastructure/adapter.js'\nexport const used = adapter\n",
      [`${module('bots')}/infrastructure/adapter.ts`]: 'export const adapter = 1\n'
    })

    expect(status).not.toBe(0)
    expect(output).toContain('domain-imports-only-its-domain-and-the-kernel')
  })
})
