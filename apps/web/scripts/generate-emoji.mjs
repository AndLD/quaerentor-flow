// Writes the lists of emoji that the picker of the website loads when it opens (I-190): one small file for each language of the website, in
// `public/emoji`, served from the website's own address. The names and the search words come from the package `emojibase-data` (MIT licence, which
// takes them from the Unicode CLDR), kept as a development dependency only. The files are kept in Git, so that the build needs nothing but them;
// run `npm run generate:emoji -w apps/web` after a new version of the package. Each emoji is `[emoji, name, search words, ...five skin tones]`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const LANGUAGES = ['en', 'uk', 'ru', 'fr', 'de', 'pl']
/** The group of the skin tones and of the regional letters, which are no emoji to choose. */
const COMPONENT_GROUP = 2
const SKIN_TONES = 5
/** The newest Unicode emoji version the lists hold: a newer emoji shows as an empty box on a device older than a year or two, and in Telegram there. */
const LATEST_VERSION = 15.1

const folder = new URL('../public/emoji/', import.meta.url)
mkdirSync(folder, { recursive: true })

for (const language of LANGUAGES) {
  const read = (file) => JSON.parse(readFileSync(require.resolve(`emojibase-data/${language}/${file}`), 'utf8'))
  const names = read('messages.json').groups.filter(({ order }) => order !== COMPONENT_GROUP)
  const emoji = read('data.json').filter(
    (entry) => entry.group !== undefined && entry.group !== COMPONENT_GROUP && entry.version <= LATEST_VERSION
  )
  const groups = names.map(({ order, key, message }) => ({
    key,
    name: message.charAt(0).toLocaleUpperCase(language) + message.slice(1),
    emoji: emoji
      .filter((entry) => entry.group === order)
      .sort((a, b) => a.order - b.order)
      .map((entry) => {
        const tones = Array.from({ length: SKIN_TONES }, (_, index) => {
          const skin = (entry.skins ?? []).find((candidate) => candidate.tone === index + 1)
          return skin === undefined ? '' : skin.emoji
        })
        const row = [entry.emoji, entry.label, (entry.tags ?? []).join(' ')]
        return tones.every((tone) => tone === '') ? row : [...row, ...tones]
      })
  }))
  writeFileSync(new URL(`${language}.json`, folder), `${JSON.stringify({ groups })}\n`)
}
