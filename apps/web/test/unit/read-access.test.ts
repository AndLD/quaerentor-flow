import { readOwnAccess } from '../../src/lib/admin/read-access'

const mockGet = jest.fn()

jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) as unknown })
}))

describe("the read of the visitor's access to the admin area", () => {
  it('asks the API for it, and fails with the status when the API gives none', async () => {
    const access = { roles: [], permissions: [], secondFactor: false }
    mockGet.mockResolvedValueOnce({ data: access, response: { status: 200 } })
    expect(await readOwnAccess()).toEqual(access)
    expect(mockGet).toHaveBeenCalledWith('/account/access')
  })

  it('fails with the status when the API gives no answer', async () => {
    mockGet.mockResolvedValueOnce({ data: undefined, response: { status: 503 } })

    await expect(readOwnAccess()).rejects.toThrow('503')
  })
})
