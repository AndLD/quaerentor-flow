import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * What a page of the bots library says to a visitor whose address asked for the pages too often (I-198): to wait a moment, for about the seconds the API
 * named. The way back is the same address, which a reload opens.
 */
export function LibraryBusy({ seconds }: { seconds: number }): JSX.Element {
  const t = useTranslations('BotsLibrary.busy')
  return (
    <Card data-testid="library-busy" className="mx-auto max-w-xl">
      <meta name="robots" content="noindex, nofollow" />
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('lead')}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm" data-testid="library-busy-wait">
          {t('wait', { seconds })}
        </p>
      </CardContent>
      <CardFooter>
        <Button asChild variant="outline">
          <a href="">{t('retry')}</a>
        </Button>
      </CardFooter>
    </Card>
  )
}
