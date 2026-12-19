import 'reflect-metadata'
import type { INestApplication, NestApplicationOptions } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { API_PREFIX } from '@quaerentor/contracts'
import { AppModule } from './app.module.js'
import { ApiExceptionFilter } from './http/api-exception.filter.js'
import { correlate } from './http/correlation.js'
import type { ApiServices } from './services.js'

/** What every API app has: a correlation id per request, the prefix of its routes, the one shape of its errors, a clean stop. */
export function configureApp(app: INestApplication): void {
  app.use(correlate)
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new ApiExceptionFilter())
  app.enableShutdownHooks()
}

export async function createApp(
  options: Pick<NestApplicationOptions, 'logger'>,
  services: ApiServices
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(services), options)
  configureApp(app)
  return app
}
