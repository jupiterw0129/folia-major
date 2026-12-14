import type { AudioQualityPreference, ProviderAudioSource } from '../../../types/onlineMusic';
import { OnlineProviderError, type OnlineFailureCaseId } from '../../../types/onlineMusic';
import { noteOnlineFailure } from '../failure/onlineFailureCase';

// Optional same-origin private resolver; an HttpOnly cookie authorizes this browser.
export interface CeruSession { configured: boolean; authenticated: boolean; providers: string[] }
let cached: { value: CeruSession; until: number } | null = null;
let pending: Promise<CeruSession> | null = null;
const ceruGatewayErrors = ['upstream-auth', 'upstream-server', 'upstream-response', 'upstream-request',
    'upstream-redirect', 'invalid-audio-url', 'timeout'] as const;
type CeruGatewayError = typeof ceruGatewayErrors[number];
let cooldown: { until: number; status: number; reason?: CeruGatewayError } | undefined;
const listeners = new Set<() => void>();
const ceruQualityLevels = ['standard', 'high', 'lossless', 'hires', 'master'] as const;
const inactive: CeruSession = { configured: false, authenticated: false, providers: [] };

// The deployment opts in independently of the session: a failed status check must not enable platform audio.
export const isCeruPlaybackRequired = (): boolean => (
    typeof window !== 'undefined' && !window.electron
    && (import.meta.env.VITE_CERU_ONLY === 'true' || window.location?.hostname === 'music.jupiterw.com')
);

// A renewing GET can write a cookie, so order it with connect/disconnect across same-origin tabs.
function withSessionLock<T>(operation: (canRenew: boolean) => Promise<T>): Promise<T> {
    const browser = globalThis as { navigator?: Partial<Pick<Navigator, 'locks'>> };
    const locks = browser.navigator?.locks;
    return locks ? locks.request('folia-ceru-session', () => operation(true)) : operation(false);
}

export function subscribeCeruSession(listener: () => void): () => void {
    listeners.add(listener);
    void getCeruSession();
    return () => { listeners.delete(listener); };
}

export function getCeruAudioQualityLevels(providerId: string): readonly AudioQualityPreference[] | undefined {
    const session = cached?.value;
    return isCeruPlaybackRequired() && session?.authenticated && session.providers.includes(providerId)
        ? ceruQualityLevels : undefined;
}

export async function getCeruSession(refresh = false): Promise<CeruSession> {
    if (typeof window === 'undefined' || window.electron) return inactive;
    if (!refresh && cached && cached.until > Date.now()) return cached.value;
    if (pending) return pending;
    pending = withSessionLock(async canRenew => {
        const response = await fetch('/api/ceru/session', {
            credentials: 'same-origin', signal: AbortSignal.timeout(5000), cache: 'no-store',
            headers: canRenew ? { 'x-folia-ceru-renew': '1' } : undefined,
        });
        const value = await response.json();
        if (!response.ok || typeof value.configured !== 'boolean' || !Array.isArray(value.providers)) return inactive;
        const session: CeruSession = { configured: value.configured, authenticated: value.authenticated === true, providers: value.providers.filter((id: unknown) => typeof id === 'string') };
        cached = { value: session, until: Date.now() + 30000 };
        listeners.forEach(listener => listener());
        return session;
    }).catch(() => inactive).finally(() => { pending = null; });
    return pending;
}

export async function setCeruSession(token: string | null): Promise<boolean> {
    const response = await withSessionLock(() => fetch('/api/ceru/session', {
        method: token === null ? 'DELETE' : 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: token === null ? undefined : JSON.stringify({ token }),
        signal: AbortSignal.timeout(10000),
    }));
    if (!response.ok) return false;
    await pending;
    cached = null;
    listeners.forEach(listener => listener());
    await getCeruSession();
    return true;
}

const ceruFailure = (providerId: string, status?: number, caseId?: OnlineFailureCaseId, wait?: number, reason?: CeruGatewayError) => {
    const error = new OnlineProviderError(status === undefined ? 'network' : 'unavailable',
        `Ceru: ${caseId ?? reason ?? status ?? 'network failure'}`, providerId, undefined, status, wait);
    noteOnlineFailure(error, { case: caseId, audioSource: 'ceru', code: reason });
    return error;
};

// Out-of-order responses from older plays must not shorten a newer cooldown.
const noteCooldown = (status: number, duration: number, reason?: CeruGatewayError, startedAt = Date.now()): void => {
    const until = startedAt + duration;
    if (!cooldown || until > cooldown.until || (until === cooldown.until && status === 429)) {
        cooldown = { until, status, reason };
    }
};

export async function requireCeruAuthorization(providerId: string, refresh = false): Promise<void> {
    const session = await getCeruSession(refresh);
    if (!session.configured) throw ceruFailure(providerId, 503);
    if (!session.providers.includes(providerId)) throw ceruFailure(providerId, undefined, 'private-source-unsupported');
    if (!session.authenticated) throw ceruFailure(providerId, undefined, 'private-source-auth-needed');
}

export async function resolveCeruAudio(providerId: string, mediaId: string, quality: AudioQualityPreference): Promise<ProviderAudioSource> {
    await requireCeruAuthorization(providerId);
    const remaining = cooldown ? cooldown.until - Date.now() : 0;
    if (cooldown && remaining > 0) {
        throw ceruFailure(providerId, cooldown.status, undefined, cooldown.status === 429 ? remaining : undefined, cooldown.reason);
    }
    let response: Response;
    try {
        response = await fetch('/api/ceru/resolve', {
            method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ providerId, mediaId, quality }), signal: AbortSignal.timeout(18000),
        });
    } catch {
        throw ceruFailure(providerId);
    }
    if (response.status === 401) {
        cached = null;
        listeners.forEach(listener => listener());
        throw ceruFailure(providerId, 401, 'private-source-auth-needed');
    }
    if (response.status === 404) throw ceruFailure(providerId, 404, 'no-audio');
    if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60000;
        noteCooldown(429, wait);
        throw ceruFailure(providerId, 429, undefined, wait);
    }
    if (!response.ok) {
        const failedAt = Date.now();
        const data = (response.status === 502 || response.status === 504)
            && response.headers.get('content-type')?.includes('application/json')
            ? await response.json().catch(() => null) as { error?: unknown } | null : null;
        const reason = ceruGatewayErrors.find(code => code === data?.error);
        if (response.status >= 500) noteCooldown(response.status, 15000, reason, failedAt);
        throw ceruFailure(providerId, response.status, undefined, undefined, reason);
    }
    const data = await response.json().catch(() => null) as ProviderAudioSource | null;
    if (typeof data?.url !== 'string' || !data.url.startsWith('https://')) throw ceruFailure(providerId, 502);
    return { url: data.url, fetchedAt: Date.now(), quality: ceruQualityLevels.find(level => level === data.quality) };
}
