import type { Run } from '@quaerentor/contracts'
import type { createApiClient } from '@/lib/api/client'

/** Asks for a test run of a bot, by the browser's time zone; `wider` asks for the web search too (task 21.8). */
export const startTestRun = (
  api: ReturnType<typeof createApiClient>,
  botId: string,
  wider = false
): Promise<{ data?: Run }> =>
  api.POST('/bots/{botId}/runs/test', {
    params: { path: { botId } },
    body: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(wider && { wider: true }) }
  })
