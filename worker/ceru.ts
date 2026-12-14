// Private Ceru resolver. Secrets remain server-side; audio streams directly from supported CDNs.
export interface CeruEnv { CERU_API_KEY?: string; CERU_ACCESS_TOKEN?: string }
const COOKIE = '__Host-folia-ceru';
const SESSION_MAX_AGE = 180 * 24 * 60 * 60;
const SESSION_RENEWAL_WINDOW = 30 * 24 * 60 * 60;
const cookieHeader = (value: string, maxAge: number) => ({
    'set-cookie': `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`,
});
const sources: Record<string, string> = { netease: 'wy', qq: 'tx', kugou: 'kg' };
const qualities: Record<string, string> = { standard: '128k', high: '320k', ultra: '320k', lossless: 'flac', hires: 'hires', master: 'master' };
const qualityOrder = ['standard', 'high', 'lossless', 'hires', 'master'];
const missingQuality = new Set([400, 404, 422]);
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(data), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
});

async function matches(value: string, expected: string): Promise<boolean> {
    const digest = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const [a, b] = await Promise.all([digest(value), digest(expected)]);
    const left = new Uint8Array(a), right = new Uint8Array(b);
    let difference = 0;
    for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
    return difference === 0;
}

// Bind sessions to both Worker secrets, so rotating either one invalidates them.
async function signSession(expiresAt: number, env: Required<CeruEnv>): Promise<string> {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(env.CERU_API_KEY),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key,
        encoder.encode(JSON.stringify(['folia-ceru-session-v1', expiresAt, env.CERU_ACCESS_TOKEN])));
    return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function issueSession(now: number, env: Required<CeruEnv>) {
    const expiresAt = now + SESSION_MAX_AGE;
    return cookieHeader(`v1.${expiresAt}.${await signSession(expiresAt, env)}`, SESSION_MAX_AGE);
}

async function sessionExpiry(value: string, now: number, env: Required<CeruEnv>): Promise<number> {
    if (!value) return 0;
    const signed = /^v1\.(\d{10})\.([a-f0-9]{64})$/.exec(value);
    if (!signed) {
        // A browser still sending its old 8-hour cookie can upgrade without re-entering the passphrase.
        return await matches(value, env.CERU_ACCESS_TOKEN) ? now + 1 : 0;
    }
    const expiresAt = Number(signed[1]);
    if (expiresAt <= now || expiresAt > now + SESSION_MAX_AGE) return 0;
    return await matches(signed[2], await signSession(expiresAt, env)) ? expiresAt : 0;
}

export function ceruAudioUrl(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 8192) return null;
    try {
        const url = new URL(value);
        const roots = ['music.126.net', 'music.163.com', 'qq.com', 'gtimg.cn', 'kugou.com', 'kgimg.com'];
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
        if (!roots.some(root => url.hostname === root || url.hostname.endsWith(`.${root}`))) return null;
        url.protocol = 'https:';
        return url.href;
    } catch { return null; }
}

export async function handleCeru(request: Request, env: CeruEnv): Promise<Response> {
    const path = new URL(request.url).pathname;
    const secrets = env.CERU_API_KEY && env.CERU_ACCESS_TOKEN
        ? { CERU_API_KEY: env.CERU_API_KEY, CERU_ACCESS_TOKEN: env.CERU_ACCESS_TOKEN } : null;
    const token = (request.headers.get('cookie') ?? '').split(';').map(s => s.trim())
        .find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
    const now = Math.floor(Date.now() / 1000);
    if (request.method === 'GET' && path === '/api/ceru/session') {
        const expiresAt = secrets ? await sessionExpiry(token, now, secrets) : 0;
        // Older clients and browsers without cross-tab locking only read session status.
        const headers = request.headers.get('x-folia-ceru-renew') === '1'
            && secrets && expiresAt > now && expiresAt - now <= SESSION_RENEWAL_WINDOW
            ? await issueSession(now, secrets) : undefined;
        return json({ configured: Boolean(secrets), authenticated: expiresAt > now, providers: Object.keys(sources) }, 200, headers);
    }
    if (!secrets) return json({ error: 'not-configured' }, 503);
    if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'forbidden-origin' }, 403);
    if (path === '/api/ceru/session' && request.method === 'DELETE') return json({ authenticated: false }, 200, cookieHeader('', 0));
    if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
    if (Number(request.headers.get('content-length') ?? 0) > 4096) return json({ error: 'invalid-request' }, 400);
    const text = await request.text();
    if (text.length > 4096) return json({ error: 'invalid-request' }, 400);
    let body: Record<string, unknown>;
    try {
        body = JSON.parse(text);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    } catch { return json({ error: 'invalid-request' }, 400); }
    if (path === '/api/ceru/session') {
        if (typeof body.token !== 'string' || !await matches(body.token, secrets.CERU_ACCESS_TOKEN)) return json({ error: 'unauthorized' }, 401);
        return json({ authenticated: true }, 200, await issueSession(now, secrets));
    }
    if (path !== '/api/ceru/resolve') return json({ error: 'not-found' }, 404);
    if (await sessionExpiry(token, now, secrets) <= now) return json({ error: 'unauthorized' }, 401);
    const provider = typeof body.providerId === 'string' ? body.providerId : '';
    const quality = typeof body.quality === 'string' ? body.quality : '';
    if (!Object.hasOwn(sources, provider)) return json({ error: 'unsupported-provider' }, 400);
    if (!Object.hasOwn(qualities, quality) || typeof body.mediaId !== 'string' || !/^[a-zA-Z0-9]{1,128}$/.test(body.mediaId)) return json({ error: 'invalid-request' }, 400);
    const requested = quality === 'ultra' ? 'high' : quality;
    const candidates = qualityOrder.slice(0, qualityOrder.indexOf(requested) + 1).reverse();
    try {
        const signal = AbortSignal.timeout(15000);
        const options: RequestInit = {
            headers: { 'X-API-Key': secrets.CERU_API_KEY, 'User-Agent': 'Folia-Ceru-Adapter/1.0' },
            signal, redirect: 'manual',
        };
        for (const candidate of candidates) {
            const target = new URL('https://source.shiqianjiang.cn/api/music/url');
            target.search = new URLSearchParams({ source: sources[provider], songId: body.mediaId, quality: qualities[candidate] }).toString();
            let currentTarget = target;
            let upstream = await fetch(currentTarget, options);
            for (let hop = 0; [301, 302, 303, 307, 308].includes(upstream.status); hop++) {
                const location = upstream.headers.get('location');
                const next = location ? URL.parse(location, currentTarget) : null;
                if (hop >= 3 || !next || next.origin !== target.origin || next.username || next.password) return json({ error: 'upstream-redirect' }, 502);
                await upstream.body?.cancel();
                currentTarget = next;
                upstream = await fetch(currentTarget, options);
            }
            if (upstream.status === 429) return json({ error: 'rate-limited' }, 429, { 'retry-after': '60' });
            if ([401, 403].includes(upstream.status)) return json({ error: 'upstream-auth' }, 502);
            if (upstream.status >= 500) return json({ error: 'upstream-server' }, 502);
            const invalidResponse = () => json({ error: 'upstream-response' }, 502);
            if (!upstream.headers.get('content-type')?.includes('application/json')) return invalidResponse();
            let data: { code?: unknown; url?: unknown; quality?: unknown };
            try {
                data = await upstream.json() as typeof data;
            } catch (error) {
                if (error instanceof SyntaxError) return invalidResponse();
                throw error;
            }
            if (!data || typeof data !== 'object' || Array.isArray(data)) return invalidResponse();
            const code = data.code;
            if (code === 429) return json({ error: 'rate-limited' }, 429, { 'retry-after': '60' });
            if (code === 401 || code === 403) return json({ error: 'upstream-auth' }, 502);
            if (typeof code === 'number' && Number.isInteger(code) && code >= 500) return json({ error: 'upstream-server' }, 502);
            if (missingQuality.has(upstream.status) || (typeof code === 'number' && missingQuality.has(code))) continue;
            if (!upstream.ok || (code !== 0 && code !== 200)) return invalidResponse();
            if (data.url === undefined || data.url === null || data.url === '') continue;
            const url = ceruAudioUrl(data.url);
            if (!url) return json({ error: 'invalid-audio-url' }, 502);
            const reported = qualityOrder.find(level => level === data.quality || qualities[level] === data.quality);
            return json({ url, quality: reported, fetchedAt: Date.now() });
        }
        return json({ error: 'no-audio' }, 404);
    } catch (error) {
        console.warn('[Ceru] Upstream request failed', { name: error instanceof Error ? error.name : 'UnknownError' });
        const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
        return json({ error: timeout ? 'timeout' : 'upstream-request' }, timeout ? 504 : 502);
    }
}
