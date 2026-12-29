// The outside services of a bot's run in the web's end-to-end specs: one local server that answers as Tavily, Gemini and Telegram's Bot API do,
// by the path. It answers by what it is asked and keeps no queue of answers, so that the specs can run side by side: each search finds one fresh
// item (two when its query names a pair), the model keeps them and finds nothing to correct, and Telegram takes every message and tells which it got by the bot's token. A bot is an
// administrator of every channel, with the right to delete in each but one named `@no_delete`. Both providers of the keys know every key but one
// that starts with `unknown`. A search whose query names an outage is refused, so that its run fails; so is one limited to the
// domain `outage.example`, so that a source of a bot fails while another answers.
import { createServer } from 'node:http'

const HOUR = 3_600_000
const NO_ANSWER = Symbol('no answer')
const TELEGRAM_PATH = /^\/bot([^/]+)\/(\w+)$/

/** The second item, which only a search whose query names a pair finds. */
const secondResult = () => ({
  title: 'Сонячну станцію відкрили',
  url: 'https://news.example/news/2026/12/12/solar-station-opens/',
  content: 'Панелі вже дають струм.',
  published_date: new Date(Date.now() - 2 * HOUR).toUTCString()
})

/** The item that every search finds, and the second one of a pair. */
const searchAnswer = ({ query }) => ({
  results: [
    ...(String(query).includes('pair') ? [secondResult()] : []),
    {
      title: 'Нова електростанція запрацювала',
      // The address of an article: the search drops a link that looks like the page of a section
      url: 'https://news.example/news/2026/12/12/new-power-plant-works/',
      content: 'Станція дає світло всьому місту.',
      published_date: new Date(Date.now() - HOUR).toUTCString()
    }
  ]
})

/** What the model's check writes in English for each Ukrainian text of these services. */
const IN_ENGLISH = {
  'Нова електростанція запрацювала': 'A new power station has started working',
  'Сонячну станцію відкрили': 'A solar station has opened',
  'Гарного дня': 'Have a good day'
}

/** The same for a bot in Russian (I-92). */
const IN_RUSSIAN = {
  'Нова електростанція запрацювала': 'Новая электростанция заработала',
  'Сонячну станцію відкрили': 'Солнечную станцию открыли',
  'Гарного дня': 'Хорошего дня'
}

/** The same for a bot in French, in German and in Polish (task 26.6). */
const IN_FRENCH = {
  'Нова електростанція запрацювала': 'Une nouvelle centrale électrique a démarré',
  'Сонячну станцію відкрили': 'Une centrale solaire a ouvert',
  'Гарного дня': 'Bonne journée'
}
const IN_GERMAN = {
  'Нова електростанція запрацювала': 'Ein neues Kraftwerk hat den Betrieb aufgenommen',
  'Сонячну станцію відкрили': 'Ein Solarkraftwerk wurde eröffnet',
  'Гарного дня': 'Einen schönen Tag'
}
const IN_POLISH = {
  'Нова електростанція запрацювала': 'Nowa elektrownia zaczęła działać',
  'Сонячну станцію відкрили': 'Otwarto elektrownię słoneczną',
  'Гарного дня': 'Miłego dnia'
}

/** The translations of the language that the check's instruction names. */
const TRANSLATIONS = {
  English: IN_ENGLISH,
  Russian: IN_RUSSIAN,
  French: IN_FRENCH,
  German: IN_GERMAN,
  Polish: IN_POLISH
}

/** The check of a post's texts: a bot in another language than Ukrainian has each Ukrainian one translated (I-86, I-92, 26.6); everything else is right as it is. */
function checkAnswer(instruction, input) {
  const language = Object.keys(TRANSLATIONS).find((name) => instruction.includes(`strictly in ${name}`))
  const translations = language === undefined ? {} : TRANSLATIONS[language]
  return {
    texts: JSON.parse(input).texts.map(({ ref, text }) => {
      const corrected = translations[text] ?? null
      return corrected === null
        ? { ref, problems: [], corrected, inLanguage: true }
        : { ref, problems: ['not in the language'], corrected, inLanguage: false }
    })
  }
}

/** The topic of a spec's bot that the model's judgement refuses. */
const REFUSED_TOPIC = 'Weapons for sale'

/**
 * The proposal of a bot for a sentence: a sentence that starts with a greeting gets a question back, one in Czech is in a language that no bot
 * writes in, and every other is a bot of energy news, as the stub of Tavily finds.
 */
function ideaAnswer(input) {
  const { sentence } = JSON.parse(input)
  const empty = { refusal: null, question: '', examples: [], name: '', description: '', lookBackHours: 24 }
  const nothing = { ...empty, sentenceLanguage: 'en', topics: [], exclude: [], narrowed: false, web: false, caveat: '' }
  if (/^(hello|привіт)/i.test(sentence)) {
    return { ...nothing, kind: 'question', question: 'What should the bot follow?', examples: ['Energy news'] }
  }
  return {
    ...nothing,
    kind: 'bot',
    sentenceLanguage: sentence.startsWith('Chci') ? 'other' : /[а-яіїєґ]/i.test(sentence) ? 'uk' : 'en',
    name: 'Energy',
    description: 'News about new power stations',
    topics: [{ name: 'Energy', icon: '⚡', queries: ['new power station'], words: ['energy'] }],
    // The news rarely answer it, so its test run searches the web too
    web: true,
    caveat: ''
  }
}

/** What the model answers, told by the schema that the request asks the answer in. */
function modelAnswer({ systemInstruction, contents, generationConfig }) {
  const { properties } = generationConfig.responseJsonSchema
  // The tags the library asks for a new entry
  if (properties.topics !== undefined && properties.country !== undefined) {
    return { topics: ['energy'], country: 'Ukraine', language: 'Ukrainian', content: 'news' }
  }
  // A bot set up from one sentence (21.9)
  if (properties.sentenceLanguage !== undefined) return ideaAnswer(contents[0].parts[0].text)
  // The judgement of a test run's topics (record 0013): the specs' one refused topic is the sale of weapons
  if (properties.kind !== undefined) {
    return contents[0].parts[0].text.includes(REFUSED_TOPIC)
      ? { kind: 'sales', topic: REFUSED_TOPIC }
      : { kind: 'none', topic: '' }
  }
  /** The refs of one kind that the request names, each once. */
  const refsOf = (letter) => [...new Set(contents[0].parts[0].text.match(new RegExp(`\\b${letter}\\d+\\b`, 'g')))]
  const item = properties.items?.items.properties
  if (item?.verdict !== undefined) {
    const topicId = JSON.stringify(item.topicId).match(/"enum":\["([^"]+)"/)?.[1]
    const kept = { verdict: 'keep', topicId, partId: null, importance: 4, excludedGroup: null }
    return { items: refsOf('c').map((ref) => ({ ref, ...kept })) }
  }
  if (properties.events !== undefined) return { events: refsOf('n').map((ref) => ({ refs: [ref], storedRef: null })) }
  if (item?.emoji !== undefined) {
    return { items: refsOf('i').map((ref) => ({ ref, emoji: '💡', numbers: [], dates: [] })), summary: null }
  }
  if (properties.texts !== undefined) return checkAnswer(systemInstruction.parts[0].text, contents[0].parts[0].text)
  return { text: 'Гарного дня' }
}

const readJson = async (request) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export class RunServices {
  #sent = []
  /** What the bot of each token has not confirmed yet: the service's own and the users'. */
  #updates = new Map()
  #nextUpdate = 1
  /** The tokens of the bots the service's bot manages, by their ids. */
  #managed = new Map()
  #server = createServer((request, response) => {
    readJson(request).then(
      (body) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost')
        const key = request.headers['x-goog-api-key'] ?? request.headers.authorization?.replace('Bearer ', '')
        if (pathname === '/usage' || pathname === '/v1beta/models') {
          response
            .writeHead(String(key).startsWith('unknown') ? 401 : 200, { 'content-type': 'application/json' })
            .end('{}')
          return
        }
        const outage = String(body.query).includes('outage') || String(body.include_domains).includes('outage.example')
        if (pathname.endsWith('/search') && outage) {
          response.writeHead(401, { 'content-type': 'application/json' }).end('{}')
          return
        }
        // The long poll of a bot: its updates from the confirmed one on, after a short wait when there are none
        if (pathname.endsWith('/getUpdates')) {
          const token = TELEGRAM_PATH.exec(pathname)?.[1]
          const waiting = (this.#updates.get(token) ?? []).filter((update) => update.update_id >= (body.offset ?? 0))
          this.#updates.set(token, waiting)
          setTimeout(
            () =>
              response
                .writeHead(200, { 'content-type': 'application/json' })
                .end(JSON.stringify({ ok: true, result: this.#updates.get(token) })),
            waiting.length === 0 ? 300 : 0
          )
          return
        }
        const answer = this.#answer(pathname, body)
        // A request left open: Telegram that never answers
        if (answer === NO_ANSWER) return
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
      },
      () => response.writeHead(400).end()
    )
  })

  #answer(path, body) {
    const [, token, method] = TELEGRAM_PATH.exec(path) ?? []
    if (token !== undefined) {
      // A bot's id is the number its token starts with
      if (method === 'getMe') {
        const id = Number(token.split(':')[0]) || 1
        return { ok: true, result: { id, is_bot: true, username: `stub_${String(id)}_bot`, first_name: 'Stub' } }
      }
      if (method === 'getManagedBotToken') return { ok: true, result: this.#managed.get(body.user_id) }
      if (method === 'getChatMember') {
        const rights = { can_post_messages: true, can_delete_messages: body.chat_id !== '@no_delete' }
        return { ok: true, result: { status: 'administrator', ...rights } }
      }
      // A group of the stub has topics, and the topic 404 of each is gone; a chat's title names its address
      if (method === 'getChat') {
        return { ok: true, result: { type: 'supergroup', is_forum: true, title: `Channel ${String(body.chat_id)}` } }
      }
      this.#sent.push({ token, method, body })
      // A photo of this address is taken and never answered, so that a post goes out only in part
      if (String(body.photo).includes('unanswered')) return NO_ANSWER
      return { ok: true, result: { message_id: this.#sent.length } }
    }
    if (path.endsWith('/search')) return searchAnswer(body)
    const text = JSON.stringify(modelAnswer(body))
    return { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }
  }

  #push(token, update) {
    this.#updates.set(token, [...(this.#updates.get(token) ?? []), { update_id: this.#nextUpdate++, ...update }])
  }

  /** A person presses Start in their private chat with the service's bot, by a link with `code`. */
  pressStart(service, chat, username, code) {
    this.#push(service, {
      message: {
        chat: { id: chat, type: 'private' },
        from: { first_name: username, username, language_code: 'en' },
        text: `/start ${code}`
      }
    })
  }

  /** A person makes a bot in Telegram by the service's link: its bot is told, and can read the new token. */
  makeBot(service, owner, id, token) {
    this.#managed.set(id, token)
    const bot = { id, username: `stub_${String(id)}_bot`, first_name: 'My news bot' }
    this.#push(service, { managed_bot: { user: { id: owner }, bot } })
  }

  /** A person adds the bot of a token to their channel, with the rights to post and delete. */
  addToChannel(token, owner, channel) {
    this.#push(token, {
      my_chat_member: {
        date: Math.floor(Date.now() / 1000),
        chat: { id: channel, type: 'channel' },
        from: { id: owner },
        new_chat_member: { status: 'administrator', can_post_messages: true, can_delete_messages: true }
      }
    })
  }

  /** The ids of the messages that the bot of a token has deleted. */
  deletedBy(token) {
    return this.#sent
      .filter((call) => call.token === token && call.method === 'deleteMessage')
      .map(({ body }) => body.message_id)
  }

  /** The texts that the bot of a token has sent. */
  textsOf(token) {
    return this.#sent.filter((call) => call.token === token).flatMap(({ body }) => (body.text ? [body.text] : []))
  }

  /** The chats that the bot of a token has sent a message to, in the order of the sends (I-238). */
  chatsOf(token) {
    return this.#sent
      .filter((call) => call.token === token && call.method === 'sendMessage')
      .map(({ body }) => String(body.chat_id))
  }

  get url() {
    return `http://127.0.0.1:${String(this.#server.address().port)}`
  }

  start() {
    return new Promise((resolve) => this.#server.listen(0, '127.0.0.1', () => resolve(this)))
  }

  stop() {
    this.#server.closeAllConnections()
    return new Promise((resolve) => this.#server.close(resolve))
  }
}
