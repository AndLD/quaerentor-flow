import type { ComponentProps, JSX } from 'react'
import { Input } from '@/components/ui/input'
import { DescribedField, type FieldText } from './described-field'

type TextFieldProps = Omit<ComponentProps<typeof Input>, 'id' | 'name'> & FieldText & { readonly name: string }

/** A labelled input with its hint or its error. */
export function TextField({ label, hint, error, caution, ...input }: TextFieldProps): JSX.Element {
  return (
    <DescribedField
      label={label}
      hint={hint}
      error={error}
      caution={caution}
      control={(control) => <Input {...control} {...input} />}
    />
  )
}
