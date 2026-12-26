import { VERSION_MAKER, type VersionMaker } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

const LABEL = {
  [VERSION_MAKER.User]: 'makerUser',
  [VERSION_MAKER.Admin]: 'makerAdmin',
  [VERSION_MAKER.Service]: 'makerService',
  [VERSION_MAKER.Unknown]: 'makerUnknown'
} as const

/** Who made a version, and an automatic one marked so; the one of a version from before the maker was kept is not guessed. */
export function VersionMaker({ maker }: { maker: VersionMaker }): JSX.Element {
  const t = useTranslations('BotVersions')
  return (
    <span
      data-maker={maker}
      className={
        maker === VERSION_MAKER.Service
          ? 'w-fit rounded-md bg-muted px-2 py-0.5 text-xs font-medium'
          : 'text-sm text-muted-foreground'
      }
    >
      {t(LABEL[maker])}
    </span>
  )
}
