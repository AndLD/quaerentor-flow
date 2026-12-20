import { queuesOfService } from '../../src/queues.js'

describe('the queues of the service', () => {
  it('holds the queues of each runner group, then those every runner or the API consumes', () => {
    expect(queuesOfService(['default', 'web']).map(({ name }) => name)).toEqual([
      'default.runs',
      'default.search',
      'default.writing',
      'default.publishing',
      'web.runs',
      'web.search',
      'web.writing',
      'web.publishing',
      'maintenance',
      'library',
      'account-erasure',
      'alarms',
      'admin-watch',
      'notify',
      'emails'
    ])
  })
})
