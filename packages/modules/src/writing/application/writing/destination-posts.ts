import type { BotConfiguration } from '@quaerentor/contracts'
import type { Logger, PostBlock, TimeWindow } from '@quaerentor/kernel'
import { type Digest, withItems, withoutItems } from '../../domain/digest.js'
import { LANGUAGE_PACKS, type LanguagePack } from '../../domain/language-pack.js'
import { languageRulesOf } from '../../domain/language-rules.js'
import { LanguageVerdict } from '../../domain/language-verdict.js'
import { type Highlight, type ItemWriting, NO_WRITING, type PostWriting } from '../../domain/post-writing.js'
import type { PostMedia, PostTemplate } from '../../domain/post-template.js'
import { renderPost } from '../../domain/render-post.js'
import { CheckPostLanguage, type LanguageCheck } from '../language/check-post-language.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { WritePost } from './write-post.js'

/** What one destination's post is composed from: its template, the run's window, the bot's settings and the moment of the post. */
export interface DestinationPostContext {
  readonly runId: string
  readonly destinationId: string
  readonly template: PostTemplate
  readonly window: TimeWindow
  readonly configuration: BotConfiguration
  readonly at: Date
}

/** A destination's post as rendered, or why the language check left nothing of it. */
export type ComposedPost =
  | { readonly rejected: string }
  | {
      readonly blocks: readonly PostBlock[]
      readonly media?: PostMedia
      /** The footer's line the post shows, when it is one the model wrote. */
      readonly generatedText?: string
      /** Why the footer's line shows its fallback in place of a text of the model, when it does. */
      readonly footerFallback?: string
    }

/** The footer's line to show: the model's text, or why there is none; neither for a template without such a line. */
export interface FooterText {
  readonly text?: string | undefined
  readonly problem?: string | undefined
}

/**
 * The post of one destination: what the model writes of it, the footer's line that `generatedText` gives, the language check, and the
 * rendering by the template. A model that gives no usable answer for the writing leaves the post without it (0.1.0's rule).
 */
export async function composeDestinationPost(
  model: LanguageModel,
  log: Logger,
  digest: Digest,
  { runId, destinationId, template, window, configuration, at }: DestinationPostContext,
  footerText: () => Promise<FooterText>
): Promise<ComposedPost> {
  const writing = await writeOf(model, log, digest, template, LANGUAGE_PACKS[configuration.language])
  const footer = await footerText()
  const checked = await check(model, log, runId, digest, template, configuration, {
    summary: writing.summary?.text,
    generatedText: footer.text
  })
  if (checked.verdict === LanguageVerdict.Rejected) {
    log.warn({ runId, destinationId, reason: checked.reason }, 'the post of a destination was rejected')
    return { rejected: checked.reason }
  }
  const shown = withItems(withoutItems(digest, new Set(checked.leftOut)), checked.items)
  const rendered = renderPost(
    shown,
    template,
    { at, window, timeZone: configuration.timeZone, language: configuration.language },
    {
      items: withTitleHighlights(writing.items, checked.titleHighlights),
      ...(writing.summary !== undefined &&
        checked.summary !== undefined && {
          summary: { text: checked.summary, highlights: checked.summaryHighlights ?? writing.summary.highlights }
        }),
      ...(checked.generatedText !== undefined && { generatedText: checked.generatedText })
    }
  )
  return {
    blocks: rendered.blocks,
    ...(rendered.media && { media: rendered.media }),
    ...(checked.generatedText !== undefined && { generatedText: checked.generatedText }),
    ...footerFallbackOf(footer, checked.generatedText)
  }
}

function footerFallbackOf(footer: FooterText, shown: string | undefined): { readonly footerFallback?: string } {
  if (shown !== undefined) return {}
  const reason = footer.text === undefined ? footer.problem : 'the language check left it out'
  return reason === undefined ? {} : { footerFallback: reason }
}

async function writeOf(
  model: LanguageModel,
  log: Logger,
  digest: Digest,
  template: PostTemplate,
  language: LanguagePack
): Promise<PostWriting> {
  try {
    return await new WritePost(model, log, language).write(digest, template)
  } catch (error) {
    if (!(error instanceof LanguageModelFailed)) throw error
    log.warn({ reason: error.message }, 'the post is written without what the model writes')
    return NO_WRITING
  }
}

/** The language check of the bot's post, by the rules of its language. */
function check(
  model: LanguageModel,
  log: Logger,
  runId: string,
  digest: Digest,
  template: PostTemplate,
  configuration: BotConfiguration,
  written: { readonly summary?: string | undefined; readonly generatedText?: string | undefined }
): Promise<LanguageCheck> {
  const rules = languageRulesOf(configuration.language, configuration.languageNotes)
  return new CheckPostLanguage(model, rules, log).check(runId, digest.listed, template, written)
}

/** The writing of the items with the highlights of the titles that the language check rewrote (I-95). */
function withTitleHighlights(
  items: ReadonlyMap<string, ItemWriting>,
  rewritten: ReadonlyMap<string, readonly Highlight[]>
): ReadonlyMap<string, ItemWriting> {
  return new Map([
    ...items,
    ...[...rewritten].map(([id, highlights]) => [id, { ...items.get(id), highlights }] as const)
  ])
}
