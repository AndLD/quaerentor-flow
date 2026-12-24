import { useTranslations } from 'next-intl'
import { type JSX, useId } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** The option "Leave out media from Russia" with its reason in plain words (I-94): the same words wherever the option is shown. */
export function LeaveOutRussiaField({
  checked,
  disabled = false,
  onChange
}: {
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}): JSX.Element {
  const t = useTranslations('Bots.russia')
  const id = useId()
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-reason`}
        onCheckedChange={(next) => {
          onChange(next === true)
        }}
      />
      <Label htmlFor={id}>{t('label')}</Label>
      <p id={`${id}-reason`} className="col-start-2 text-sm text-muted-foreground">
        {t('reason')}
      </p>
    </div>
  )
}
