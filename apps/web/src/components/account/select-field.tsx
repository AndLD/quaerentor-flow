import { type ComponentProps, type JSX, useId } from 'react'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'

interface SelectFieldProps extends Omit<ComponentProps<typeof Select>, 'id' | 'name'> {
  readonly name: string
  readonly label: string
}

/** A labelled select, as `TextField` is a labelled input. */
export function SelectField({ name, label, ...select }: SelectFieldProps): JSX.Element {
  const id = useId()
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={name} {...select} />
    </div>
  )
}
