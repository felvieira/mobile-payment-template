// src/lib/mercadopago/config.ts
// Single source of truth for MP credentials.
// MERCADOPAGO_ENV=qa|prod controls which pair is active.

export type MPEnv = 'qa' | 'prod'

export interface MPConfig {
  accessToken: string
  publicKey: string
  env: MPEnv
  isQA: boolean
}

export function getMPConfig(): MPConfig {
  const env = (process.env.MERCADOPAGO_ENV || 'qa') as MPEnv

  if (env === 'prod') {
    const accessToken = process.env.MERCADOPAGO_PROD_ACCESS_TOKEN
    const publicKey = process.env.NEXT_PUBLIC_MERCADOPAGO_PROD_PUBLIC_KEY
    if (!accessToken || !publicKey) {
      throw new Error(
        'MERCADOPAGO_PROD_ACCESS_TOKEN and NEXT_PUBLIC_MERCADOPAGO_PROD_PUBLIC_KEY are required when MERCADOPAGO_ENV=prod'
      )
    }
    return { accessToken, publicKey, env: 'prod', isQA: false }
  }

  // Default: QA
  const accessToken =
    process.env.MERCADOPAGO_QA_ACCESS_TOKEN ||
    process.env.MERCADOPAGO_ACCESS_TOKEN // backward compat
  const publicKey =
    process.env.NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY // backward compat

  if (!accessToken || !publicKey) {
    throw new Error(
      'MERCADOPAGO_QA_ACCESS_TOKEN and NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY are required'
    )
  }
  return { accessToken, publicKey, env: 'qa', isQA: true }
}

/** Server-side only: just the access token */
export function getMPAccessToken(): string {
  return getMPConfig().accessToken
}

/** Client-safe: just the public key (reads NEXT_PUBLIC_* directly) */
export function getMPPublicKey(): string {
  const env = (process.env.MERCADOPAGO_ENV || 'qa') as MPEnv
  if (env === 'prod') {
    return process.env.NEXT_PUBLIC_MERCADOPAGO_PROD_PUBLIC_KEY || ''
  }
  return (
    process.env.NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY ||
    ''
  )
}
