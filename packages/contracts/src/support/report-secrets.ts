// What looks like a key or a token in the text of a report (task 18.2): such a text is refused with a warning, and nothing of it is logged. The
// form of the cabinet asks the same question before it sends, so the person is warned at once; the API asks it again, since the form is only a courtesy.

/** The shapes of the keys and the tokens that the service or its neighbours hand out, each by the mark it begins with. */
const KNOWN_SECRETS: readonly RegExp[] = [
  // A key of Google's APIs, as the Gemini key is
  /\bAIza[\w-]{30,}/,
  // A key of an API that begins with `sk-`, as many model providers' do
  /\bsk-[\w-]{20,}/,
  // The token of a Telegram bot: the bot's number, a colon and 35 characters
  /\d{6,12}:[A-Za-z0-9_-]{30,}/,
  // The same in the address of a bot's API, where the key may be broken by hyphens into short pieces
  /(?<=bot)\d+:[A-Za-z0-9_-]{10,}/,
  // A key of Tavily
  /\btvly-[A-Za-z0-9_-]{20,}/,
  // The password in the address of a database
  /(?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?):\/\/[^:@/\s]*:[^\s@]+@/i,
  // A key of AWS, and the tokens of GitHub and of Slack
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  // A token of a session or of an identity provider: three parts of base64url joined by dots, the first two of a JSON object
  /\beyJ[\w-]{8,}(?:\.[\w-]*){2,4}/,
  // A private key in its armour
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  // A header of authorization with its value
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i
]

/** A word of this many characters or more, of letters and digits in a mix, is taken for a key even with no mark (an id with its hyphens is never one word). */
const LEAST_KEY_LENGTH = 32

const WORD = /[A-Za-z0-9_]{32,}/g

/** A long word of letters and digits, of many different characters: no word of a language is one. */
function looksLikeRandomWord(word: string): boolean {
  if (word.length < LEAST_KEY_LENGTH) return false
  return /\d/.test(word) && /[A-Za-z]/.test(word) && new Set(word).size >= 12
}

/** Whether a text holds something that looks like a key or a token. It tells nothing of what it saw: the caller refuses the text and keeps none of it. */
export function looksLikeSecret(text: string): boolean {
  if (KNOWN_SECRETS.some((shape) => shape.test(text))) return true
  // An address is read as an address: a long article's link holds long words that are no key (a known shape in it is found above)
  const plain = text.replace(/https?:\/\/\S+/gi, ' ')
  return (plain.match(WORD) ?? []).some(looksLikeRandomWord)
}
