import type { MetadataRoute } from 'next'
import { APP_CONFIG } from '../../app.config'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: APP_CONFIG.name,
    short_name: APP_CONFIG.shortName,
    description: APP_CONFIG.description,
    lang: APP_CONFIG.locale,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: APP_CONFIG.themeColor,
    background_color: APP_CONFIG.backgroundColor,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
