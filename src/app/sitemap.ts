import type { MetadataRoute } from 'next'
import { APP_CONFIG } from '../../app.config'

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: new URL('/', APP_CONFIG.productionUrl).href }]
}
