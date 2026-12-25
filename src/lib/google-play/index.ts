import { JWT } from 'google-auth-library';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { recordCharge, type Plan } from '@/lib/subscriptions';
import { APP_CONFIG } from '../../../app.config';

const API_BASE = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP_CONFIG.packageName}`;

let playClient: JWT | undefined;

/**
 * Parse the GOOGLE_PLAY_SERVICE_ACCOUNT_JSON env var with robust handling for
 * Docker/VPS env vars (BOM, wrapping quotes, escaped quotes/newlines) and
 * return a client that caches its own access token.
 *
 * Throws when credentials are missing or invalid.
 */
function createPlayClient(): JWT {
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

    return new JWT({
        email: parsedCredentials.client_email,
        key: parsedCredentials.private_key,
        scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
}

/** null quando o Google não reconhece o recurso. Qualquer outra falha lança erro. */
async function playApi<T>(path: string, init?: RequestInit): Promise<T | null> {
    playClient ??= createPlayClient();
    const { token } = await playClient.getAccessToken();
    const response = await fetch(`${API_BASE}/${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}` },
    });
    if ([400, 404, 410].includes(response.status)) return null;
    if (!response.ok) throw new Error(`Google Play API ${response.status}: ${await response.text()}`);
    const body = await response.text();
    return (body ? JSON.parse(body) : {}) as T;
}

interface Money { currencyCode?: string; units?: string; nanos?: number }

interface PlaySubscription {
    subscriptionState: string;
    startTime?: string;
    linkedPurchaseToken?: string;
    acknowledgementState?: string;
    externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
    lineItems?: Array<{
        productId: string;
        expiryTime?: string;
        latestSuccessfulOrderId?: string;
        autoRenewingPlan?: { autoRenewEnabled?: boolean };
    }>;
}

interface PlayOrder {
    state: string;
    createTime: string;
    total?: Money;
    orderHistory?: {
        partialRefundEvents?: Array<{ state?: string; refundDetails?: { total?: Money } }>;
    };
}

const PLAY_PLANS: Record<string, Plan> = {
    [APP_CONFIG.iap.monthlyProductId]: 'monthly',
    [APP_CONFIG.iap.annualProductId]: 'annual',
};

// Cancelada e em tolerância continuam com acesso até o vencimento.
const ENTITLED_STATES = ['ACTIVE', 'CANCELED', 'IN_GRACE_PERIOD'];

const toCents = (money?: Money) =>
    Number(money?.units ?? 0) * 100 + Math.round((money?.nanos ?? 0) / 1e7);

export type PlaySyncResult =
    | { ok: true; status: string; currentPeriodEnd: Date | null }
    | { ok: false; reason: 'not_found' | 'unknown_product' | 'unknown_user' | 'other_user' };

/**
 * Copia para o banco o estado da assinatura no Google Play.
 * Usado na compra, nas notificações RTDN e na conciliação diária.
 * Sem userId, o dono vem do registro local ou do ID enviado pelo app na compra.
 */
export async function syncPlaySubscription(purchaseToken: string, userId?: string): Promise<PlaySyncResult> {
    const token = encodeURIComponent(purchaseToken);
    const play = await playApi<PlaySubscription>(`purchases/subscriptionsv2/tokens/${token}`);
    const item = play?.lineItems?.[0];
    if (!play || !item) return { ok: false, reason: 'not_found' };

    const planId = PLAY_PLANS[item.productId];
    if (!planId) return { ok: false, reason: 'unknown_product' };

    const key = { provider_providerSubId: { provider: 'GOOGLE_PLAY' as const, providerSubId: purchaseToken } };
    const existing = await prisma.subscription.findUnique({ where: key });
    const accountId = play.externalAccountIdentifiers?.obfuscatedExternalAccountId;
    const ownerId = existing?.userId ?? accountId ?? userId;
    if (userId && ownerId !== userId) return { ok: false, reason: 'other_user' };
    const user = ownerId ? await prisma.user.findUnique({ where: { id: ownerId } }) : null;
    if (!user) return { ok: false, reason: 'unknown_user' };

    const state = play.subscriptionState.replace('SUBSCRIPTION_STATE_', '');
    const currentPeriodEnd = item.expiryTime ? new Date(item.expiryTime) : null;
    const entitled = ENTITLED_STATES.includes(state) && !!currentPeriodEnd && currentPeriodEnd > new Date();
    const data = {
        status: entitled ? 'active' : ENTITLED_STATES.includes(state) ? 'expired' : state.toLowerCase(),
        planId,
        productId: item.productId,
        purchaseToken,
        platform: 'google_play',
        source: 'app',
        currentPeriodStart: play.startTime ? new Date(play.startTime) : null,
        currentPeriodEnd,
        cancelAtPeriodEnd: !item.autoRenewingPlan?.autoRenewEnabled,
        rawPayload: play as unknown as Prisma.InputJsonValue,
    };
    await prisma.subscription.upsert({
        where: key,
        create: { userId: user.id, customerEmail: user.email, provider: 'GOOGLE_PLAY', providerSubId: purchaseToken, ...data },
        update: data,
    });

    // Troca de plano gera outro token; o anterior deixa de valer.
    if (play.linkedPurchaseToken) {
        await prisma.subscription.updateMany({
            where: { provider: 'GOOGLE_PLAY', providerSubId: play.linkedPurchaseToken, userId: user.id },
            data: { status: 'canceled', cancelAtPeriodEnd: true },
        });
    }

    // Sem confirmação em 3 dias o Google estorna a compra.
    if (entitled && play.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
        await playApi(`purchases/subscriptions/${item.productId}/tokens/${token}:acknowledge`, { method: 'POST' });
    }
    await prisma.iAPReceipt.upsert({
        where: { purchaseToken },
        create: {
            userId: user.id,
            customerEmail: user.email,
            purchaseToken,
            productId: item.productId,
            packageName: APP_CONFIG.packageName,
            acknowledged: entitled,
            rawPayload: data.rawPayload,
        },
        update: { rawPayload: data.rawPayload, ...(entitled && { acknowledged: true }) },
    });

    if (item.latestSuccessfulOrderId) {
        // O livro depende de permissão financeira na Play Console e não pode bloquear o acesso.
        await syncPlayOrder(item.latestSuccessfulOrderId, user.id).catch((error) =>
            console.error('[Google Play] Pedido não registrado no livro:', error)
        );
    }
    return { ok: true, status: data.status, currentPeriodEnd };
}

/** Registra o pedido e os estornos dele no livro. */
export async function syncPlayOrder(orderId: string, userId?: string | null): Promise<void> {
    const order = await playApi<PlayOrder>(`orders/${encodeURIComponent(orderId)}`);
    if (!order || ['PENDING', 'CANCELED'].includes(order.state)) return;
    const amount = toCents(order.total);
    if (amount <= 0 || !order.total?.currencyCode) return;
    const partial = (order.orderHistory?.partialRefundEvents ?? [])
        .filter((event) => event.state === 'PROCESSED_SUCCESSFULLY')
        .reduce((sum, event) => sum + toCents(event.refundDetails?.total), 0);
    await recordCharge({
        provider: 'GOOGLE_PLAY',
        externalId: orderId,
        userId,
        amount,
        currency: order.total.currencyCode,
        occurredAt: new Date(order.createTime),
        refundedAmount: order.state === 'REFUNDED' ? amount : partial,
    });
}

/** Consulta crua para o painel admin. Não altera nada. */
export async function inspectPlayPurchase(productId: string, purchaseToken: string, isSubscription: boolean) {
    const token = encodeURIComponent(purchaseToken);
    return playApi<Record<string, unknown>>(
        isSubscription
            ? `purchases/subscriptionsv2/tokens/${token}`
            : `purchases/products/${encodeURIComponent(productId)}/tokens/${token}`
    );
}
