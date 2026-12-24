import { expect, test } from '@playwright/test'

// A spec made to fail, to show that a failing part turns the check `verify` red (I-192). Taken back by the next commit.
test('fails on purpose', () => {
  expect(1).toBe(2)
})
