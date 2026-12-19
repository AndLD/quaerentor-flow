/** An outcome that a caller must look at: a value, or a typed failure. */
export type Result<Value, Failure> =
  { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly error: Failure }

export const succeeded = <Value>(value: Value): Result<Value, never> => ({ ok: true, value })

export const failed = <Failure>(error: Failure): Result<never, Failure> => ({ ok: false, error })
