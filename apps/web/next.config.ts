import createNextIntlPlugin from 'next-intl/plugin'
import type { NextConfig } from 'next'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  // The image of the web app ships Next's standalone server (deploy/service/Dockerfile); elsewhere `next start` serves the build
  ...(process.env['NEXT_STANDALONE'] && {
    output: 'standalone',
    outputFileTracingRoot: `${import.meta.dirname}/../..`
  }),
  // The optimizer keeps its own copy of what it fetches, which would outlive the hiding of content: only the files named here may go through it
  // (the folder of the content's pictures and videos is not one, task 14.14)
  images: { localPatterns: [{ pathname: '/logo.png' }, { pathname: '/testimonials/**' }] },
  turbopack: {
    root: `${import.meta.dirname}/../..`,
    // The end-to-end specs build the site with a file of testimonials of their own: the real one is empty until a pull request fills it
    ...(process.env['TESTIMONIALS_FILE'] && {
      resolveAlias: { '@/content/testimonials.json': process.env['TESTIMONIALS_FILE'] }
    })
  }
}

export default withNextIntl(config)
