import type { ComponentProps, JSX } from 'react'
import { Select } from '@/components/ui/select'
import { DescribedField, type FieldText } from './described-field'

type SelectFieldProps = Omit<ComponentProps<typeof Select>, 'id' | 'name'> & FieldText & { readonly name: string }

/** A labelled select, as `TextField` is a labelled input. */
export function SelectField({ label, hint, error, caution, ...select }: SelectFieldProps): JSX.Element {
  return (
    <DescribedField
      label={label}
      hint={hint}
      error={error}
      caution={caution}
      control={(control) => <Select {...control} {...select} />}
    />
  )
}
