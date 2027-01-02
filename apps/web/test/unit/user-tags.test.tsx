import {
  type AdminUser,
  type AdminUserDetail,
  type AdminUserList,
  type UserTag,
  type UserTagWithUsers
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { UserPanel } from '../../src/components/admin/user-panel'
import { UsersPanel } from '../../src/components/admin/users-panel'
import { UserTagsCard } from '../../src/components/admin/user-tags-card'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const USER = '00000000-0000-4000-8000-0000000000a1'
const VIP: UserTagWithUsers = {
  id: '00000000-0000-4000-8000-0000000000b1',
  title: 'VIP',
  colour: 'amber',
  users: 2,
  reviewRules: 0
}
const PRESS: UserTagWithUsers = {
  id: '00000000-0000-4000-8000-0000000000b2',
  title: 'Press',
  colour: 'blue',
  users: 0,
  reviewRules: 0
}
const tag = ({ id, title, colour }: UserTagWithUsers): UserTag => ({ id, title, colour })
const user = (rest: Partial<AdminUser> = {}): AdminUser => ({
  id: USER,
  email: 'ann@example.com',
  name: null,
  access: 'active',
  plan: 'free',
  admin: false,
  tags: [],
  createdAt: '2026-12-17T10:00:00.000Z',
  ...rest
})
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('the tags on the list of the users', () => {
  const list = (users: AdminUser[], next: { createdAt: string; id: string } | null = null): AdminUserList => ({
    users,
    next
  })

  it('shows each user’s tags by their titles and a viewer reads the list of tags with their holders, with nothing to change', () => {
    renderIn(
      'en',
      <UsersPanel
        first={list([user({ tags: [tag(VIP), tag(PRESS)] }), user({ id: PRESS.id, email: 'bob@example.com' })])}
        timeZone="Europe/Kyiv"
        tags={[PRESS, VIP]}
        canManageTags={false}
      />
    )

    const row = screen.getByRole('rowheader', { name: 'ann@example.com' }).closest('tr') as HTMLElement
    expect(within(row).getByText('VIP').closest('[data-tag-colour]')).toHaveAttribute('data-tag-colour', 'amber')
    expect(within(row).getByText('Press').closest('[data-tag-colour]')).toHaveAttribute('data-tag-colour', 'blue')
    const bob = screen.getByRole('rowheader', { name: 'bob@example.com' }).closest('tr') as HTMLElement
    expect(within(bob).queryByRole('list')).not.toBeInTheDocument()
    const tags = within(screen.getByRole('list', { name: 'The tags of users' }))
    expect(tags.getByText('2 users hold it')).toBeInTheDocument()
    expect(tags.getByText('No user holds it')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New tag' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit VIP' })).not.toBeInTheDocument()
  })

  it('filters by one or several tags, asks for the next page of the same filter, and says it needs every tag', async () => {
    const cursor = { createdAt: '2026-12-17T10:00:00.000Z', id: USER }
    const answers = [
      list([user({ tags: [tag(VIP)] })], cursor),
      list([user({ id: PRESS.id, email: 'carl@example.com', tags: [tag(VIP)] })]),
      list([user({ tags: [tag(VIP), tag(PRESS)] })]),
      list([user({ tags: [tag(VIP)] })])
    ]
    const asked = stubApi({ 'POST /api/admin/users/search': () => json(answers.shift()) })
    renderIn('en', <UsersPanel first={list([])} timeZone="Europe/Kyiv" tags={[PRESS, VIP]} canManageTags={false} />)
    expect(screen.getByText('Shows the users who hold every tag chosen.')).toBeInTheDocument()

    const filter = within(screen.getByRole('group', { name: 'Tags' }))
    fireEvent.click(filter.getByRole('button', { name: 'VIP' }))
    await screen.findByRole('rowheader', { name: 'ann@example.com' })
    expect(asked[0]).toMatchObject({ body: { search: '', tags: [VIP.id] } })
    expect(filter.getByRole('button', { name: 'VIP' })).toHaveAttribute('aria-pressed', 'true')
    expect(filter.getByRole('button', { name: 'Press' })).toHaveAttribute('aria-pressed', 'false')

    // The next page is of the filter that was asked, and both tags narrow it
    press('Show more')
    await screen.findByRole('rowheader', { name: 'carl@example.com' })
    expect(asked[1]).toMatchObject({ body: { search: '', tags: [VIP.id], after: cursor } })
    fireEvent.click(filter.getByRole('button', { name: 'Press' }))
    await waitFor(() => {
      expect(asked[2]).toMatchObject({ body: { tags: [VIP.id, PRESS.id] } })
    })
    fireEvent.click(filter.getByRole('button', { name: 'Press' }))
    await waitFor(() => {
      expect(asked).toHaveLength(4)
    })
    expect(asked[3]).toMatchObject({ body: { tags: [VIP.id] } })
  })

  it('says in how many rules of the bots library review a tag stands, and offers no delete for it until the rule lets it go', () => {
    const NAMED = { ...VIP, reviewRules: 2 }
    renderIn('en', <UsersPanel first={list([user()])} timeZone="Europe/Kyiv" tags={[NAMED, PRESS]} canManageTags />)

    const note = screen.getByTestId('tag-in-rules')
    expect(note).toHaveTextContent('Named in 2 rules of the bots library review')
    expect(within(note).getByRole('link', { name: 'Take it out of the rule to delete it' })).toHaveAttribute(
      'href',
      '/en/admin/bots-library'
    )
    expect(screen.getByRole('button', { name: 'Delete VIP' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete Press' })).toBeEnabled()
  })

  it('tells a tag named in a rule at the moment of the delete, when another admin saved the rule meanwhile', async () => {
    stubApi({ [`DELETE /api/admin/user-tags/${PRESS.id}`]: () => refusal('user_tag_in_use', 409) })
    renderIn('en', <UsersPanel first={list([user()])} timeZone="Europe/Kyiv" tags={[PRESS]} canManageTags />)

    press('Delete Press')
    press('Confirm deleting Press')

    expect(await screen.findByText(/A rule of the review before the bots library names this tag/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm deleting Press' })).toBeInTheDocument()
  })

  it('has no filter while there is no tag, and tells so in the list of tags', () => {
    renderIn('en', <UsersPanel first={list([user()])} timeZone="Europe/Kyiv" tags={[]} canManageTags />)

    expect(screen.queryByRole('group', { name: 'Tags' })).not.toBeInTheDocument()
    expect(screen.getByText('No tag yet.')).toBeInTheDocument()
  })

  it('makes a tag of a title and a colour chosen by its name, refuses a title taken and an empty form, and lists it by title', async () => {
    let taken = true
    const made = { id: PRESS.id, title: 'press', colour: 'teal' }
    const asked = stubApi({
      'POST /api/admin/user-tags': () => (taken ? refusal('user_tag_title_taken', 409) : json(made)),
      'POST /api/admin/users/search': () => json(list([]))
    })
    renderIn('en', <UsersPanel first={list([])} timeZone="Europe/Kyiv" tags={[VIP]} canManageTags />)

    press('New tag')
    press('Make the tag')
    expect(await screen.findByText('Enter a title of up to 40 characters.')).toBeInTheDocument()
    expect(screen.getByText('Choose a colour.')).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.change(screen.getByLabelText('Title of the tag'), { target: { value: ' press ' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Teal' }))
    expect(screen.getByText('It will look like')).toBeInTheDocument()
    press('Make the tag')
    expect(await screen.findByText('Another tag has this title, in any case. Choose another one.')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ body: { title: 'press', colour: 'teal' } })

    taken = false
    press('Make the tag')
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: 'New tag of users' })).not.toBeInTheDocument()
    })
    const items = within(screen.getByRole('list', { name: 'The tags of users' })).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('press'),
      expect.stringContaining('VIP')
    ])
  })

  it('offers each colour of the list by its name, about twenty of them, one checked', () => {
    renderIn('en', <UsersPanel first={list([])} timeZone="Europe/Kyiv" tags={[]} canManageTags />)

    press('New tag')
    const colours = screen.getAllByRole('radio')
    expect(colours.length).toBeGreaterThanOrEqual(15)
    expect(colours.length).toBeLessThanOrEqual(20)
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }))
    expect(colours.filter((colour) => (colour as HTMLInputElement).checked)).toHaveLength(1)
  })

  it('recolours and renames a tag that stays on its users, and takes the filter off a tag that is deleted after it says how many users lose it', async () => {
    const asked = stubApi({
      'PUT /api/admin/user-tags/00000000-0000-4000-8000-0000000000b1': () =>
        json({ id: VIP.id, title: 'Friends', colour: 'pink' }),
      'DELETE /api/admin/user-tags/00000000-0000-4000-8000-0000000000b2': () => json({ deleted: true, users: 0 }),
      'DELETE /api/admin/user-tags/00000000-0000-4000-8000-0000000000b1': () => json({ deleted: true, users: 2 }),
      'POST /api/admin/users/search': () => json(list([user()]))
    })
    renderIn('en', <UsersPanel first={list([])} timeZone="Europe/Kyiv" tags={[PRESS, VIP]} canManageTags />)

    press('Edit VIP')
    expect(screen.getByLabelText('Title of the tag')).toHaveValue('VIP')
    fireEvent.change(screen.getByLabelText('Title of the tag'), { target: { value: 'Friends' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Pink' }))
    press('Save the tag')
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: 'Edit the tag' })).not.toBeInTheDocument()
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { title: 'Friends', colour: 'pink' } })
    // The users who hold it are counted still
    expect(screen.getByText('2 users hold it')).toBeInTheDocument()

    // Choose it in the filter, then delete it: the filter lets it go
    fireEvent.click(within(screen.getByRole('group', { name: 'Tags' })).getByRole('button', { name: 'Friends' }))
    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'POST')).toHaveLength(1)
    })
    press('Delete Friends')
    expect(screen.getByRole('alert')).toHaveTextContent(
      '2 users hold Friends. Deleting it takes the tag from them; they stay.'
    )
    press('Cancel')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    press('Delete Friends')
    press('Confirm deleting Friends')
    await waitFor(() => {
      expect(screen.queryByText('Friends')).not.toBeInTheDocument()
    })
    const searches = asked.filter(({ method }) => method === 'POST')
    expect(searches.at(-1)?.body).toMatchObject({ tags: [] })

    press('Delete Press')
    expect(screen.getByRole('alert')).toHaveTextContent('No user holds Press. Deleting it removes the tag.')
  })

  it.each([
    ['uk', 'Теги користувачів', 'Новий тег', 'Червоний'],
    ['ru', 'Теги пользователей', 'Новый тег', 'Красный']
  ] as const)('is in %s, the names of the colours too', (locale, heading, make, red) => {
    renderIn(locale, <UsersPanel first={list([])} timeZone="Europe/Kyiv" tags={[VIP]} canManageTags />)

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    press(make)
    expect(screen.getByRole('radio', { name: red })).toBeInTheDocument()
  })
})

describe('the tags on a user’s page', () => {
  const detail = (tags: UserTag[]): AdminUserDetail =>
    ({
      user: user({ tags }),
      bots: [],
      testMode: { closed: false },
      serviceKeys: { on: false, regionHint: false },
      legalAcceptances: [],
      publishRight: { mayPublish: true, reason: null, publishedBots: 0 },
      limits: { override: {}, usage: { botsUsed: 1, runsUsed: 1, limits: { bots: 1, runsPer24Hours: 2 } } }
    }) as unknown as AdminUserDetail
  const ALL = { tags: [VIP, PRESS] }

  it('shows a viewer the tags the user holds and nothing to change, and nothing at all when there is none', () => {
    const { unmount } = renderIn(
      'en',
      <UserTagsCard detail={detail([tag(VIP)])} canManage={false} onChanged={jest.fn()} />
    )
    expect(screen.getByText('VIP')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount()

    const { container } = renderIn('en', <UserTagsCard detail={detail([])} canManage={false} onChanged={jest.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('puts a tag on the user and takes it off at once, each as it is pressed, and tells the page the tags that are held', async () => {
    const onChanged = jest.fn()
    const asked = stubApi({
      'GET /api/admin/user-tags': () => json(ALL),
      [`PUT /api/admin/users/${USER}/tags/${PRESS.id}`]: () => json({ tags: [tag(PRESS), tag(VIP)] }),
      [`DELETE /api/admin/users/${USER}/tags/${VIP.id}`]: () => json({ tags: [tag(PRESS)] })
    })
    renderIn('en', <UserTagsCard detail={detail([tag(VIP)])} canManage onChanged={onChanged} />)

    const group = within(await screen.findByRole('group', { name: 'Tags of this user' }))
    expect(group.getByRole('button', { name: 'Take VIP from this user' })).toHaveAttribute('aria-pressed', 'true')
    expect(group.getByRole('button', { name: 'Put Press on this user' })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(group.getByRole('button', { name: 'Put Press on this user' }))
    await waitFor(() => {
      expect(onChanged).toHaveBeenCalledWith([tag(PRESS), tag(VIP)])
    })
    fireEvent.click(group.getByRole('button', { name: 'Take VIP from this user' }))
    await waitFor(() => {
      expect(onChanged).toHaveBeenLastCalledWith([tag(PRESS)])
    })
    expect(asked.map(({ method }) => method)).toEqual(['GET', 'PUT', 'DELETE'])
  })

  it('tells a refusal at the tag it was for, that there is no tag to put yet, and that the list could not be read', async () => {
    stubApi({
      'GET /api/admin/user-tags': () => json(ALL),
      [`PUT /api/admin/users/${USER}/tags/${PRESS.id}`]: () => refusal('not_found', 404)
    })
    const { unmount } = renderIn('en', <UserTagsCard detail={detail([])} canManage onChanged={jest.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Put Press on this user' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    unmount()

    stubApi({ 'GET /api/admin/user-tags': () => json({ tags: [] }) })
    const empty = renderIn('en', <UserTagsCard detail={detail([])} canManage onChanged={jest.fn()} />)
    expect(
      await screen.findByText('There is no tag to put yet. Make one on the page of the users.')
    ).toBeInTheDocument()
    empty.unmount()

    stubApi({})
    renderIn('en', <UserTagsCard detail={detail([])} canManage onChanged={jest.fn()} />)
    expect(await screen.findByText('The tags could not be read now. Reload the page to try again.')).toBeInTheDocument()
  })

  it('is part of the user’s page, and the page takes the tags the card says were put', async () => {
    stubApi({
      'GET /api/admin/user-tags': () => json(ALL),
      [`PUT /api/admin/users/${USER}/tags/${PRESS.id}`]: () => json({ tags: [tag(PRESS)] })
    })
    renderIn(
      'uk',
      <UserPanel
        detail={detail([])}
        sharedBots={[]}
        timeZone="Europe/Kyiv"
        rights={{
          manage: true,
          limits: false,
          security: false,
          library: false,
          botsManage: false,
          libraryView: false,
          plans: false
        }}
      />
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Поставити Press цьому користувачу' }))
    await screen.findByRole('button', { name: 'Зняти Press з цього користувача' })
  })
})
