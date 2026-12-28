'use client'

import { createContext, useContext } from 'react'

/** Whether the reader of the items is the owner of the bot, who alone gives a key; a guest is shown no field for a value (task 22.4). */
export const OwnsKeysContext = createContext(true)

export const useOwnsKeys = (): boolean => useContext(OwnsKeysContext)
