import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'

/** Each provider whose key a user brings, with the page where they make one. */
export const KEY_PROVIDERS: readonly { provider: ApiKeyProvider; name: string; keysUrl: string }[] = [
  { provider: API_KEY_PROVIDER.Gemini, name: 'Google Gemini', keysUrl: 'https://aistudio.google.com/apikey' },
  { provider: API_KEY_PROVIDER.Tavily, name: 'Tavily', keysUrl: 'https://app.tavily.com' }
]
