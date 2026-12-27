'use client'

import {
  COMPUTER_PLAYER_BEFOREHAND,
  PLAYER_RATIO,
  PLAYER_SHAPE,
  phonePlayerBeforehand,
  type PlayerShape,
  type VideoShape
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type CSSProperties, type JSX } from 'react'
import { Button } from '@/components/ui/button'

/** The choice for one kind of screen: what an admin chose, or none for the one chosen beforehand. */
export interface PlayerChoice {
  readonly computer: PlayerShape | null
  readonly phone: PlayerShape | null
}

const SHAPES: readonly PlayerShape[] = [PLAYER_SHAPE.Wide, PLAYER_SHAPE.Tall, PLAYER_SHAPE.Square]

const SCREEN = { Computer: 'computer', Phone: 'phone' } as const
type Screen = (typeof SCREEN)[keyof typeof SCREEN]

/**
 * The poster in a player of the shape that is chosen (I-230), whole on its black as it is on the landing page, so that the admin sees the black sides
 * before the save. It is as high as the biggest player is wide at most, so that a vertical one does not push the form down.
 */
function PlayerPreview({ poster, shape, label }: { poster: string; shape: PlayerShape; label: string }): JSX.Element {
  return (
    <div
      role="img"
      aria-label={label}
      data-testid={`player-preview-${shape}`}
      className="relative max-h-40 w-[min(100%,calc(10rem*var(--ratio)))] overflow-hidden rounded-md border bg-black [aspect-ratio:var(--ratio)]"
      style={{ '--ratio': PLAYER_RATIO[shape] } as CSSProperties}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the API serves it (or this page made it), not the optimizer, which would keep a copy */}
      <img src={poster} alt="" className="size-full object-contain" />
    </div>
  )
}

/**
 * The shape of the player of one video (I-230), on a computer and a tablet and on a phone apart: horizontal, vertical or square. The one that an admin
 * did not choose is the one chosen beforehand, which is marked and which a button goes back to; the poster is shown in the player that is chosen.
 */
export function IntroVideoPlayers({
  idPrefix,
  shape,
  poster,
  choice,
  disabled,
  onChange
}: {
  idPrefix: string
  /** The shape of the video's file, which the choice beforehand for a phone is worked out from. */
  shape: VideoShape | null
  /** The address of the poster that the previews show. */
  poster: string
  choice: PlayerChoice
  disabled: boolean
  onChange: (next: PlayerChoice) => void
}): JSX.Element {
  const t = useTranslations('AdminWebsite.videos.players')
  const beforehand: Record<Screen, PlayerShape> = {
    [SCREEN.Computer]: COMPUTER_PLAYER_BEFOREHAND,
    [SCREEN.Phone]: phonePlayerBeforehand(shape)
  }
  const screens: readonly Screen[] = [SCREEN.Computer, SCREEN.Phone]
  return (
    <fieldset className="grid min-w-0 gap-3" data-testid="intro-video-players">
      <legend className="text-sm font-medium">{t('title')}</legend>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {screens.map((screen) => {
          const chosen = screen === SCREEN.Computer ? choice.computer : choice.phone
          const effective = chosen ?? beforehand[screen]
          const set = (next: PlayerShape | null): void => {
            onChange(screen === SCREEN.Computer ? { ...choice, computer: next } : { ...choice, phone: next })
          }
          return (
            <fieldset key={screen} data-testid={`player-${screen}`} className="grid min-w-0 content-start gap-2">
              <legend className="text-sm font-medium">{t(screen)}</legend>
              {SHAPES.map((each) => (
                <label key={each} className="flex flex-wrap items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${idPrefix}-${screen}`}
                    value={each}
                    checked={effective === each}
                    disabled={disabled}
                    onChange={() => {
                      set(each)
                    }}
                  />
                  <span>
                    {t(`shape.${each}`)}
                    {beforehand[screen] === each && <span className="text-muted-foreground"> {t('beforehand')}</span>}
                  </span>
                </label>
              ))}
              <div className="flex flex-wrap items-center gap-3">
                <PlayerPreview
                  poster={poster}
                  shape={effective}
                  label={t('preview', { shape: t(`shape.${effective}`) })}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-8 whitespace-normal py-1"
                  disabled={disabled || chosen === null}
                  onClick={() => {
                    set(null)
                  }}
                >
                  {t('back')}
                </Button>
              </div>
            </fieldset>
          )
        })}
      </div>
    </fieldset>
  )
}
