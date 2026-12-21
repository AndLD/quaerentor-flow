'use client'

import type { SetupStep } from '@quaerentor/contracts'
import { useEffect } from 'react'
import { markSetup } from '@/lib/setup/mark'

/** Marks a step of the setup that a page shows the user has reached. */
export function SetupMarks({ steps }: { steps: readonly SetupStep[] }): null {
  const reached = steps.join(' ')
  useEffect(() => {
    for (const step of reached.split(' ').filter((each) => each !== '')) markSetup(step as SetupStep)
  }, [reached])
  return null
}
