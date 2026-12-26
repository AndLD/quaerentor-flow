import 'reflect-metadata'
import type { INestApplicationContext } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { stopAtTheSignal } from '@quaerentor/modules/nest'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import { AppModule } from './app.module.js'
import type { RunnerServices } from './services.js'

export async function createRunner(
  options: Pick<NestApplicationContextOptions, 'logger'>,
  services: RunnerServices
): Promise<INestApplicationContext> {
  const runner = await NestFactory.createApplicationContext(AppModule.register(services), options)
  stopAtTheSignal(runner)
  return runner
}
