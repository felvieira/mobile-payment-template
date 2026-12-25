export const APP_CONFIG = {
  /** Display name shown in UI and Android launcher. */
  name: 'Payment Hub Demo',
  shortName: 'Payment Hub',
  description: 'Demonstração de pagamentos, assinaturas e compras no app.',
  locale: 'pt-BR',
  themeColor: '#171717',
  backgroundColor: '#ffffff',
  /** Reverse-DNS Android package + Tauri identifier. Must be globally unique. */
  packageName: 'com.paymenthub.demo',
  /** Deep link scheme. Used for Stripe success_url and OAuth redirect. */
  deepLinkScheme: 'payment-hub',
  /** Public production URL — must match Stripe webhook target and Google OAuth allowed origin. */
  productionUrl: 'https://payment-hub.example.com',
  iap: {
    /** Google Play product IDs. Must match exactly what is configured in Play Console. */
    monthlyProductId: 'premium_monthly',
    annualProductId: 'premium_annual',
  },
  pricing: {
    /** Display-only prices (in BRL). Real prices come from Stripe/Play, this is just for the paywall UI. */
    monthly: 9.90,
    annual: 79.90,
  },
  /** IA. Formato "provedor:modelo". Uma lista define a ordem de reserva. Guia: docs/ai/10-ia.md */
  ai: {
    models: {
      fast: ['openrouter:openai/gpt-6-luna', 'openrouter:google/gemini-3.8-flash'],
      smart: ['openrouter:anthropic/claude-sonnet-5.6'],
      transcription: ['openrouter:openai/whisper-large-v3-turbo'],
      embedding: 'openrouter:openai/text-embedding-3-small',
      image: 'openrouter:bytedance-seed/seedream-5-0-flash',
      video: 'openrouter:alibaba/wan-3.0',
      speech: 'openrouter:elevenlabs/eleven-flash-v2.5',
    },
    voice: 'sarah',
    /** Operações por mês. 0 bloqueia e null libera. */
    plans: {
      free: { ai_text: 20, ai_transcription: 5, ai_speech: 5, ai_image: 3, ai_video: 0 },
      monthly: { ai_text: 1000, ai_transcription: 100, ai_speech: 100, ai_image: 50, ai_video: 5 },
      annual: { ai_text: 1000, ai_transcription: 100, ai_speech: 100, ai_image: 50, ai_video: 5 },
    },
  },
  /** Emails with admin panel access. */
  adminEmails: ['admin@example.com'],
} as const

export type AppConfig = typeof APP_CONFIG
