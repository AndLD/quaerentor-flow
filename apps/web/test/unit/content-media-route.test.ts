/**
 * @jest-environment node
 */
import { GET } from '../../src/app/content-media/[key]/[file]/route'

const mockServe = jest.fn<Promise<Response>, [Request, string, string]>()

jest.mock('../../src/lib/site/content-media', () => ({
  serveContentMedia: (request: Request, key: string, file: string) => mockServe(request, key, file)
}))

describe('the route of the pictures and videos of the public content (task 14.14)', () => {
  it('gives the request, the entry and the file to the one that decides who may see it, and answers what it answers', async () => {
    const answer = new Response('bytes', { status: 206 })
    mockServe.mockResolvedValue(answer)
    const request = new Request('http://web.test/content-media/social-project/cover.jpg')

    const served = await GET(request, { params: Promise.resolve({ key: 'social-project', file: 'cover.jpg' }) })

    expect(served).toBe(answer)
    expect(mockServe).toHaveBeenCalledWith(request, 'social-project', 'cover.jpg')
  })
})
