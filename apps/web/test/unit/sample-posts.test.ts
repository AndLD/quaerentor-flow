import { EXAMPLE_SUBJECTS } from '../../src/lib/site/pages'
import { SAMPLE_POSTS } from '../../src/lib/site/sample-posts'

describe('the sample posts of the landing page', () => {
  const samples = EXAMPLE_SUBJECTS.flatMap((subject) =>
    (['uk', 'en', 'ru'] as const).map((language) => [subject, language, SAMPLE_POSTS[subject][language]] as const)
  )

  it.each(samples)('%s in %s has the day of its run and sources with their links', (_subject, _language, sample) => {
    expect(sample.madeAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(new Date(sample.madeAt).getTime())).toBe(false)
    const links = [...sample.body.matchAll(/<a href="(https:\/\/[^"]+)">/g)]
    expect(links.length).toBeGreaterThanOrEqual(2)
    expect(sample.body).not.toMatch(/<(?!\/?(b|i|u|a|code|blockquote)\b)/)
  })

  it.each(EXAMPLE_SUBJECTS)('%s names the same sources in every language', (subject) => {
    const linksOf = (body: string): string[] => [...body.matchAll(/href="([^"]+)"/g)].map(([, link]) => link ?? '')
    expect(linksOf(SAMPLE_POSTS[subject].uk.body)).toEqual(linksOf(SAMPLE_POSTS[subject].en.body))
    expect(linksOf(SAMPLE_POSTS[subject].ru.body)).toEqual(linksOf(SAMPLE_POSTS[subject].uk.body))
  })
})
