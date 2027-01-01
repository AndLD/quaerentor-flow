import { answerCabinet } from '@/lib/finder/read-finder'

/** The list that the cabinet's search is made from (I-246): the pages and settings that the visitor may open, cut here and sent once. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }): Promise<Response> {
  return answerCabinet((await params).locale)
}
