// The rule `local/outside-sdk-only-in-its-adapter`: an import (static, dynamic, re-export or type) of an outside SDK is refused anywhere but
// the folders of its port's adapter (the catalog, eslint/ports.mjs).
import { relative, sep } from 'node:path'
import { PORTS, UNLISTED_SDKS } from './ports.mjs'

/** @type {import('eslint').Rule.RuleModule} */
export const outsideSdkRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      outside: '`{{sdk}}` is the SDK of the port {{port}}: import it only in its adapter (eslint/ports.mjs).',
      unlisted:
        '`{{sdk}}` is an outside SDK that no port names: add its port to eslint/ports.mjs, and import it in its adapter.'
    }
  },
  create(context) {
    const file = relative(context.cwd, context.filename).split(sep).join('/')
    const check = (node) => {
      const sdk = node?.value
      if (typeof sdk !== 'string') return
      const port = PORTS.find((candidate) => candidate.sdks.some((pattern) => pattern.test(sdk)))
      if (port) {
        if (!port.adapters.some((folder) => folder.test(file)))
          context.report({ node, messageId: 'outside', data: { sdk, port: port.port } })
      } else if (UNLISTED_SDKS.some((pattern) => pattern.test(sdk))) {
        context.report({ node, messageId: 'unlisted', data: { sdk } })
      }
    }
    return {
      ImportDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      TSImportType: (node) => check(node.argument?.literal ?? node.source),
      TSExternalModuleReference: (node) => check(node.expression),
      'CallExpression[callee.name="require"]': (node) => check(node.arguments[0])
    }
  }
}
