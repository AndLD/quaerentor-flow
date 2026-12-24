import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'

/**
 * Each provider whose key a user brings, with the page where they make one and the page of its terms, which the note on where a key may come
 * from links to.
 */
export const KEY_PROVIDERS: readonly { provider: ApiKeyProvider; name: string; keysUrl: string; termsUrl: string }[] = [
  {
    provider: API_KEY_PROVIDER.Gemini,
    name: 'Google Gemini',
    keysUrl: 'https://aistudio.google.com/apikey',
    termsUrl: 'https://ai.google.dev/gemini-api/terms'
  },
  {
    provider: API_KEY_PROVIDER.Tavily,
    name: 'Tavily',
    keysUrl: 'https://app.tavily.com',
    termsUrl: 'https://www.tavily.com/terms'
  }
]
