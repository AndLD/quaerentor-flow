import { useTranslations } from 'next-intl'
import type { LeaveTexts } from '@/components/ui/modal'

/** The question that a window asks before it throws away what was typed, in the language of the page. */
export function useLeaveTexts(): LeaveTexts {
  const t = useTranslations('Common.leave')
  return { message: t('message'), discard: t('discard'), keep: t('keep') }
}
