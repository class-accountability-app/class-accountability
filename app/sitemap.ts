import type { MetadataRoute } from 'next'
import { appOrigin } from '@/lib/app-origin'

// The public pages.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await appOrigin()
  return [
    { url: `${origin}/`, changeFrequency: 'monthly', priority: 1 },
    { url: `${origin}/teachers`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${origin}/teachers/demo`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${origin}/teachers/demo/board`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${origin}/teachers/demo/report`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${origin}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${origin}/pricing`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${origin}/legal`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${origin}/terms`, changeFrequency: 'yearly', priority: 0.3 },
  ]
}
