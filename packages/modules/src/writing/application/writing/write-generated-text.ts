import { LANGUAGE_PACKS } from '../../domain/language-pack.js'
import { z } from 'zod'

import { cleanGeneratedText, generatedTextProblem } from '../../domain/generated-text.js'
import { generatedLineOf, type PostTemplate } from '../../domain/post-template.js'
import { fillPrompt } from '../../domain/prompt-context.js'
import { dateTextOf, type PostLocale, weekdayNameOf } from '../../domain/render-post.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { generatedTextInput, generatedTextInstruction } from '../prompts.js'

/** How many earlier texts a new one must not repeat. */
export const EARLIER_TEXTS = 30

/** A text the model wrote for a post, with the check its corrections must pass too; or why there is no usable one. */
export type GeneratedText =
  | { readonly text: string; readonly problemOf: (corrected: string) => string | undefined }
  | { readonly problem: string }

const answerSchema = z.object({ text: z.string() })

/** The texts the generated line of a destination showed in its latest posts, newest first, which a new one must not repeat. */
export interface EarlierTexts {
  lastGeneratedTexts(count: number): Promise<readonly string[]>
}

/**
 * Writes the text of the footer's generated line (task 6.14, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post))
 * in one request to the model, by the prompt of the template with its placeholders filled for the moment of the post (I-36), with the date, the weekday and the texts of the last `EARLIER_TEXTS` posts, which
 * it must not repeat, and without the items. A failure of the request, and a text that is empty, too long or a repeat, give the
 * problem instead of a text, and the post shows the line's fallback. A template without such a line makes no request.
 */
export class WriteGeneratedText {
  constructor(
    private readonly model: LanguageModel,
    private readonly posts: EarlierTexts
  ) {}

  /** The text for a post of the moment `at` in a time zone and a language; undefined when the template has no generated line. */
  async write(template: PostTemplate, at: Date, locale: PostLocale): Promise<GeneratedText | undefined> {
    const line = generatedLineOf(template)
    if (line === undefined) {
      return undefined
    }
    try {
      const earlierTexts = await this.posts.lastGeneratedTexts(EARLIER_TEXTS)
      const answer = await this.model.generateStructured({
        instruction: generatedTextInstruction(
          fillPrompt(line.prompt, at, locale),
          line.maxLength,
          LANGUAGE_PACKS[locale.language]
        ),
        input: generatedTextInput(dateTextOf(at, locale), weekdayNameOf(at, locale), earlierTexts),
        answer: answerSchema
      })
      const text = cleanGeneratedText(answer.text)
      const problemOf = (written: string): string | undefined =>
        generatedTextProblem(written, line.maxLength, earlierTexts)
      const problem = problemOf(text)
      return problem === undefined ? { text, problemOf } : { problem }
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      return { problem: error.message }
    }
  }
}
