import 'reflect-metadata'
import { jest } from '@jest/globals'
import { Injectable, Module, type OnModuleDestroy } from '@nestjs/common'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import { NestFactory } from '@nestjs/core'
import { stopAtTheSignal } from '../../src/nest/index.js'

const closed: string[] = []
const quiet: Pick<NestApplicationContextOptions, 'logger' | 'abortOnError'> = { logger: false, abortOnError: false }

@Injectable()
class Resource implements OnModuleDestroy {
  onModuleDestroy(): void {
    closed.push('resource')
  }
}

@Module({ providers: [Resource] })
class EmptyModule {}

describe('stopAtTheSignal', () => {
  const signals = ['SIGTERM', 'SIGINT'] as const
  let before: Record<string, NodeJS.SignalsListener[]>

  beforeEach(() => {
    closed.length = 0
    before = Object.fromEntries(signals.map((signal) => [signal, process.listeners(signal)]))
  })

  afterEach(() => {
    for (const signal of signals) {
      for (const listener of process.listeners(signal)) {
        if (!before[signal]?.includes(listener)) process.removeListener(signal, listener)
      }
    }
    jest.restoreAllMocks()
  })

  it.each(signals)(
    'closes the app at %s and ends the process by itself, since nothing re-sends the signal to a PID 1',
    async (signal) => {
      const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
      const kill = jest.spyOn(process, 'kill').mockImplementation(() => true)
      const app = await NestFactory.createApplicationContext(EmptyModule, quiet)
      stopAtTheSignal(app)

      process.emit(signal, signal)
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(closed).toEqual(['resource'])
      expect(exit).toHaveBeenCalledWith(0)
      expect(kill).not.toHaveBeenCalled()
    }
  )
})
