import { inRefusedRegion } from '../../src/test-mode/index.js'

describe('the countries where no test run is made', () => {
  it('are told by the time zones of the European Economic Area, Switzerland and the United Kingdom', () => {
    for (const zone of ['Europe/Berlin', 'Europe/London', 'Europe/Zurich', 'Atlantic/Reykjavik', 'Asia/Nicosia']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, true])
    }
    for (const zone of ['Europe/Kyiv', 'Europe/Istanbul', 'America/New_York', 'Asia/Tokyo', '']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, false])
    }
  })
})
