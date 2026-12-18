import { type JSX, useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** A labelled checkbox. */
export function CheckField({
  label,
  checked,
  disabled = false,
  onChange
}: {
  label: string
  /** `indeterminate` for a box that stands for several, some of them ticked: a screen reader says "mixed". */
  checked: boolean | 'indeterminate'
  disabled?: boolean
  onChange: (checked: boolean) => void
}): JSX.Element {
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(state) => {
          onChange(state === true)
        }}
      />
      <Label htmlFor={id}>{label}</Label>
    </div>
  )
}
