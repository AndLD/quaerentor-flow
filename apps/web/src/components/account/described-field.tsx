import { type JSX, type ReactNode, useId } from 'react'
import { Label } from '@/components/ui/label'

/** What ties a control to its label and to its hint or error. */
interface ControlProps {
  readonly id: string
  readonly 'aria-invalid': true | undefined
  readonly 'aria-describedby': string | undefined
}

export interface FieldText {
  readonly label: string
  readonly hint?: string | undefined
  /** The text of what is wrong with the value; the field is marked invalid while there is one. */
  readonly error?: string | undefined
  /** A warning on the value that stops nothing; it stays beside the hint or the error. */
  readonly caution?: string | undefined
}

/** A labelled control whose hint, or the error in its place, is tied to it, so that a screen reader reads it with the field. */
export function DescribedField({
  label,
  hint,
  error,
  caution,
  action,
  control
}: FieldText & { action?: ReactNode; control: (props: ControlProps) => JSX.Element }): JSX.Element {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const cautionId = `${id}-caution`
  const said = error !== undefined ? errorId : hint !== undefined ? hintId : undefined
  const describedBy = [said, caution !== undefined ? cautionId : undefined].filter(Boolean).join(' ') || undefined

  const field = control({
    id,
    'aria-invalid': error === undefined ? undefined : true,
    'aria-describedby': describedBy
  })

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {action === undefined ? (
        field
      ) : (
        <div className="flex gap-2">
          {field}
          {action}
        </div>
      )}
      {hint !== undefined && error === undefined && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={errorId} data-selectable className="text-sm text-destructive">
          {error}
        </p>
      )}
      {caution !== undefined && (
        <p id={cautionId} className="border-l-2 border-warning pl-2 text-sm">
          {caution}
        </p>
      )}
    </div>
  )
}
