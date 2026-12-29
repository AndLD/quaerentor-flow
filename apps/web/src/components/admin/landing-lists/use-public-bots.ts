'use client'

import {
  ADMIN_BOTS_LIBRARY_SHOW,
  ADMIN_BOTS_LIBRARY_SORT,
  type AdminBotsLibraryList,
  type AdminBotsLibrarySearch,
  adminBotsLibrarySearchSchema
} from '@quaerentor/contracts'
import { useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { type ApiForm, useApiForm } from '@/lib/forms/use-api-form'

/** The public bots, searched and sorted as the library's list of the admin area is, and read a page at a time. A search changes no order of any list. */
export interface PublicBots {
  readonly list: AdminBotsLibraryList | null
  readonly form: ApiForm
  /** Reads the first page, or another page of the same search, in an order. */
  readonly search: (text: string, sort: AdminBotsLibrarySearch['sort'], page?: number) => Promise<void>
  readonly turn: (page: number) => Promise<void>
}

/** The bots that everyone sees now, from the admin's search of the library (`show` public): what a list may add. */
export function usePublicBots(): PublicBots {
  const [api] = useState(() => createApiClient())
  const [list, setList] = useState<AdminBotsLibraryList | null>(null)
  const [asked, setAsked] = useState<AdminBotsLibrarySearch>({})
  const form = useApiForm({
    schema: adminBotsLibrarySearchSchema,
    send: (body) => api.POST('/admin/bots-library/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setList(answer)
    }
  })
  return {
    list,
    form,
    search: (text, sort = ADMIN_BOTS_LIBRARY_SORT.Published, page = 1) =>
      form.run({
        ...(text.trim() !== '' && { search: text.trim() }),
        show: ADMIN_BOTS_LIBRARY_SHOW.Public,
        sort,
        page
      }),
    turn: (page) => form.run({ ...asked, page })
  }
}
