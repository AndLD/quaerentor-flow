import 'reflect-metadata'
import type { Server } from 'node:http'
import type { INestApplication, NestApplicationOptions } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { API_PREFIX } from '@quaerentor/contracts'
import { type Clock, type ErrorReporter, type IncidentReporter, NO_ERROR_REPORTER } from '@quaerentor/kernel'
import { INCIDENT_REPORTER, stopAtTheSignal } from '@quaerentor/modules/nest'
import { UPLOAD_TIME_LIMIT_MS } from '@quaerentor/modules/site'
import { AppModule } from './app.module.js'
import { ApiExceptionFilter } from './http/api-exception.filter.js'
import { correlate } from './http/correlation.js'
import { requestLog } from './http/request-log.js'
import type { ApiServices } from './services.js'

/**
 * The most a JSON body may be: a new version of a legal page is sent in all six languages at once, which the privacy policy of 2027-01-01 makes
 * more than 100 KB, the default (I-232). No route takes a file in JSON; uploads are not read through this parser.
 */
export const JSON_BODY_LIMIT = '1mb'

/** What a failed request tells of, and the time it takes (task 18.3); an app without it, as a test of the shape of the errors, tells of nothing. */
export interface RequestIncidents {
  readonly reporter: IncidentReporter
  readonly clock: Clock
}

/** What every API app has: a correlation id per request, the prefix of its routes, the one shape of its errors, a clean stop. */
export function configureApp(
  app: INestApplication,
  reporter: ErrorReporter = NO_ERROR_REPORTER,
  incidents?: RequestIncidents
): void {
  app.use(correlate)
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new ApiExceptionFilter(reporter, incidents?.reporter, incidents?.clock))
  ;(app as NestExpressApplication).useBodyParser('json', { limit: JSON_BODY_LIMIT })
  // Node.js ends a request that takes longer than five minutes to arrive; a video of 100 MB over a slow line may take longer (I-166)
  ;(app.getHttpServer() as Server).requestTimeout = UPLOAD_TIME_LIMIT_MS
  stopAtTheSignal(app)
}

/** The API's app: what every app has, and a line of the log for every request. */
export async function createApp(
  options: Pick<NestApplicationOptions, 'logger'>,
  services: ApiServices
): Promise<INestApplication> {
  // The raw body of each request is kept beside the parsed one: the payment gateway's signature is checked on it (task 17.3)
  const settings: Pick<NestApplicationOptions, 'logger' | 'rawBody'> = { ...options, rawBody: true }
  const app = await NestFactory.create(AppModule.register(services), settings)
  configureApp(app, services.reporter, {
    reporter: app.get<symbol, IncidentReporter>(INCIDENT_REPORTER),
    clock: services.clock
  })
  app.use(requestLog(services.log))
  return app
}
