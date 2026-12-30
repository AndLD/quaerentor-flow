// The rule `door/reads-from-outside-through-the-door`: a request that reads from outside goes through the door of the search module (record 0015, 28.3).
// Refused outside the files that eslint/outside-door.mjs lists with their reason: the global `fetch`, the sending names of `node:http` and `node:https`
// (`request`, `get`), a library that sends requests, and a `new HttpsGuardedFetcher`.
import { relative, sep } from 'node:path'
import { AROUND_THE_DOOR, NODE_HTTP_MODULES, REQUEST_LIBRARIES, SENDING_NAMES } from './outside-door.mjs'

/** @type {import('eslint').Rule.RuleModule} */
export const readsThroughTheDoorRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      fetch:
        'A request that reads from outside goes through the door (OUTSIDE_DOOR, or OUTSIDE_REQUESTS): `fetch` here goes around it. If this file must, list it with its reason in eslint/outside-door.mjs.',
      sending:
        '`{{name}}` of `{{from}}` sends a request around the door: read through the door (OUTSIDE_DOOR, or OUTSIDE_REQUESTS), or list this file with its reason in eslint/outside-door.mjs.',
      library:
        '`{{from}}` sends requests around the door: read through the door (OUTSIDE_DOOR, or OUTSIDE_REQUESTS), or list this file with its reason in eslint/outside-door.mjs.',
      guarded:
        'A `new HttpsGuardedFetcher` is a way to read around the door: the door wraps the guarded request of its process. List this file with its reason in eslint/outside-door.mjs if it must.'
    }
  },
  create(context) {
    const file = relative(context.cwd, context.filename).split(sep).join('/')
    if (AROUND_THE_DOOR.some((around) => around.file === file)) return {}
    const { sourceCode } = context
    const importOf = (node, source) => {
      if (typeof source !== 'string') return
      if (REQUEST_LIBRARIES.some((pattern) => pattern.test(source))) {
        context.report({ node, messageId: 'library', data: { from: source } })
      }
    }
    return {
      ImportDeclaration(node) {
        const from = node.source.value
        if (typeof from !== 'string') return
        importOf(node, from)
        if (!NODE_HTTP_MODULES.test(from) || node.importKind === 'type') return
        for (const specifier of node.specifiers) {
          const name =
            specifier.type === 'ImportSpecifier' ? (specifier.imported.name ?? specifier.imported.value) : '*'
          if (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type') continue
          if (name === '*' || SENDING_NAMES.includes(name)) {
            context.report({
              node: specifier,
              messageId: 'sending',
              data: { name: name === '*' ? 'the whole module' : name, from }
            })
          }
        }
      },
      ImportExpression(node) {
        importOf(node, node.source.value)
      },
      NewExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'HttpsGuardedFetcher') {
          context.report({ node, messageId: 'guarded' })
        }
      },
      MemberExpression(node) {
        // `globalThis.fetch` is the global one, said the long way
        const { object, property } = node
        if (
          object.type === 'Identifier' &&
          ['globalThis', 'window', 'self'].includes(object.name) &&
          !node.computed &&
          property.name === 'fetch'
        ) {
          context.report({ node, messageId: 'fetch' })
        }
      },
      Identifier(node) {
        if (node.name !== 'fetch') return
        for (let scope = sourceCode.getScope(node); scope !== null; scope = scope.upper) {
          const reference = scope.references.find((candidate) => candidate.identifier === node)
          if (reference === undefined) continue
          // A `fetch` that the file or a parameter declares is its own; one with no declaration is the global
          if (reference.resolved === null || reference.resolved.defs.length === 0)
            context.report({ node, messageId: 'fetch' })
          return
        }
      }
    }
  }
}
