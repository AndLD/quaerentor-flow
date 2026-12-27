'use client'

import { ChevronDownIcon, MenuIcon } from 'lucide-react'
import type { JSX } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Link, usePathname } from '@/i18n/navigation'
import { cn } from '@/lib/utils'

/** An entry of the navigation: its words, written by the server in the page's language, and where it leads (an address of the site, or an outside one). */
export interface NavLink {
  readonly label: string
  readonly href: string
  /** An address outside the site: it opens in a new tab. */
  readonly external?: boolean
}

/** The menu "Services": the entries, and an entry apart from them by a line (the social project's page, which only those who may open it get). */
export interface NavMenu {
  readonly label: string
  readonly items: readonly NavLink[]
  readonly apart: NavLink | null
}

/**
 * What the server hands the navigation. Every word is one the visitor may see: an entry of hidden content is not in it, so it is in nothing that
 * is sent to a browser that may not see it, also not as a closed menu's text (I-226).
 */
export interface SiteNavEntries {
  readonly services: NavMenu
  readonly links: readonly NavLink[]
  /** What the phone's menu holds besides the entries above: what the header has no room for there. */
  readonly onPhone: readonly NavLink[]
  readonly labels: { readonly navigation: string; readonly menu: string }
}

const ITEM =
  'inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium whitespace-nowrap xl:px-3 transition-colors hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-accent'

/** Whether the page is the entry's own or one below it: an address with a section (`/#how`) is the landing page's and is never the open page. */
function isCurrent(pathname: string, href: string): boolean {
  if (href.includes('#') || href.startsWith('http')) return false
  return pathname === href || pathname.startsWith(`${href}/`)
}

const currentOf = (pathname: string, href: string): 'page' | undefined =>
  isCurrent(pathname, href) ? 'page' : undefined

function MenuEntry({ entry, pathname }: { entry: NavLink; pathname: string }): JSX.Element {
  return (
    <DropdownMenuItem asChild>
      {entry.external === true ? (
        <a href={entry.href} target="_blank" rel="noopener noreferrer">
          {entry.label}
        </a>
      ) : (
        <Link href={entry.href} aria-current={currentOf(pathname, entry.href)}>
          {entry.label}
        </Link>
      )}
    </DropdownMenuItem>
  )
}

/** The entries of the menu "Services", the one apart below a line. */
function ServicesEntries({ menu, pathname }: { menu: NavMenu; pathname: string }): JSX.Element {
  return (
    <>
      {menu.items.map((entry) => (
        <MenuEntry key={entry.href} entry={entry} pathname={pathname} />
      ))}
      {menu.apart !== null && (
        <>
          {menu.items.length > 0 && <DropdownMenuSeparator />}
          <MenuEntry entry={menu.apart} pathname={pathname} />
        </>
      )}
    </>
  )
}

/**
 * The website's navigation (I-226). From the width of a small desktop (1024 pixels) it stands in the middle of the header: the menu "Services", then the links; below
 * it, one button opens one menu with the same entries. Both menus are Radix's: the keyboard opens and walks them, Escape closes them, and the
 * trigger tells a screen reader whether the menu is open. The entry of the open page is marked as the current one.
 */
export function SiteNav({ entries }: { entries: SiteNavEntries }): JSX.Element {
  const pathname = usePathname()
  const { services, links, onPhone, labels } = entries
  const servicesCurrent = [...services.items, ...(services.apart === null ? [] : [services.apart])].some((entry) =>
    isCurrent(pathname, entry.href)
  )

  return (
    <>
      <nav aria-label={labels.navigation} className="hidden min-w-0 flex-1 justify-center lg:flex">
        <ul className="flex items-center gap-1">
          {services.items.length + (services.apart === null ? 0 : 1) > 0 && (
            <li>
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn(
                    ITEM,
                    'cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
                  )}
                  aria-current={servicesCurrent ? 'true' : undefined}
                >
                  {services.label}
                  <ChevronDownIcon className="size-4" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <ServicesEntries menu={services} pathname={pathname} />
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          )}
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className={cn(ITEM, 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50')}
                aria-current={currentOf(pathname, link.href)}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="ml-auto lg:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label={labels.menu} title={labels.menu}>
              <MenuIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[calc(100vw-1rem)]">
            {services.items.length + (services.apart === null ? 0 : 1) > 0 && (
              <>
                <DropdownMenuLabel>{services.label}</DropdownMenuLabel>
                <ServicesEntries menu={services} pathname={pathname} />
                <DropdownMenuSeparator />
              </>
            )}
            {links.map((link) => (
              <MenuEntry key={link.href} entry={link} pathname={pathname} />
            ))}
            {onPhone.length > 0 && <DropdownMenuSeparator />}
            {onPhone.map((entry) => (
              <MenuEntry key={entry.href} entry={entry} pathname={pathname} />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  )
}
