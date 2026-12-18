import type { MetadataRoute } from 'next'
import { appOrigin } from '@/lib/app-origin'

// Only the landing page, the privacy policy, the terms, pricing and /legal are for search engines; every
// page behind the login is also noindex (app/layout.tsx). The preview image
// and page assets stay fetchable so link previews and those pages render.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await appOrigin()
  return {
    rules: {
      userAgent: '*',
      allow: ['/$', '/privacy$', '/terms$', '/pricing$', '/legal$', '/opengraph-image', '/_next/'],
      disallow: '/',
    },
    sitemap: `${origin}/sitemap.xml`,
  }
}
