import { z } from 'zod'
import { ZodValidationPipe } from '../../src/nest/index.js'

describe('the validation of a body', () => {
  it('gives the parsed body, or throws the error that the filter of the API shapes', () => {
    const pipe = new ZodValidationPipe(z.object({ name: z.string().trim() }))

    expect(pipe.transform({ name: ' News ' })).toEqual({ name: 'News' })
    expect(() => pipe.transform({})).toThrow(z.ZodError)
  })
})
