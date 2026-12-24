/** The pages that edit a bot's configuration, by the last part of their address. */
export const BOT_EDITORS = ['channels', 'search', 'sources', 'items', 'post', 'schedule', 'library', 'keys'] as const
export type BotEditor = (typeof BOT_EDITORS)[number]

export const editorPath = (botId: string, editor: BotEditor): string => `/app/bots/${botId}/${editor}`
