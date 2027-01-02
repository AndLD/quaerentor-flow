import 'reflect-metadata'
import { IncidentsModule, SupportModule, SupportReportsModule } from '../../src/support/index.js'

describe('the module support (task 18.1)', () => {
  it('serves its two halves, the reports and the incidents, each a module of its own', () => {
    expect(Reflect.getMetadata('imports', SupportModule)).toEqual([SupportReportsModule, IncidentsModule])
  })
})
