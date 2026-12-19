import type { ComponentProps, JSX, ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { DescribedField, type FieldText } from './described-field'

type TextFieldProps = Omit<ComponentProps<typeof Input>, 'id' | 'name'> &
  FieldText & {
    readonly name: string
    /** A button beside the input, the magnifier of a search. */
    readonly action?: ReactNode
  }

/** A labelled input with its hint or its error. */
export function TextField({ label, hint, error, caution, action, ...input }: TextFieldProps): JSX.Element {
  return (
    <DescribedField
      label={label}
      hint={hint}
      error={error}
      caution={caution}
      action={action}
      control={(control) => <Input {...control} {...input} />}
    />
  )
}
