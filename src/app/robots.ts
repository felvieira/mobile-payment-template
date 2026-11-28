import type { MetadataRoute } from 'next'
import { APP_CONFIG } from '../../app.config'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/api/', '/admin', '/sandbox', '/history', '/checkout/', '/success'] },
    sitemap: new URL('/sitemap.xml', APP_CONFIG.productionUrl).href,
  }
}
