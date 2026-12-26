import 'reflect-metadata'
import type { Server } from 'node:http'
import type { INestApplication, NestApplicationOptions } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { API_PREFIX } from '@quaerentor/contracts'
import { stopAtTheSignal } from '@quaerentor/modules/nest'
import { UPLOAD_TIME_LIMIT_MS } from '@quaerentor/modules/site'
import { AppModule } from './app.module.js'
import { ApiExceptionFilter } from './http/api-exception.filter.js'
import { correlate } from './http/correlation.js'
import { requestLog } from './http/request-log.js'
import type { ApiServices } from './services.js'

/** What every API app has: a correlation id per request, the prefix of its routes, the one shape of its errors, a clean stop. */
export function configureApp(app: INestApplication): void {
  app.use(correlate)
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new ApiExceptionFilter())
  // Node.js ends a request that takes longer than five minutes to arrive; a video of 100 MB over a slow line may take longer (I-166)
  ;(app.getHttpServer() as Server).requestTimeout = UPLOAD_TIME_LIMIT_MS
  stopAtTheSignal(app)
}

/** The API's app: what every app has, and a line of the log for every request. */
export async function createApp(
  options: Pick<NestApplicationOptions, 'logger'>,
  services: ApiServices
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(services), options)
  configureApp(app)
  app.use(requestLog(services.log))
  return app
}
