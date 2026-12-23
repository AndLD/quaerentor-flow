import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Link } from '@/i18n/navigation'
import { AREA_PATH } from '@/lib/session/areas'
import { MaintenanceEnd } from './maintenance-end'

/** What the website says while it is under maintenance: that it is, when it is expected to end if an admin said, and the way in for the admins. */
export function MaintenanceCard({ active, expectedEnd }: { active: boolean; expectedEnd: string | null }): JSX.Element {
  const t = useTranslations('Maintenance')
  if (!active) {
    return (
      <Card data-testid="maintenance-page">
        <CardHeader>
          <CardTitle>{t('noneTitle')}</CardTitle>
          <CardDescription>{t('noneLead')}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild variant="outline">
            <Link href="/">{t('home')}</Link>
          </Button>
        </CardFooter>
      </Card>
    )
  }
  return (
    <Card data-testid="maintenance-page">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('lead')}</CardDescription>
      </CardHeader>
      <CardContent>
        {expectedEnd === null ? (
          <p className="text-sm" data-testid="maintenance-no-end">
            {t('noEnd')}
          </p>
        ) : (
          <MaintenanceEnd iso={expectedEnd} />
        )}
      </CardContent>
      <CardFooter>
        <Button asChild variant="outline">
          <Link href={{ pathname: '/sign-in', query: { next: AREA_PATH.Admin } }}>{t('admins')}</Link>
        </Button>
      </CardFooter>
    </Card>
  )
}
