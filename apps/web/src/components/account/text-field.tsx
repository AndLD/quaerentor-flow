import { type ComponentProps, type JSX, useId } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, 'id' | 'name'> {
  readonly name: string
  readonly label: string
  readonly hint?: string
  /** The text of what is wrong with the value; the field is marked invalid while there is one. */
  readonly error?: string | undefined
}

/** A labelled input whose hint, or the error in its place, is tied to it, so that a screen reader reads it with the field. */
export function TextField({ name, label, hint, error, ...input }: TextFieldProps): JSX.Element {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = error !== undefined ? errorId : hint !== undefined ? hintId : undefined

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy}
        {...input}
      />
      {hint !== undefined && error === undefined && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
