import type { PipeTransform } from '@nestjs/common'
import type { z } from 'zod'

/** Checks a request's body by the schema of its route; the error reaches the filter, which gives the one shape. */
export class ZodValidationPipe<Value> implements PipeTransform<unknown, Value> {
  constructor(private readonly schema: z.ZodType<Value>) {}

  transform(value: unknown): Value {
    return this.schema.parse(value)
  }
}
