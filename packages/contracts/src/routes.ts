import type { z } from 'zod'
import { accountSchema, signedOutSchema, signInSchema } from './accounts/account.js'
import { botListSchema, botSchema, createBotSchema, deletedSchema, updateBotSchema } from './bots/bot.js'
import {
  apiKeyListSchema,
  apiKeySchema,
  apiKeyStatusSchema,
  destinationTokenSchema,
  destinationTokenStatusSchema
} from './bots/secrets.js'
import { healthSchema } from './health.js'
import { queuedSchema, runListSchema, runSchema } from './runs/run.js'

/** One route of the API: the API validates by its schemas and describes it in its OpenAPI document. */
export interface ApiRoute {
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  /** The path under the API's prefix. */
  readonly path: `/${string}`
  readonly operationId: string
  readonly summary: string
  readonly body?: z.ZodType
  readonly response: z.ZodType
}

export const API_ROUTES = {
  health: {
    method: 'get',
    path: '/health',
    operationId: 'getHealth',
    summary: 'The API answers',
    response: healthSchema
  },
  ready: {
    method: 'get',
    path: '/ready',
    operationId: 'getReadiness',
    summary: 'The API has started and reaches what it needs; 503 otherwise',
    response: healthSchema
  },
  signIn: {
    method: 'post',
    path: '/session',
    operationId: 'signIn',
    summary:
      "Signs in with an email and its password, and sets the session's cookie; 401 sign_in_refused, 403 email_not_confirmed, 429 too_many_attempts, 503 identity_unavailable",
    body: signInSchema,
    response: accountSchema
  },
  signOut: {
    method: 'delete',
    path: '/session',
    operationId: 'signOut',
    summary: "Ends the request's session, if it has one, and clears its cookie",
    response: signedOutSchema
  },
  getAccount: {
    method: 'get',
    path: '/account',
    operationId: 'getAccount',
    summary: "The signed-in user's record",
    response: accountSchema
  },
  listBots: {
    method: 'get',
    path: '/bots',
    operationId: 'listBots',
    summary: "The signed-in user's bots",
    response: botListSchema
  },
  createBot: {
    method: 'post',
    path: '/bots',
    operationId: 'createBot',
    summary: "Creates a bot of the signed-in user; its language and time zone default to the user's",
    body: createBotSchema,
    response: botSchema
  },
  getBot: {
    method: 'get',
    path: '/bots/{botId}',
    operationId: 'getBot',
    summary: 'A bot of the signed-in user with its configuration; 404 for a bot of another user',
    response: botSchema
  },
  updateBot: {
    method: 'put',
    path: '/bots/{botId}',
    operationId: 'updateBot',
    summary: 'Saves a new version of a bot over the version given; 409 when that version is not the latest',
    body: updateBotSchema,
    response: botSchema
  },
  deleteBot: {
    method: 'delete',
    path: '/bots/{botId}',
    operationId: 'deleteBot',
    summary: 'Deletes a bot of the signed-in user',
    response: deletedSchema
  },
  pauseBot: {
    method: 'post',
    path: '/bots/{botId}/pause',
    operationId: 'pauseBot',
    summary: 'Pauses a bot: its schedule stops until it is resumed',
    response: botSchema
  },
  resumeBot: {
    method: 'post',
    path: '/bots/{botId}/resume',
    operationId: 'resumeBot',
    summary: 'Resumes a paused bot and its schedule',
    response: botSchema
  },
  startRun: {
    method: 'post',
    path: '/bots/{botId}/runs',
    operationId: 'startRun',
    summary: 'Runs a bot now; 429 run_limit when the runs of 24 hours are used up, 409 run_in_progress or bot_paused',
    response: runSchema
  },
  listRuns: {
    method: 'get',
    path: '/bots/{botId}/runs',
    operationId: 'listRuns',
    summary: "A bot's newest runs, with each stage's state",
    response: runListSchema
  },
  resendRun: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/resend',
    operationId: 'resendRun',
    summary: "Sends again the messages of a run's posts that reached no destination; the runner does it",
    response: queuedSchema
  },
  takeDownRun: {
    method: 'post',
    path: '/bots/{botId}/runs/{runId}/take-down',
    operationId: 'takeDownRun',
    summary: "Deletes a run's posts from their channels; the runner does it",
    response: queuedSchema
  },
  setDestinationToken: {
    method: 'put',
    path: '/bots/{botId}/destinations/{destinationId}/token',
    operationId: 'setDestinationToken',
    summary:
      "Checks a destination's Telegram token with Telegram and keeps it encrypted; answers its hint only, 422 when Telegram refuses it",
    body: destinationTokenSchema,
    response: destinationTokenStatusSchema
  },
  deleteDestinationToken: {
    method: 'delete',
    path: '/bots/{botId}/destinations/{destinationId}/token',
    operationId: 'deleteDestinationToken',
    summary: "Deletes a destination's token",
    response: deletedSchema
  },
  listApiKeys: {
    method: 'get',
    path: '/account/keys',
    operationId: 'listApiKeys',
    summary: "The signed-in user's keys of the search and the model, by their hints",
    response: apiKeyListSchema
  },
  setApiKey: {
    method: 'put',
    path: '/account/keys/{provider}',
    operationId: 'setApiKey',
    summary: "Keeps the signed-in user's key of a provider encrypted; answers its hint only",
    body: apiKeySchema,
    response: apiKeyStatusSchema
  },
  deleteApiKey: {
    method: 'delete',
    path: '/account/keys/{provider}',
    operationId: 'deleteApiKey',
    summary: "Deletes the signed-in user's key of a provider",
    response: deletedSchema
  }
} as const satisfies Record<string, ApiRoute>
