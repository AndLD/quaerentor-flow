import { serveContentMedia } from '@/lib/site/content-media'

/** A picture or a video of the public content (task 14.14), served only to those who may see the content it belongs to. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string; file: string }> }
): Promise<Response> {
  const { key, file } = await params
  return serveContentMedia(request, key, file)
}
