import { GoogleAuth } from 'google-auth-library';
import { GooglePlayValidationResult } from '@/types';

const GOOGLE_PLAY_API_BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3';

/**
 * Parse the GOOGLE_PLAY_SERVICE_ACCOUNT_JSON env var with robust handling for
 * Docker/VPS env vars (BOM, wrapping quotes, escaped quotes/newlines) and
 * return an authenticated Google access token.
 *
 * Throws when credentials are missing/invalid or the token cannot be obtained.
 */
async function getGoogleAccessToken(): Promise<string> {
    const credentials = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
    if (!credentials) {
        throw new Error('Service account not configured');
    }

    // Parse service account JSON with robust handling for Docker/VPS env vars
    let parsedCredentials: { client_email?: string; private_key?: string };
    try {
        let cleanCredentials: unknown = credentials.trim();

        // Remove BOM and invisible characters
        cleanCredentials = (cleanCredentials as string).replace(/^﻿/, '');

        // Remove wrapping single quotes (e.g. GOOGLE_PLAY_SERVICE_ACCOUNT_JSON='{"type":...}')
        if ((cleanCredentials as string).startsWith("'") && (cleanCredentials as string).endsWith("'")) {
            cleanCredentials = (cleanCredentials as string).slice(1, -1);
        }

        // Remove wrapping double quotes with escaped internals
        if ((cleanCredentials as string).startsWith('"') && (cleanCredentials as string).endsWith('"')) {
            try {
                cleanCredentials = JSON.parse(cleanCredentials as string);
            } catch {
                cleanCredentials = (cleanCredentials as string).slice(1, -1);
            }
        }

        if (typeof cleanCredentials === 'string') {
            // Replace literal \\n with actual \n (some env parsers double-escape)
            let str = cleanCredentials.replace(/\\\\n/g, '\\n');

            // Extract JSON object between first { and last }
            const jsonStart = str.indexOf('{');
            const jsonEnd = str.lastIndexOf('}');
            if (jsonStart >= 0 && jsonEnd > jsonStart) {
                if (jsonStart > 0) {
                    console.warn('[Google Play] Trimming prefix of', jsonStart, 'chars');
                }
                str = str.substring(jsonStart, jsonEnd + 1);
            }

            // Unescape Docker/shell escaped quotes: \" → "
            str = str.replace(/\\"/g, '"');
            // Unescape escaped single quotes: \' → '
            str = str.replace(/\\'/g, "'");
            // Fix double-escaped newlines: \\n → \n
            str = str.replace(/\\\\n/g, '\\n');

            parsedCredentials = JSON.parse(str);
        } else {
            parsedCredentials = cleanCredentials as { client_email?: string; private_key?: string };
        }

        // Validate minimum required fields
        if (!parsedCredentials?.client_email || !parsedCredentials?.private_key) {
            throw new Error('Missing required fields: client_email or private_key');
        }
    } catch (parseError) {
        console.error('[Google Play] Failed to parse service account JSON:', parseError instanceof Error ? parseError.message : parseError);
        console.error('[Google Play] Credential diagnostics:', {
            length: credentials.length,
            hasBraces: credentials.includes('{') && credentials.includes('}'),
            hasClientEmail: credentials.includes('client_email'),
            hasPrivateKey: credentials.includes('private_key'),
        });
        throw new Error('Service account credentials not configured');
    }

    // Initialize Google Auth
    const auth = new GoogleAuth({
        credentials: parsedCredentials,
        scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });

    const client = await auth.getClient();
    const accessToken = await client.getAccessToken();

    if (!accessToken.token) {
        throw new Error('Failed to get access token');
    }

    return accessToken.token;
}

/**
 * Check if Google Play integration is configured
 */
export function isGooglePlayConfigured(): boolean {
    return !!(
        process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON &&
        process.env.GOOGLE_PLAY_PACKAGE_NAME
    );
}

interface GooglePlaySubscription {
    kind: string;
    startTimeMillis: string;
    expiryTimeMillis: string;
    autoRenewing: boolean;
    priceCurrencyCode: string;
    priceAmountMicros: string;
    countryCode: string;
    paymentState: number; // 0 = pending, 1 = received, 2 = free trial
    cancelReason?: number; // 0 = user, 1 = system, 2 = replaced, 3 = developer
    userCancellationTimeMillis?: string;
    orderId: string;
    linkedPurchaseToken?: string;
    purchaseType?: number;
    acknowledgementState?: number;
}

export interface ValidatedSubscription {
    isValid: boolean;
    expiryDate: Date;
    autoRenewing: boolean;
    cancelReason?: string;
    paymentState: 'pending' | 'received' | 'free_trial' | 'unknown';
    orderId: string;
    error?: string;
}

export async function validateGooglePlaySubscription(
    packageName: string,
    subscriptionId: string,
    purchaseToken: string
): Promise<ValidatedSubscription> {
    try {
        const accessToken = await getGoogleAccessToken();

        // Call Google Play Developer API
        const url = `${GOOGLE_PLAY_API_BASE}/applications/${packageName}/purchases/subscriptions/${subscriptionId}/tokens/${purchaseToken}`;

        const response = await fetch(url, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
            },
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('[Google Play] API error:', response.status, errorText);

            if (response.status === 410) {
                // Subscription not found or expired
                return {
                    isValid: false,
                    expiryDate: new Date(),
                    autoRenewing: false,
                    paymentState: 'unknown',
                    orderId: '',
                    error: 'Subscription not found or expired'
                };
            }

            throw new Error(`Google Play API error: ${response.status}`);
        }

        const data: GooglePlaySubscription = await response.json();

        const expiryDate = new Date(parseInt(data.expiryTimeMillis));
        const now = new Date();
        const isValid = expiryDate > now && data.paymentState === 1;

        let cancelReason: string | undefined;
        if (data.cancelReason !== undefined) {
            const reasons = ['user', 'system', 'replaced', 'developer'];
            cancelReason = reasons[data.cancelReason] || 'unknown';
        }

        const paymentStates = ['pending', 'received', 'free_trial'];
        const paymentState = paymentStates[data.paymentState] || 'unknown';

        return {
            isValid,
            expiryDate,
            autoRenewing: data.autoRenewing,
            cancelReason,
            paymentState: paymentState as ValidatedSubscription['paymentState'],
            orderId: data.orderId,
        };

    } catch (error) {
        console.error('[Google Play] Validation error:', error);
        return {
            isValid: false,
            expiryDate: new Date(),
            autoRenewing: false,
            paymentState: 'unknown',
            orderId: '',
            error: error instanceof Error ? error.message : 'Unknown error'
        };
    }
}

/**
 * Validate a Google Play subscription purchase returning the rich
 * GooglePlayValidationResult shape (used by the payment provider layer).
 *
 * Validity follows the provider semantics: paymentState 1 (received) or
 * 2 (free trial) is considered valid.
 */
export async function validateGooglePlaySubscriptionRich(
    packageName: string,
    subscriptionId: string,
    purchaseToken: string
): Promise<GooglePlayValidationResult> {
    try {
        const accessToken = await getGoogleAccessToken();

        const url = `${GOOGLE_PLAY_API_BASE}/applications/${packageName}/purchases/subscriptions/${subscriptionId}/tokens/${purchaseToken}`;

        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
            },
        });

        if (!response.ok) {
            const errorText = await response.text();
            return {
                valid: false,
                productId: subscriptionId,
                purchaseToken,
                packageName,
                rawResponse: { error: errorText, status: response.status },
            };
        }

        const data = await response.json();

        // paymentState: 0 = pending, 1 = received, 2 = free trial, 3 = deferred
        const isValid = data.paymentState === 1 || data.paymentState === 2;

        return {
            valid: isValid,
            orderId: data.orderId,
            productId: subscriptionId,
            purchaseToken,
            packageName,
            expiryTime: data.expiryTimeMillis
                ? new Date(parseInt(data.expiryTimeMillis)).toISOString()
                : undefined,
            paymentState: data.paymentState,
            acknowledgementState: data.acknowledgementState,
            rawResponse: data,
        };
    } catch (error) {
        console.error('[Google Play] Subscription validation error:', error);
        return {
            valid: false,
            productId: subscriptionId,
            purchaseToken,
            packageName,
            rawResponse: { error: error instanceof Error ? error.message : 'Unknown error' },
        };
    }
}

/**
 * Validate a Google Play one-time product purchase.
 *
 * Validity: purchaseState 0 (purchased) is considered valid.
 */
export async function validateGooglePlayProductPurchase(
    packageName: string,
    productId: string,
    purchaseToken: string
): Promise<GooglePlayValidationResult> {
    try {
        const accessToken = await getGoogleAccessToken();

        const url = `${GOOGLE_PLAY_API_BASE}/applications/${packageName}/purchases/products/${productId}/tokens/${purchaseToken}`;

        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
            },
        });

        if (!response.ok) {
            const errorText = await response.text();
            return {
                valid: false,
                productId,
                purchaseToken,
                packageName,
                rawResponse: { error: errorText, status: response.status },
            };
        }

        const data = await response.json();

        // purchaseState: 0 = purchased, 1 = canceled, 2 = pending
        const isValid = data.purchaseState === 0;

        return {
            valid: isValid,
            orderId: data.orderId,
            productId,
            purchaseToken,
            packageName,
            paymentState: data.purchaseState,
            acknowledgementState: data.acknowledgementState,
            rawResponse: data,
        };
    } catch (error) {
        console.error('[Google Play] Product validation error:', error);
        return {
            valid: false,
            productId,
            purchaseToken,
            packageName,
            rawResponse: { error: error instanceof Error ? error.message : 'Unknown error' },
        };
    }
}
