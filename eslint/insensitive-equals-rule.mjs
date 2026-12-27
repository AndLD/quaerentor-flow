// The rule `local/no-insensitive-equals`: Prisma's `equals` (or `not`, `in`) with `mode: 'insensitive'` is `ILIKE` in PostgreSQL, a pattern
// that another value may also fit, so a whole value is never compared by it. A search by a part of a text (`contains`) is allowed.
const WHOLE_VALUE = new Set(['equals', 'not', 'in', 'notIn'])

const nameOf = ({ key, computed }) => {
  if (key?.type === 'Literal') return key.value
  return key?.type === 'Identifier' && !computed ? key.name : undefined
}

/** @param {import('estree').Node | undefined} node what a constant assertion (`as const`) wraps */
const bare = (node) => (node?.type === 'TSAsExpression' ? bare(node.expression) : node)

/** @type {import('eslint').Rule.RuleModule} */
export const insensitiveEqualsRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      pattern:
        "`{{operator}}` with `mode: 'insensitive'` is a pattern to PostgreSQL: compare lower(…) = lower(…) (for an email, database/users-of-email.ts)."
    }
  },
  create: (context) => ({
    ObjectExpression(node) {
      const properties = node.properties.filter(({ type }) => type === 'Property')
      const insensitive = properties.some(
        (property) => nameOf(property) === 'mode' && bare(property.value)?.value === 'insensitive'
      )
      const operator = properties.map(nameOf).find((name) => WHOLE_VALUE.has(name))
      if (insensitive && operator !== undefined) context.report({ node, messageId: 'pattern', data: { operator } })
    }
  })
}
