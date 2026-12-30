// The boundaries of the service (record 0002, stack §2.1), checked by `npm run check:boundaries`: inside a module the layers of
// packages/bot hold, a module reaches another only through its public entry (index.ts), an app reaches a module only through that entry,
// and nothing of the service imports the frozen packages/bot. The layout files of packages/bot have their own config.
const src = '^packages/modules/src/'
const layer = (name) => `${src}[^/]+/${name}/`
const entry = `${src}[^/]+/index\\.ts$`
const tests = '^(apps|packages)/[^/]+/test/'

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-imports-only-its-domain-and-the-kernel',
      comment: "A module's domain holds its pure rules: it imports its own domain and the kernel.",
      severity: 'error',
      from: { path: `${src}([^/]+)/domain/` },
      to: { path: '^(apps|packages)/', pathNot: [`${src}$1/domain/`, '^packages/kernel/'] }
    },
    {
      name: 'application-not-outward',
      comment: "The use cases and their ports never import their module's adapters or handlers.",
      severity: 'error',
      from: { path: layer('application') },
      to: { path: [layer('infrastructure'), layer('interfaces'), '^apps/'] }
    },
    {
      name: 'infrastructure-not-into-interfaces',
      severity: 'error',
      from: { path: layer('infrastructure') },
      to: { path: layer('interfaces') }
    },
    {
      name: 'interfaces-not-into-infrastructure',
      severity: 'error',
      from: { path: layer('interfaces') },
      to: { path: layer('infrastructure') }
    },
    {
      name: 'module-only-through-its-entry',
      comment: 'A module imports another only through its public entry, never a folder inside it.',
      severity: 'error',
      // The entry of the fetching server's process (28.4) is a second entry of the search module, narrower than its own: it names what that process may load
      from: { path: `${src}([^/]+)/`, pathNot: [`${src}generated/`, `${src}fetcher/index\\.ts$`] },
      to: { path: src, pathNot: [`${src}$1/`, entry, `${src}generated/`] }
    },
    {
      name: 'the-fetching-server-holds-nothing-of-the-service',
      comment:
        'The process of a fetching server (record 0015, 28.4) has no store, no queue and no key of the secrets, only its own secret: what it loads reaches none of them, and no part of it gains one by an import.',
      severity: 'error',
      from: {
        path: [
          `${src}fetcher/`,
          `${src}search/infrastructure/outside/(fetcher-server|fetcher-protocol|remote-guarded-fetcher)\\.ts$`,
          `${src}search/infrastructure/data-requests/https-guarded-fetcher\\.ts$`,
          '^apps/runner/src/(fetcher-main|create-fetcher|fetcher-environment)\\.ts$'
        ]
      },
      to: {
        path: [`${src}(generated|database|queue|secrets|secret-rotation)/`, 'node_modules/(bullmq|ioredis|pg|@prisma)/']
      }
    },
    {
      name: 'apps-only-through-module-entries',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: src, pathNot: entry }
    },
    {
      name: 'apps-not-into-each-other',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' }
    },
    {
      name: 'packages-not-into-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' }
    },
    {
      name: 'kernel-imports-nothing-of-the-project',
      severity: 'error',
      from: { path: '^packages/kernel/src/' },
      to: { path: '^(apps|packages)/', pathNot: '^packages/kernel/' }
    },
    {
      name: 'contracts-import-only-the-kernel',
      severity: 'error',
      from: { path: '^packages/contracts/src/' },
      to: { path: '^(apps|packages)/', pathNot: ['^packages/contracts/', '^packages/kernel/'] }
    },
    {
      name: 'the-database-client-only-in-infrastructure',
      comment:
        'The generated client is imported by the repositories and the shared database folder only; the domain never sees it.',
      severity: 'error',
      from: { path: src, pathNot: [`${src}database/`, layer('infrastructure'), `${src}generated/`] },
      to: { path: `${src}generated/` }
    },
    {
      name: 'the-queue-library-only-in-its-adapter',
      comment:
        "BullMQ and its Redis client are the queue adapter's alone: everything else uses the JobQueue port (record 0004).",
      severity: 'error',
      from: { path: '^(apps|packages/(kernel|contracts|modules))/', pathNot: `${src}queue/` },
      to: { path: 'node_modules/(bullmq|ioredis)/' }
    },
    {
      name: 'web-imports-only-the-contracts',
      comment: 'The web app runs in the browser: it shares the contracts with the API and nothing of the backend.',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: ['^packages/(modules|kernel)/', '^apps/(api|runner)/'] }
    },
    {
      name: 'nothing-imports-the-frozen-bot',
      severity: 'error',
      from: { path: '^(apps|packages/(kernel|contracts|modules))/' },
      to: { path: '^packages/bot/' }
    },
    {
      name: 'no-circular',
      severity: 'error',
      // The client that Prisma generates imports itself in a cycle
      from: { path: '^(apps|packages)/', pathNot: `${src}generated/` },
      to: { circular: true }
    },
    {
      name: 'no-unresolvable',
      severity: 'error',
      from: { pathNot: tests },
      to: { couldNotResolve: true }
    }
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|coverage|\\.next|node_modules/\\.cache)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.service.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@quaerentor/source', 'import', 'require', 'node', 'default']
    }
  }
}
