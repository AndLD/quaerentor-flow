import {
  OutletSettingsController,
  takeAudited,
  OutletSettingsReadController
} from '../../../src/library/interfaces/outlet-settings.controller.js'
import type { OutletSettingsStore } from '../../../src/library/application/outlet-settings.js'

const at = new Date('2026-12-31T10:00:00Z')

function storeOf(): OutletSettingsStore & { saved: [boolean, Date][] } {
  let takes = true
  const saved: [boolean, Date][] = []
  return {
    saved,
    botsTakeSources: () => Promise.resolve(takes),
    save: (value, when) => {
      takes = value
      saved.push([value, when])
      return Promise.resolve()
    }
  }
}

describe("the service's switch of the bots' taking of new sources (28.8)", () => {
  it('is on until it is saved off, is saved at the clock, and is read the same by the admin and by a user', async () => {
    const store = storeOf()
    const admin = new OutletSettingsController(store, { now: () => at })
    const user = new OutletSettingsReadController(store)

    expect(await admin.read()).toEqual({ botsTakeSources: true })
    expect(await user.read()).toEqual({ botsTakeSources: true })

    expect(await admin.save({ botsTakeSources: false })).toEqual({ botsTakeSources: false })
    expect(store.saved).toEqual([[false, at]])
    expect(await user.read()).toEqual({ botsTakeSources: false })
    expect(await admin.read()).toEqual({ botsTakeSources: false })
  })

  it('keeps the value that the switch has now in the audit log, on the service and no one outlet', () => {
    expect(takeAudited({ answer: { botsTakeSources: false } } as never)).toEqual({
      type: 'outlet',
      id: null,
      change: { botsTakeSources: false }
    })
  })
})
