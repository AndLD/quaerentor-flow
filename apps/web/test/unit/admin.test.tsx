import type { Account, Admin, OwnAccess, Permission, Role } from '@quaerentor/contracts'
import { PERMISSION, PERMISSIONS } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import AdminLayout from '../../src/app/[locale]/admin/layout'
import AdminsPage from '../../src/app/[locale]/admin/admins/page'
import AdminPage from '../../src/app/[locale]/admin/page'
import RolesPage from '../../src/app/[locale]/admin/roles/page'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockWays = jest.fn(() => ways(true, true))
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const ways = (password: boolean, authenticator: boolean): { data: object; response: { status: number } } => ({
  data: { password, passwordAllowed: false, google: { available: true, linked: true }, authenticator },
  response: { status: 200 }
})
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
let mockFolds: string | undefined
jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => (mockFolds === undefined ? undefined : { value: mockFolds }) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin',
  useRouter: () => mockRouter,
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = { id: 'a', email: 'ann@example.com', access: 'active', eraseAt: null } as Account
const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })
const access = (permissions: readonly Permission[], secondFactor = true): OwnAccess => ({
  roles: permissions.length === 0 ? [] : [{ id: '00000000-0000-4000-8000-000000000001', name: 'keepers' }],
  permissions: [...permissions],
  secondFactor
})
const SUPER = '00000000-0000-4000-8000-000000000001'
const SUPPORT = '00000000-0000-4000-8000-000000000002'
const role = (id: string, name: string, permissions: Permission[], builtIn = false, holders = 1): Role => ({
  id,
  name,
  permissions,
  builtIn,
  holders
})
const roles = [
  role(SUPER, 'super-admin', [...PERMISSIONS], true),
  role(SUPPORT, 'support', [PERMISSION.UsersView], false, 0)
]
/** The menu as its named groups show it: each group's heading with its links (an inner group's too, under its own heading), and the entries above the groups under none. */
const groups = (): Record<string, string[]> => {
  const nav = within(screen.getAllByRole('navigation')[0] as HTMLElement)
  const named: Record<string, string[]> = {}
  for (const group of nav.queryAllByRole('group', { hidden: true })) {
    const heading = (document.getElementById(group.getAttribute('aria-labelledby') as string) as HTMLElement)
      .textContent
    named[heading] = within(group)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.textContent)
  }
  const grouped = new Set(Object.values(named).flat())
  const above = nav.getAllByRole('link', { hidden: true }).map((link) => link.textContent)
  return { ...named, '': above.filter((label) => !grouped.has(label)) }
}

const links = (): string[] =>
  within(screen.getAllByRole('navigation')[0] as HTMLElement)
    .getAllByRole('link')
    .map((link) => link.textContent)

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockGet.mockImplementation((path) =>
    Promise.resolve(
      path === '/admin/roles'
        ? { data: { roles }, response: { status: 200 } }
        : path === '/account/security'
          ? mockWays()
          : { data: { admins: [] }, response: { status: 200 } }
    )
  )
})

describe('the shell of the admin area', () => {
  it('shows the pages of the permissions an admin holds, and of every role they hold', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView]))
    const { unmount } = renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(links()).toEqual(['Overview', 'Dashboard'])
    expect(screen.getByRole('main')).toHaveTextContent('inside')
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument()
    unmount()

    // Two roles: the pages of both
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView, PERMISSION.RolesManage, PERMISSION.AdminsManage]))
    const second = renderIn('uk', await AdminLayout({ children: 'inside', params: params('uk') }))
    expect(links()).toEqual(['Огляд', 'Стан сервісу', 'Ролі', 'Адміни'])
    second.unmount()

    // One of them taken: only its pages go
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView, PERMISSION.RolesManage]))
    renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(links()).toEqual(['Overview', 'Dashboard', 'Roles'])
  })

  it('puts the pages in named groups, and leaves out a group with no page the admin may open', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView, PERMISSION.UsersView, PERMISSION.AuditView]))
    const { unmount } = renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(groups()).toEqual({
      '': ['Overview', 'Dashboard'],
      'Users and access': ['Users'],
      'The service': ['Audit log']
    })
    unmount()

    // Every permission: all four groups, in the order of the list, and the website's own inside the service
    mockAccess.mockResolvedValue(access(PERMISSIONS))
    const all = renderIn('uk', await AdminLayout({ children: 'inside', params: params('uk') }))
    expect(Object.keys(groups())).toEqual([
      'Користувачі та доступ',
      'Боти та їхні запуски',
      'Пошук і джерела',
      'Сервіс',
      'Вміст сайту',
      ''
    ])
    expect(groups()['Вміст сайту']).toEqual(['Видимість сторінок', 'Тексти сайту', 'Юридичні сторінки'])
    expect(groups()['Пошук і джерела']).toContain('Бібліотека джерел')
    expect(groups()['']).toHaveLength(2)
    all.unmount()

    // No page of the admin's own: the overview alone, with no group
    mockAccess.mockResolvedValue(access([PERMISSION.SignupManage]))
    renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(groups()).toEqual({ '': ['Overview'], 'Users and access': ['Sign-up'] })
  })

  it('shows the inner group with the one page of it that the admin may open, and leaves it out when they may open none', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.LegalManage, PERMISSION.AuditView]))
    const { unmount } = renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(groups()).toEqual({
      '': ['Overview'],
      'The service': ['Legal pages', 'Audit log'],
      'Website content': ['Legal pages']
    })
    unmount()

    mockAccess.mockResolvedValue(access([PERMISSION.AuditView]))
    renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(groups()).toEqual({ '': ['Overview'], 'The service': ['Audit log'] })
  })

  it('draws the first menu with the groups folded that the cookie names, so that nothing jumps while the page loads', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView, PERMISSION.BotsView, PERMISSION.AuditView]))
    mockFolds = 'bots%2Cservice'
    renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    mockFolds = undefined

    const nav = within(screen.getAllByRole('navigation')[0] as HTMLElement)
    expect(nav.getByRole('button', { name: 'Users and access' })).toHaveAttribute('aria-expanded', 'true')
    expect(nav.getByRole('button', { name: 'Bots and their runs' })).toHaveAttribute('aria-expanded', 'false')
    expect(nav.getByRole('button', { name: 'The service' })).toHaveAttribute('aria-expanded', 'false')
    expect(nav.getByRole('link', { name: 'Users' })).toBeVisible()
    expect(nav.queryByRole('link', { name: 'Bots' })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument()
  })

  it('keeps the pages of a group next to one another, so that no group is split in the menu', () => {
    const seen: (string | null)[] = []
    for (const { group } of ADMIN_PAGES) if (seen.at(-1) !== group) seen.push(group)
    expect(seen.filter((group) => group !== null)).toEqual([...new Set(seen.filter((group) => group !== null))])
  })

  it('does not exist for a user with no role, and is closed, with no pages, for a session without the second factor', async () => {
    mockAccess.mockResolvedValue(access([]))
    await expect(AdminLayout({ children: 'inside', params: params('en') })).rejects.toThrow('NOT_FOUND')

    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage], false))
    renderIn('en', await AdminLayout({ children: 'inside', params: params('en') }))
    expect(screen.getByRole('heading', { name: 'The admin area is closed' })).toBeInTheDocument()
    expect(screen.queryByText('inside')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admins' })).not.toBeInTheDocument()
  })

  it.each([
    ['en', true, true, /opened without the code.*your password and the code/, false],
    ['en', true, false, /no authenticator app.*Turn one on/, true],
    ['en', false, false, /Google alone.*first password/, true],
    ['uk', true, false, /немає застосунку-автентифікатора/, true]
  ] as const)(
    'tells in %s why it is closed: password %s, authenticator %s',
    async (locale, password, authenticator, reason, linked) => {
      mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage], false))
      mockWays.mockReturnValue(ways(password, authenticator))
      renderIn(locale, await AdminLayout({ children: 'inside', params: params(locale) }))
      expect(screen.getByRole('main')).toHaveTextContent(reason)
      const link = screen.queryByRole('link', { name: /security settings|налаштування безпеки/i })
      expect(link !== null).toBe(linked)
      if (link !== null) expect(link).toHaveAttribute('href', `/${locale}/app/settings/security`)
    }
  )

  it('opens the page of a permission to its holders only, and never to a session without the second factor', async () => {
    for (const held of [[], [PERMISSION.UsersView]]) {
      mockAccess.mockResolvedValue(access(held))
      await expect(RolesPage({ params: params('en') })).rejects.toThrow('NOT_FOUND')
      await expect(AdminsPage({ params: params('en') })).rejects.toThrow('NOT_FOUND')
    }
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage]))
    await expect(AdminsPage({ params: params('en') })).rejects.toThrow('NOT_FOUND')
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage], false))
    await expect(AdminsPage({ params: params('en') })).rejects.toThrow('NOT_FOUND')
  })

  it('names the pages by their paths, and every admin sees the overview', () => {
    expect(adminPageAt('/roles').label).toBe('roles')
    expect(() => adminPageAt('/nowhere')).toThrow('No page')
    expect(isOpenTo(adminPageAt(''), [])).toBe(true)
    expect(isOpenTo(adminPageAt('/admins'), [PERMISSION.UsersView])).toBe(false)
  })

  it('has an overview page', () => {
    renderIn('en', <AdminPage />)
    expect(screen.getByRole('heading', { name: 'Admin area' })).toBeInTheDocument()
  })
})

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

describe('the roles page', () => {
  it('lists the roles, and lets who holds roles.manage make, change and delete one', async () => {
    const asked = stubApi({
      'POST /api/admin/roles': () =>
        json(role('00000000-0000-4000-8000-000000000003', 'readers', [PERMISSION.UsersView], false, 0)),
      'PUT /api/admin/roles/00000000-0000-4000-8000-000000000002': () => json(role(SUPPORT, 'helpers', [], false, 0)),
      'DELETE /api/admin/roles/00000000-0000-4000-8000-000000000002': () => json({ deleted: true })
    })
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage, PERMISSION.UsersView]))
    renderIn('en', await RolesPage({ params: params('en') }))
    expect(screen.getByRole('heading', { name: 'super-admin' })).toBeInTheDocument()
    expect(screen.getByText(/never changed or deleted/)).toBeInTheDocument()
    press('Make a role')
    const maker = screen.getByRole('dialog', { name: 'Make a role' })
    // What the admin does not hold is shown and cannot be given
    expect(within(maker).getByLabelText('users.manage')).toBeDisabled()
    expect(within(maker).getByLabelText('users.view')).toBeEnabled()
    fireEvent.change(within(maker).getByLabelText('Name'), { target: { value: 'readers' } })
    fireEvent.click(within(maker).getByLabelText('users.view'))
    fireEvent.click(within(maker).getByRole('button', { name: 'Make the role' }))
    // A saved role closes the window and shows in the list
    await screen.findByRole('heading', { name: 'readers' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(asked[0]).toEqual({
      method: 'POST',
      path: '/api/admin/roles',
      body: { name: 'readers', permissions: ['users.view'] }
    })

    const card = screen.getByRole('heading', { name: 'support' }).closest('section') as HTMLElement
    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }))
    const changer = within(screen.getByRole('dialog', { name: 'Change the role support' }))
    fireEvent.change(changer.getByLabelText('Name'), { target: { value: 'helpers' } })
    fireEvent.click(changer.getByLabelText('users.view'))
    fireEvent.click(changer.getByRole('button', { name: 'Save the role' }))
    await screen.findByRole('heading', { name: 'helpers' })
    expect(asked[1]).toMatchObject({ method: 'PUT', body: { name: 'helpers', permissions: [] } })

    const helpers = screen.getByRole('heading', { name: 'helpers' }).closest('section') as HTMLElement
    fireEvent.click(within(helpers).getByRole('button', { name: 'Delete' }))
    expect(within(helpers).getByText(/Delete the role helpers\?/)).toBeInTheDocument()
    fireEvent.click(within(helpers).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(helpers).getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(helpers).getByRole('button', { name: 'Delete the role' }))
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'helpers' })).not.toBeInTheDocument()
    })
  })

  it('tells a refusal in its own words, and gives an admin who only holds admins.manage the roles to read', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage, PERMISSION.UsersView]))
    stubApi({ 'POST /api/admin/roles': () => refusal('role_name_taken', 409) })
    renderIn('uk', await RolesPage({ params: params('uk') }))
    press('Створити роль')
    type('Назва', 'support')
    press('Створити роль')
    // The refused save keeps the window open with what was typed
    expect(await screen.findByRole('alert')).toHaveTextContent('Інша роль має таку назву')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Назва')).toHaveValue('support')
    type('Назва', '')
    press('Створити роль')
    expect(await screen.findByText('Дайте ролі назву до 60 символів.')).toBeInTheDocument()
  })

  it('shows the roles without the means to change them to an admin who holds admins.manage only', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    renderIn('en', await RolesPage({ params: params('en') }))
    expect(screen.getByRole('heading', { name: 'support' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make a role' })).not.toBeInTheDocument()
  })
})

describe('the sections of the form of a role', () => {
  const maker = (): HTMLElement => screen.getByRole('dialog', { name: 'Make a role' })
  const openMaker = (): void => {
    fireEvent.click(screen.getByRole('button', { name: 'Make a role' }))
  }
  const state = (name: string): string | null =>
    within(maker()).getByRole('checkbox', { name }).getAttribute('aria-checked')
  const press = (name: string): void => {
    fireEvent.click(within(maker()).getByRole('checkbox', { name }))
  }

  it('tick and clear all of a section, and stand in between when some of it is ticked', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage, PERMISSION.AdminsManage]))
    renderIn('en', await RolesPage({ params: params('en') }))
    openMaker()
    const group = within(maker()).getByRole('group', { name: 'Roles and admins' })
    expect(within(group).getAllByRole('checkbox')).toHaveLength(3)
    expect(state('Roles and admins')).toBe('false')

    press('roles.manage')
    expect(state('Roles and admins')).toBe('mixed')
    press('Roles and admins')
    expect([state('Roles and admins'), state('roles.manage'), state('admins.manage')]).toEqual(['true', 'true', 'true'])
    press('Roles and admins')
    expect([state('Roles and admins'), state('roles.manage'), state('admins.manage')]).toEqual([
      'false',
      'false',
      'false'
    ])
  })

  it('tick only what the admin holds, send it, and cannot be used where they hold nothing', async () => {
    const asked = stubApi({
      'POST /api/admin/roles': () =>
        json(role('00000000-0000-4000-8000-000000000003', 'readers', [PERMISSION.UsersView], false, 0))
    })
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage, PERMISSION.UsersView, PERMISSION.UsersLimits]))
    renderIn('en', await RolesPage({ params: params('en') }))
    openMaker()
    expect(within(maker()).getByRole('checkbox', { name: 'Promo and referrals' })).toBeDisabled()

    const section = within(maker()).getByRole('checkbox', { name: 'Users and sign-up' })
    expect(section).toHaveAccessibleDescription('Ticked of those you hold: 0 of 2')
    press('Users and sign-up')
    expect(section).toHaveAccessibleDescription('Ticked of those you hold: 2 of 2')
    expect([state('users.view'), state('users.limits'), state('users.manage')]).toEqual(['true', 'true', 'false'])
    expect(state('Users and sign-up')).toBe('mixed')
    // With all they hold ticked, a second press clears it, though the section is not fully ticked
    press('Users and sign-up')
    expect([state('users.view'), state('users.limits')]).toEqual(['false', 'false'])
    press('Users and sign-up')

    fireEvent.change(within(maker()).getByLabelText('Name'), { target: { value: 'readers' } })
    fireEvent.click(within(maker()).getByRole('button', { name: 'Make the role' }))
    await screen.findByRole('heading', { name: 'readers' })
    expect(asked[0]?.body).toEqual({ name: 'readers', permissions: ['users.view', 'users.limits'] })
  })

  it('leave a permission the admin does not hold as the role has it', async () => {
    const asked = stubApi({
      'PUT /api/admin/roles/00000000-0000-4000-8000-000000000002': () => json(role(SUPPORT, 'support', [], false, 0))
    })
    // The role gives users.view, which this admin does not hold
    mockAccess.mockResolvedValue(access([PERMISSION.RolesManage, PERMISSION.UsersManage]))
    renderIn('en', await RolesPage({ params: params('en') }))
    const card = screen.getByRole('heading', { name: 'support' }).closest('section') as HTMLElement
    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }))
    const window = within(screen.getByRole('dialog'))
    const section = window.getByRole('checkbox', { name: 'Users and sign-up' })

    fireEvent.click(section)
    fireEvent.click(section)
    expect(window.getByRole('checkbox', { name: 'users.view' })).toBeChecked()
    expect(window.getByRole('checkbox', { name: 'users.manage' })).not.toBeChecked()
    fireEvent.click(window.getByRole('button', { name: 'Save the role' }))
    await waitFor(() => {
      expect(asked[0]?.body).toEqual({ name: 'support', permissions: ['users.view'] })
    })
  })

  it.each([
    ['en', 'Users and sign-up', 'Roles and admins'],
    ['uk', 'Користувачі та реєстрація', 'Ролі та адміністратори']
  ] as const)('are how the card of a role lists what it gives, in %s', async (locale, users, others) => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    renderIn(locale, await RolesPage({ params: params(locale) }))
    const card = screen.getByRole('heading', { name: 'support' }).closest('section') as HTMLElement

    expect(
      within(card)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual([users])
    expect(within(card).getByRole('definition')).toHaveTextContent('users.view')
    expect(card).not.toHaveTextContent(others)
  })
})

const admin = (roleList: Role[]): Admin => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  email: 'bob@example.com',
  name: null,
  authenticator: true,
  roles: roleList.map(({ id, name }) => ({ id, name }))
})

describe('the admins page', () => {
  const user = '00000000-0000-4000-8000-0000000000aa'

  it('finds a user, gives them a role and takes it, and drops them from the list when none is left', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    const asked = stubApi({
      'POST /api/admin/admins/search': () => json(admin([])),
      [`PUT /api/admin/admins/${user}/roles/${SUPER}`]: () => json(admin([roles[0] as Role])),
      [`DELETE /api/admin/admins/${user}/roles/${SUPER}`]: () => json(admin([]))
    })
    renderIn('en', await AdminsPage({ params: params('en') }))
    type('Email', 'bob@example.com')
    press('Find')
    await screen.findByText('Holds no role.')
    press('Manage roles of bob@example.com')
    const window = screen.getByRole('dialog', { name: 'Roles of bob@example.com' })
    press('Give the role')
    expect(await within(window).findByRole('button', { name: 'Take the role super-admin' })).toBeInTheDocument()
    expect(asked.map(({ method }) => method)).toEqual(['POST', 'PUT'])

    fireEvent.click(screen.getByRole('button', { name: 'Take the role super-admin' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take the role super-admin' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take super-admin now' }))
    // The window stays while its user leaves the list
    expect(await within(window).findByText('Holds no role.')).toBeInTheDocument()
    press('Close')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'bob@example.com' })).not.toBeInTheDocument()
  })

  it('lists the admins with several roles, tells an unknown email, and tells why a role stays', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/admin/roles' ? { roles } : { admins: [admin(roles)] },
        response: { status: 200 }
      })
    )
    stubApi({
      'POST /api/admin/admins/search': () => refusal('not_found', 404),
      [`DELETE /api/admin/admins/${user}/roles/${SUPER}`]: () => refusal('last_super_admin', 409)
    })
    renderIn('uk', await AdminsPage({ params: params('uk') }))
    expect(screen.getByText('super-admin, support')).toBeInTheDocument()
    type('Пошта', 'zoe@example.com')
    press('Знайти')
    expect(await screen.findByText('З такою поштою ніхто не реєструвався.')).toBeInTheDocument()
    type('Пошта', 'not an email')
    press('Знайти')
    expect(await screen.findByText('Введіть пошту.')).toBeInTheDocument()

    press('Керувати ролями: bob@example.com')
    expect(screen.getByRole('button', { name: 'Забрати роль support' })).toBeInTheDocument()
    press('Забрати роль super-admin')
    press('Забрати super-admin зараз')
    // The refusal shows in the window
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      'Останній суперадмін зберігає роль'
    )
  })

  it('says in the window that a user who holds every role has none to be given, with the way to the roles', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/admin/roles' ? { roles } : { admins: [admin(roles)] },
        response: { status: 200 }
      })
    )
    renderIn('en', await AdminsPage({ params: params('en') }))
    const opener = screen.getByRole('button', { name: 'Manage roles of bob@example.com' })
    opener.focus()
    fireEvent.click(opener)
    const window = screen.getByRole('dialog')
    expect(within(window).getByText(/holds every role there is/)).toBeInTheDocument()
    expect(within(window).getByRole('link', { name: 'The page of the roles' })).toHaveAttribute(
      'href',
      '/en/admin/roles'
    )
    expect(window).toContainElement(document.activeElement as HTMLElement)

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(opener).toHaveFocus()
    })
  })

  it('marks an admin with no authenticator app, and tells that a given role needs a password and one', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    const bare: Admin = { ...admin([roles[1] as Role]), authenticator: false }
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data:
          path === '/admin/roles'
            ? { roles }
            : {
                admins: [bare, { ...admin(roles), id: '00000000-0000-4000-8000-0000000000bb', email: 'cy@example.com' }]
              },
        response: { status: 200 }
      })
    )
    renderIn('en', await AdminsPage({ params: params('en') }))
    const marks = screen.getAllByRole('note').filter((note) => /No authenticator app/.test(note.textContent))
    expect(marks).toHaveLength(1)
    expect(marks[0]?.closest('tr')).toHaveTextContent('bob@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Manage roles of bob@example.com' }))
    const window = within(screen.getByRole('dialog'))
    expect(window.getByRole('note')).toHaveTextContent('No authenticator app')
    expect(window.getByText(/needs a password and an authenticator app/)).toBeInTheDocument()
  })

  it('keeps the list in step: a user given a second role stays where they are, and a user found with roles joins it', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    const listed: Admin = { ...admin([roles[0] as Role]), email: null, name: 'Ann Nameless' }
    const joined: Admin = {
      ...admin([roles[1] as Role]),
      id: '00000000-0000-4000-8000-0000000000bb',
      email: 'zed@example.com'
    }
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/admin/roles' ? { roles } : { admins: [listed] },
        response: { status: 200 }
      })
    )
    stubApi({
      [`PUT /api/admin/admins/${user}/roles/${SUPPORT}`]: () => json({ ...listed, roles: admin(roles).roles }),
      'POST /api/admin/admins/search': () => json(joined)
    })
    renderIn('en', await AdminsPage({ params: params('en') }))
    expect(screen.getByRole('rowheader', { name: user })).toBeInTheDocument()
    expect(screen.getByText('Ann Nameless')).toBeInTheDocument()

    press(`Manage roles of ${user}`)
    fireEvent.change(screen.getByLabelText('Give a role'), { target: { value: SUPPORT } })
    press('Give the role')
    expect(await screen.findByRole('button', { name: 'Take the role support' })).toBeInTheDocument()
    press('Close')

    type('Email', 'zed@example.com')
    press('Find')
    expect(await screen.findByRole('rowheader', { name: 'zed@example.com' })).toBeInTheDocument()
    expect(screen.getAllByRole('rowheader').map((header) => header.textContent)).toEqual([user, 'zed@example.com'])
    expect(screen.getByRole('table', { name: 'Admins' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Email',
      'Name',
      'Authenticator app',
      'Roles'
    ])
  })

  it('tells a failure of the network and of the API in the general words', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.AdminsManage]))
    stubApi({})
    renderIn('en', await AdminsPage({ params: params('en') }))
    type('Email', 'bob@example.com')
    press('Find')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
