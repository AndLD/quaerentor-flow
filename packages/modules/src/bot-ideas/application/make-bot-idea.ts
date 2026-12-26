import { API_KEY_PROVIDER, IDEA_STATE, isOfferedLanguage, TOPIC_REFUSAL_KIND } from '@quaerentor/contracts'
import { describeError, type Logger, RUN_TRIGGER } from '@quaerentor/kernel'
import type { RunKeys } from '../../service-keys/index.js'
import { LanguageModelContentBlocked, type LanguageModels } from '../../writing/index.js'
import { proposalOf } from './proposal.js'
import type { BotIdeaRepository, IdeaOutcome, StoredIdea } from './bot-idea-repository.js'
import { ANSWER_KIND, type IdeaAnswer, ideaAnswerSchema, ideaRules, OTHER_LANGUAGE } from './idea-rules.js'
import { sentenceLanguageOf } from './sentence-language.js'

/** The longest question back and the most examples of it that are shown. */
const QUESTION_MAX = 500
const EXAMPLES_MAX = 3

/** The token of `MakeBotIdea` among the providers. */
export const MAKE_BOT_IDEA = Symbol('MakeBotIdea')

const FAILED: IdeaOutcome = { state: IDEA_STATE.Failed }

/** What the model's answer comes to for a request. */
export function outcomeOf(
  answer: IdeaAnswer,
  idea: Pick<StoredIdea, 'language' | 'maxTopics' | 'sentence'>
): IdeaOutcome {
  if (answer.kind === ANSWER_KIND.Refused) {
    if (answer.refusal === null) return FAILED
    const { kind, topic } = answer.refusal
    return { state: IDEA_STATE.Refused, refusal: { kind, topic: topic.slice(0, QUESTION_MAX) } }
  }
  if (answer.kind === ANSWER_KIND.Question) {
    const text = answer.question.trim().slice(0, QUESTION_MAX)
    const examples = answer.examples.map((each) => each.trim().slice(0, QUESTION_MAX)).filter((each) => each !== '')
    return text === ''
      ? FAILED
      : { state: IDEA_STATE.Question, question: { text, examples: examples.slice(0, EXAMPLES_MAX) } }
  }
  // The letters of the sentence decide where they can: the model takes Russian for Ukrainian (I-144)
  const sentenceLanguage = sentenceLanguageOf(idea.sentence) ?? answer.sentenceLanguage
  // A language that is not offered (yet) is none the bot may write in: the user says which it is
  const spoken =
    sentenceLanguage === OTHER_LANGUAGE || !isOfferedLanguage(sentenceLanguage) ? undefined : sentenceLanguage
  const language = idea.language ?? spoken
  // No bot writes in the sentence's language: the user says which of the bot's languages the posts are in
  if (language === undefined) return { state: IDEA_STATE.Language }
  const proposal = proposalOf(answer, language, idea.maxTopics)
  return proposal === null ? FAILED : { state: IDEA_STATE.Ready, proposal }
}

/** The runner's side of a bot set up from a sentence (task 21.9): one request of the model, on the key that the request names. */
export class MakeBotIdea {
  constructor(
    private readonly repository: Pick<BotIdeaRepository, 'take' | 'decide'>,
    private readonly keys: Pick<RunKeys, 'open'>,
    private readonly models: LanguageModels,
    private readonly closures: { isClosed(userId: string): Promise<boolean> },
    private readonly log: Logger
  ) {}

  /** Every outcome is kept, a failure too: the user waits at the page, and asks again rather than a job being tried again. */
  async handle(ideaId: string): Promise<void> {
    const idea = await this.repository.take(ideaId)
    if (idea === null) return
    await this.repository.decide(ideaId, await this.answerTo(idea))
  }

  private async answerTo(idea: StoredIdea): Promise<IdeaOutcome> {
    try {
      // Closed since the request was made: nothing of the service's is spent on it
      if (!idea.ownKey && (await this.closures.isClosed(idea.userId))) return FAILED
      const trigger = idea.ownKey ? RUN_TRIGGER.Manual : RUN_TRIGGER.Test
      const opened = await this.keys.open({ userId: idea.userId, trigger }, API_KEY_PROVIDER.Gemini)
      if (opened === null) return FAILED
      const answer = await this.models.modelOf(opened.key, opened.found, opened.fetch).generateStructured({
        instruction: ideaRules(idea.maxTopics, idea.language),
        input: JSON.stringify({ sentence: idea.sentence }),
        answer: ideaAnswerSchema
      })
      return outcomeOf(answer, idea)
    } catch (error) {
      if (error instanceof LanguageModelContentBlocked) {
        return { state: IDEA_STATE.Refused, refusal: { kind: TOPIC_REFUSAL_KIND.Provider, topic: '' } }
      }
      this.log.warn({ ideaId: idea.id, error: describeError(error) }, 'No proposal for a bot idea')
      return FAILED
    }
  }
}
