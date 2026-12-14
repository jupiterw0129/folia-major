// Public catalogue only. Never forward browser cookies or provide audio URLs here.
export const CATALOGUE_PREFIX = '/api/netease';
type Json = Record<string, unknown>;
const objectOf = (value: unknown): Json | null => (
    value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Json : null
);
const reply = (data: unknown, status = 200) => Response.json(data, {
    status, headers: { 'cache-control': 'no-store' },
});
const integer = (value: string | null, fallback: number, max = 200) => {
    const number = Number(value ?? fallback);
    return Number.isSafeInteger(number) && number >= 0 ? Math.min(number, max) : fallback;
};
const idOf = (value: string | null) => value && /^\d{1,20}$/.test(value) ? value : null;

export async function handleCatalogue(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'GET') return reply({ code: 405, message: 'Method not allowed' }, 405);
    const route = url.pathname.slice(CATALOGUE_PREFIX.length);
    const q = url.searchParams;
    // This deployment has no platform account backend. A configured external backend can still supply one.
    if (route === '/login/status') return reply({ code: 200, data: { code: 200, profile: null, account: null } });
    if (route === '/register/anonimous') return reply({ code: 200 });
    const signal = AbortSignal.timeout(8000);
    const read = async (path: string, params: Record<string, string | number | boolean> = {}): Promise<Json> => {
        const target = new URL(path, 'https://music.163.com');
        target.search = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString();
        const response = await fetch(target.toString(), {
            headers: { Referer: 'https://music.163.com/' }, redirect: 'manual', signal,
        });
        if (!response.ok) throw new Error(`catalogue-unavailable:${response.status}`);
        const data = objectOf(await response.json());
        if (!data) throw new Error('catalogue-response');
        return data;
    };
    const limit = integer(q.get('limit'), 30, route === '/playlist/track/all' ? 1000 : 200);
    const offset = integer(q.get('offset'), 0, 50000);
    const id = idOf(q.get('id'));
    try {
        let result: Json;
        switch (route) {
            case '/cloudsearch': {
                const keywords = q.get('keywords')?.trim();
                const type = q.get('type') ?? '1';
                if (!keywords || keywords.length > 200 || !['1', '10', '1000'].includes(type)) return reply({ code: 400 }, 400);
                result = await read('/api/search/get', { s: keywords, type, limit, offset });
                // Shared upstream IPs can be challenged transiently; retry once, never treat refusal as an empty search.
                if (result.code === -462) result = await read('/api/search/get', { s: keywords, type, limit, offset });
                break;
            }
            case '/homepage/block/page':
                result = await read('/api/homepage/block/page', { refresh: q.get('refresh') === 'true', cursor: (q.get('cursor') ?? '').slice(0, 1024) });
                break;
            case '/toplist': result = await read('/api/toplist'); break;
            case '/top/song': result = await read('/api/v1/discovery/new/songs', { areaId: integer(q.get('type'), 0) }); break;
            case '/album/new': result = await read('/api/album/new', { area: 'ALL', limit, offset, total: true }); break;
            case '/top/playlist': result = await read('/api/playlist/list', { cat: '\u5168\u90e8', order: 'hot', limit, offset, total: true }); break;
            case '/song/detail': {
                const ids = (q.get('ids') ?? '').split(',');
                if (!ids.length || ids.length > 200 || ids.some(value => !idOf(value))) return reply({ code: 400 }, 400);
                result = await read('/api/v3/song/detail', { c: JSON.stringify(ids.map(value => ({ id: value }))) });
                break;
            }
            case '/playlist/detail':
            case '/playlist/track/all': {
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/v6/playlist/detail', { id, n: 100000, s: 0 });
                if (route === '/playlist/track/all' && result.code === 200) {
                    const trackIds = objectOf(result.playlist)?.trackIds;
                    const ids = (Array.isArray(trackIds) ? trackIds as unknown[] : [])
                        .slice(offset, offset + limit).map(track => String(objectOf(track)?.id)).filter(value => idOf(value));
                    result = ids.length ? await read('/api/v3/song/detail', { c: JSON.stringify(ids.map((value: string) => ({ id: value }))) })
                        : { code: 200, songs: [], privileges: [] };
                }
                break;
            }
            case '/album':
                if (!id) return reply({ code: 400 }, 400);
                result = await read(`/api/v1/album/${id}`); break;
            case '/lyric/new':
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/song/lyric/v1', { id, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 }); break;
            case '/simi/song':
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/v1/discovery/simiSong', { songid: id, limit, offset }); break;
            case '/artist/detail':
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/artist/head/info/get', { id }); break;
            case '/artist/top/song':
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/artist/top/song', { id }); break;
            case '/artist/album':
                if (!id) return reply({ code: 400 }, 400);
                result = await read(`/api/artist/albums/${id}`, { limit, offset, total: true }); break;
            case '/artist/songs':
                if (!id) return reply({ code: 400 }, 400);
                result = await read('/api/v1/artist/songs', { id, private_cloud: true, work_type: 1, order: 'hot', limit, offset }); break;
            default: return reply({ code: 501, message: 'This deployment supports public catalogue browsing only' }, 501);
        }
        return reply(result);
    } catch (error) {
        console.warn('[Catalogue] Public catalogue request failed', error);
        return reply({ code: 502, message: 'Public catalogue is temporarily unavailable' }, 502);
    }
}
