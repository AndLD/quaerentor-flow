'use client'

import { MenuIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState, type JSX, type ReactElement, type ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Link, usePathname } from '@/i18n/navigation'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

export interface NavigationItem {
  readonly href: string
  readonly label: string
  /** The name of the group the entry stands in; the entries after one another with the same name make one group, and an entry with none stands above the groups. */
  readonly group?: string
  /** An element, not a component: the server's frame passes it to this one. Decoration, hidden from a screen reader. */
  readonly icon: ReactElement
}

interface SidebarShellProps {
  readonly title: string
  readonly items: readonly NavigationItem[]
  /** What is the person's own, at the header's end: the bell and the menu. */
  readonly userMenu: ReactNode
  readonly children: ReactNode
}

/** The entries in runs of one group: a run with a name gets a heading, and an entry with none stands alone above them. */
function groupsOf(items: readonly NavigationItem[]): { name: string | undefined; items: NavigationItem[] }[] {
  const groups: { name: string | undefined; items: NavigationItem[] }[] = []
  for (const item of items) {
    const last = groups.at(-1)
    if (last !== undefined && last.name === item.group) last.items.push(item)
    else groups.push({ name: item.group, items: [item] })
  }
  return groups
}

function Navigation({ items, onNavigate }: { items: readonly NavigationItem[]; onNavigate?: () => void }): JSX.Element {
  const pathname = usePathname()
  const id = useId()
  return (
    <nav className="flex flex-col gap-3">
      {groupsOf(items).map(({ name, items: entries }, index) => {
        const headingId = `${id}-${String(index)}`
        return (
          <div
            key={name ?? ''}
            role={name === undefined ? undefined : 'group'}
            aria-labelledby={name === undefined ? undefined : headingId}
            className="flex flex-col gap-1"
          >
            {name === undefined ? null : (
              <p id={headingId} className="px-3 pt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {name}
              </p>
            )}
            {entries.map(({ href, label, icon }) => (
              <Button
                key={href}
                asChild
                className="w-full justify-start"
                variant={href === pathname ? 'outline' : 'ghost'}
              >
                <Link href={href} onClick={onNavigate} aria-current={href === pathname ? 'page' : undefined}>
                  {icon}
                  {label}
                </Link>
              </Button>
            ))}
          </div>
        )
      })}
    </nav>
  )
}

/** The layout of the cabinet and the admin area: a sidebar from 1024 pixels up, a menu below. */
export function SidebarShell({ title, items, userMenu, children }: SidebarShellProps): JSX.Element {
  const t = useTranslations('Common')
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <SkipLink />
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r p-4 lg:flex">
        <Link href="/">
          <Brand />
        </Link>
        <Navigation items={items} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Tight below 640 pixels, so that the header of a 360-pixel phone stays one row */}
        <header className="flex flex-wrap items-center justify-between gap-1 border-b px-2 py-3 sm:gap-2 sm:px-4">
          <div className="flex items-center gap-1 sm:gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden" aria-label={t('menu')}>
                  <MenuIcon />
                </Button>
              </SheetTrigger>
              <SheetContent closeLabel={t('close')} className="overflow-y-auto">
                <SheetTitle>
                  <Brand />
                </SheetTitle>
                <Navigation
                  items={items}
                  onNavigate={() => {
                    setOpen(false)
                  }}
                />
              </SheetContent>
            </Sheet>
            <span className="text-sm font-medium sm:text-base">{title}</span>
          </div>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
            <LanguageSwitch />
            {userMenu}
          </div>
        </header>
        <main id={CONTENT_ID} className="flex-1 px-4 py-6">
          {children}
        </main>
      </div>
    </div>
  )
}
