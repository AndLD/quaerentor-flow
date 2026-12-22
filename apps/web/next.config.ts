import createNextIntlPlugin from 'next-intl/plugin'
import type { NextConfig } from 'next'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  // The image of the web app ships Next's standalone server (deploy/service/Dockerfile); elsewhere `next start` serves the build
  ...(process.env['NEXT_STANDALONE'] && {
    output: 'standalone',
    outputFileTracingRoot: `${import.meta.dirname}/../..`
  }),
  turbopack: {
    root: `${import.meta.dirname}/../..`,
    // The end-to-end specs build the site with a file of testimonials of their own: the real one is empty until a pull request fills it
    ...(process.env['TESTIMONIALS_FILE'] && {
      resolveAlias: { '@/content/testimonials.json': process.env['TESTIMONIALS_FILE'] }
    })
  }
}

export default withNextIntl(config)
