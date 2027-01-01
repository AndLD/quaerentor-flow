'use client'

import { ChevronDownIcon, MenuIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState, type JSX, type ReactElement, type ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Link, usePathname } from '@/i18n/navigation'
import { AnchorLanding } from '@/components/finder/anchor-landing'
import { foldsCookie } from '@/lib/admin/menu-folds'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

/** A named group of the menu: its key keeps its fold, its label is its heading, and a group with a parent stands inside it. */
export interface NavigationGroup {
  readonly key: string
  readonly label: string
  readonly parent?: NavigationGroup
}

export interface NavigationItem {
  readonly href: string
  readonly label: string
  /** The group the entry stands in; the entries of one group stand together under its heading, and an entry with none stands above the groups. */
  readonly group?: NavigationGroup
  /** An element, not a component: the server's frame passes it to this one. Decoration, hidden from a screen reader. */
  readonly icon: ReactElement
}

interface SidebarShellProps {
  readonly title: string
  readonly items: readonly NavigationItem[]
  /** The keys of the groups of the root level that the person left folded: the server reads them from the cookie, so that the first paint is the folded one. */
  readonly folded?: readonly string[]
  /** The search of the area's pages and settings, at the header's start of the right side; none where the person has nothing to open. */
  readonly search?: ReactNode
  /** The link to the bots library, to the left of the language and the person's menu; none while the page is hidden. */
  readonly libraryLink?: ReactNode
  /** What is the person's own, at the header's end: the bell and the menu. */
  readonly userMenu: ReactNode
  readonly children: ReactNode
}

interface GroupNode {
  readonly group: NavigationGroup
  readonly children: TreeNode[]
}
type TreeNode = GroupNode | NavigationItem

const isGroupNode = (node: TreeNode): node is GroupNode => 'children' in node

/** The groups of an entry from the root level inward. */
function pathOf(group: NavigationGroup | undefined): NavigationGroup[] {
  return group === undefined ? [] : [...pathOf(group.parent), group]
}

/** The entries as a tree: a group stands where its first entry does, whatever stands between its entries, and an entry with none stands at the root. */
function treeOf(items: readonly NavigationItem[]): TreeNode[] {
  const root: TreeNode[] = []
  for (const item of items) {
    let level = root
    for (const group of pathOf(item.group)) {
      let node = level.find((known): known is GroupNode => isGroupNode(known) && known.group.key === group.key)
      if (node === undefined) {
        node = { group, children: [] }
        level.push(node)
      }
      level = node.children
    }
    level.push(item)
  }
  return root
}

const holds = (node: TreeNode, pathname: string): boolean =>
  isGroupNode(node) ? node.children.some((child) => holds(child, pathname)) : node.href === pathname

interface BranchProps {
  readonly nodes: readonly TreeNode[]
  readonly pathname: string
  readonly idPrefix: string
  readonly folded: ReadonlySet<string>
  readonly onToggle: (key: string) => void
  readonly onNavigate?: () => void
}

function Entry({
  item,
  pathname,
  onNavigate
}: {
  item: NavigationItem
  pathname: string
  onNavigate?: () => void
}): JSX.Element {
  const current = item.href === pathname
  return (
    <Button asChild className="w-full justify-start" variant={current ? 'outline' : 'ghost'}>
      <Link href={item.href} onClick={onNavigate} aria-current={current ? 'page' : undefined}>
        {item.icon}
        {item.label}
      </Link>
    </Button>
  )
}

/** A group of the root level: its heading is a button that folds it, and it shows that it holds the open page also when it is folded. */
function FoldingGroup({ node, ...rest }: BranchProps & { node: GroupNode }): JSX.Element {
  const t = useTranslations('Common')
  const { pathname, idPrefix, folded, onToggle } = rest
  const open = !folded.has(node.group.key)
  const labelId = `${idPrefix}-${node.group.key}-label`
  const panelId = `${idPrefix}-${node.group.key}-panel`
  const holdsOpenPage = holds(node, pathname)
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          onToggle(node.group.key)
        }}
        className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-1 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span id={labelId} className={holdsOpenPage ? 'font-semibold text-foreground' : undefined}>
          {node.group.label}
        </span>
        <span className="flex items-center gap-1">
          {holdsOpenPage && !open ? (
            <>
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              <span className="sr-only">{t('holdsOpenPage')}</span>
            </>
          ) : null}
          <ChevronDownIcon className={open ? 'size-4' : 'size-4 -rotate-90'} aria-hidden="true" />
        </span>
      </button>
      <div id={panelId} hidden={!open} className={open ? 'flex flex-col gap-1' : 'hidden'}>
        <Branch {...rest} nodes={node.children} />
      </div>
    </div>
  )
}

/** A group inside another: a heading and its entries, which do not fold, since the group around them does. */
function InnerGroup({ node, ...rest }: BranchProps & { node: GroupNode }): JSX.Element {
  const labelId = `${rest.idPrefix}-${node.group.key}-label`
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1 pt-1">
      <p id={labelId} className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {node.group.label}
      </p>
      <div className="ml-3 flex flex-col gap-1 border-l pl-1">
        <Branch {...rest} nodes={node.children} />
      </div>
    </div>
  )
}

function Branch(props: BranchProps): JSX.Element {
  const { nodes, pathname, onNavigate } = props
  return (
    <>
      {nodes.map((node) => {
        if (!isGroupNode(node)) return <Entry key={node.href} item={node} pathname={pathname} onNavigate={onNavigate} />
        return node.group.parent === undefined ? (
          <FoldingGroup key={node.group.key} node={node} {...props} />
        ) : (
          <InnerGroup key={node.group.key} node={node} {...props} />
        )
      })}
    </>
  )
}

function Navigation({
  items,
  folded,
  onToggle,
  onNavigate
}: {
  items: readonly NavigationItem[]
  folded: ReadonlySet<string>
  onToggle: (key: string) => void
  onNavigate?: () => void
}): JSX.Element {
  const pathname = usePathname()
  const idPrefix = useId()
  return (
    <nav className="flex flex-col gap-3">
      <Branch
        nodes={treeOf(items)}
        pathname={pathname}
        idPrefix={idPrefix}
        folded={folded}
        onToggle={onToggle}
        onNavigate={onNavigate}
      />
    </nav>
  )
}

/** The layout of the cabinet and the admin area: a sidebar from 1024 pixels up, a menu below. */
export function SidebarShell({
  title,
  items,
  folded: initiallyFolded = [],
  search,
  libraryLink,
  userMenu,
  children
}: SidebarShellProps): JSX.Element {
  const t = useTranslations('Common')
  const [open, setOpen] = useState(false)
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(initiallyFolded))
  const toggle = (key: string): void => {
    const next = new Set(folded)
    if (!next.delete(key)) next.add(key)
    setFolded(next)
    document.cookie = foldsCookie([...next], window.location.protocol === 'https:')
  }

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <SkipLink />
      <AnchorLanding />
      <aside className="hidden w-64 shrink-0 flex-col gap-4 border-r p-4 lg:flex">
        <Link href="/">
          <Brand />
        </Link>
        <Navigation items={items} folded={folded} onToggle={toggle} />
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
                  folded={folded}
                  onToggle={toggle}
                  onNavigate={() => {
                    setOpen(false)
                  }}
                />
              </SheetContent>
            </Sheet>
            <span className="text-sm font-medium sm:text-base">{title}</span>
          </div>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
            {search}
            {libraryLink}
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
