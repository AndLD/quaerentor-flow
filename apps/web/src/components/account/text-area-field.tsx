import type { ComponentProps, JSX } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { DescribedField, type FieldText } from './described-field'

type TextAreaFieldProps = Omit<ComponentProps<typeof Textarea>, 'id' | 'name'> & FieldText & { readonly name: string }

/** A labelled field of several lines, as `TextField` is of one. */
export function TextAreaField({ label, hint, error, ...area }: TextAreaFieldProps): JSX.Element {
  return (
    <DescribedField
      label={label}
      hint={hint}
      error={error}
      control={(control) => <Textarea {...control} {...area} />}
    />
  )
}
