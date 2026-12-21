import type { SetupStep } from '@quaerentor/contracts'
import { createApiClient } from '@/lib/api/client'

/** Keeps a step of the first setup for the admins' figures: nothing waits for it, and its failure is not the user's concern. */
export function markSetup(step: SetupStep): void {
  void createApiClient()
    .POST('/test-mode/setup-marks', { body: { step } })
    .catch(() => undefined)
}
