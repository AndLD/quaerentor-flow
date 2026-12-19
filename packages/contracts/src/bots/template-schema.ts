import { z } from 'zod'
import {
  MEDIA_KIND,
  placeholdersOf,
  TEMPLATE_PLACEHOLDER,
  TEXT_STYLE,
  type TemplatePlaceholder
} from './configuration-terms.js'
import { positiveWhole, text } from './schema-parts.js'

// The template of a destination: 0.1.0's post template file, its rules unchanged.

const P = TEMPLATE_PLACEHOLDER

/** What the header, the line under it and the footer may show: the day of the post and the span of its items. */
const POST_MOMENTS = [P.Date, P.Weekday, P.FromTime, P.FromDate, P.Since, P.Until] as const

/** The placeholders each line of the template allows. */
export const ALLOWED_PLACEHOLDERS = {
  header: POST_MOMENTS,
  subheader: POST_MOMENTS,
  summary: [],
  topic: [P.Icon, P.Name],
  topicNote: [P.Note],
  topicPart: [P.Name],
  item: [P.Emoji, P.Title, P.Source, P.Summary, P.Time],
  footer: [...POST_MOMENTS, P.Generated]
} as const satisfies Record<string, readonly TemplatePlaceholder[]>

/** The placeholders a prompt of the template may hold: the moment of the post. */
export const PROMPT_PLACEHOLDERS = [P.Date, P.Weekday, P.Time, P.PartOfDay] as const

/** The most `maxLength` of a generated text: a line of the footer must fit in a message with room to spare. */
const MAX_GENERATED_LENGTH = 1000

const line = z.strictObject({ text, style: z.enum(TEXT_STYLE), upperCase: z.boolean().optional() })

const known = (names: readonly string[]): string => names.map((name) => `{${name}}`).join(', ')

/** A line of the footer; with a `prompt`, the language model writes its `{generated}`. */
const footerLine = line
  .extend({
    prompt: text.optional(),
    fallback: text.optional(),
    maxLength: positiveWhole.max(MAX_GENERATED_LENGTH, `must be at most ${String(MAX_GENERATED_LENGTH)}`).optional()
  })
  .superRefine((entry, context) => {
    const shown = placeholdersOf(entry.text).includes(P.Generated)
    if (shown && entry.prompt === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['prompt'],
        message: `is needed by the {${P.Generated}} of the line's text`
      })
    }
    if (!shown && entry.prompt !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['text'],
        message: `must hold {${P.Generated}}, as the line has a prompt`
      })
    }
    if (entry.prompt !== undefined && entry.fallback === undefined) {
      context.addIssue({ code: 'custom', path: ['fallback'], message: 'is needed by a line that has a prompt' })
    }
    for (const name of placeholdersOf(entry.prompt ?? '')) {
      if (!(PROMPT_PLACEHOLDERS as readonly string[]).includes(name)) {
        context.addIssue({
          code: 'custom',
          path: ['prompt'],
          message: `has the placeholder {${name}}; a prompt allows ${known(PROMPT_PLACEHOLDERS)}`
        })
      }
    }
  })

export const postTemplateSchema = z
  .strictObject({
    header: line,
    subheader: line.optional(),
    summary: line.optional(),
    topic: line,
    topicNote: line.optional(),
    topicPart: line,
    item: line.extend({ linked: z.enum([P.Title, P.Source]).optional(), emoji: text.optional() }),
    footer: z.array(footerLine).default([]),
    media: z.strictObject({ kind: z.enum(MEDIA_KIND), url: z.url({ protocol: /^https$/ }) }).optional()
  })
  .superRefine((template, context) => {
    for (const [name, allowed] of Object.entries(ALLOWED_PLACEHOLDERS)) {
      const value = template[name as keyof typeof ALLOWED_PLACEHOLDERS]
      const lines = Array.isArray(value)
        ? value.map((entry, index) => ({ entry, path: [name, index] }))
        : [{ entry: value, path: [name] }]
      for (const { entry, path } of lines) {
        for (const placeholder of placeholdersOf(entry?.text ?? '')) {
          if (!(allowed as readonly string[]).includes(placeholder)) {
            const allows =
              allowed.length === 0 ? 'this line allows no placeholder' : `this line allows ${known(allowed)}`
            context.addIssue({
              code: 'custom',
              path: [...path, 'text'],
              message: `has the placeholder {${placeholder}}; ${allows}`
            })
          }
        }
      }
    }
    template.footer
      .flatMap((entry, index) => (entry.prompt === undefined ? [] : [index]))
      .slice(1)
      .forEach((index) => {
        context.addIssue({
          code: 'custom',
          path: ['footer', index, 'prompt'],
          message: 'a template has at most one line with a prompt'
        })
      })
    const { linked } = template.item
    if (linked !== undefined && !placeholdersOf(template.item.text).includes(linked)) {
      context.addIssue({
        code: 'custom',
        path: ['item', 'linked'],
        message: `links {${linked}}, which the item's text does not hold`
      })
    }
  })

export type PostTemplate = z.infer<typeof postTemplateSchema>
