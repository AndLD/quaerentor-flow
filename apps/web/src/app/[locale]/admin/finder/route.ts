import { answerAdmin } from '@/lib/finder/read-finder'

/** The list that the admin area's search is made from (I-246): the pages and settings that the admin's permissions open, cut here and sent once. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }): Promise<Response> {
  return answerAdmin((await params).locale)
}
