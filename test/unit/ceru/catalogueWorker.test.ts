import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleCatalogue } from '../../../worker/netease/catalogue';

const request = (path: string) => new Request(`https://music.example/api/netease${path}`, {
    headers: { cookie: 'private=do-not-forward' },
});
afterEach(() => vi.unstubAllGlobals());

describe('public catalogue Worker', () => {
    it('routes search to the fixed official catalogue without forwarding browser credentials', async () => {
        const fetch = vi.fn().mockResolvedValue(Response.json({ code: 200, result: { songs: [{ id: 1 }] } }));
        vi.stubGlobal('fetch', fetch);
        const response = await handleCatalogue(request('/cloudsearch?keywords=test&cookie=secret&limit=999&type=1'));
        expect(await response.json()).toMatchObject({ result: { songs: [{ id: 1 }] } });
        const [input, options] = fetch.mock.calls[0];
        const target = new URL(input);
        expect(target.origin).toBe('https://music.163.com');
        expect(target.pathname).toBe('/api/search/get');
        expect(target.searchParams.get('limit')).toBe('200');
        expect(target.searchParams.has('cookie')).toBe(false);
        expect(options.headers).toEqual({ Referer: 'https://music.163.com/' });
        expect(options.redirect).toBe('manual');
    });

    it('retries a transient search challenge once and returns the successful result', async () => {
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ code: -462 }))
            .mockResolvedValueOnce(Response.json({ code: 200, result: { songs: [{ id: 1 }] } }));
        vi.stubGlobal('fetch', fetch);
        expect(await (await handleCatalogue(request('/cloudsearch?keywords=test'))).json())
            .toMatchObject({ code: 200, result: { songs: [{ id: 1 }] } });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('preserves a persistent search refusal and never retries indefinitely', async () => {
        const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ code: -462 })));
        vi.stubGlobal('fetch', fetch);
        expect(await (await handleCatalogue(request('/cloudsearch?keywords=test'))).json()).toMatchObject({ code: -462 });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('loads only the requested page of playlist songs using their original IDs', async () => {
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ code: 200, playlist: { trackIds: [{ id: 1 }, { id: 2 }, { id: 3 }] } }))
            .mockResolvedValueOnce(Response.json({ code: 200, songs: [{ id: 2 }], privileges: [] }));
        vi.stubGlobal('fetch', fetch);
        const response = await handleCatalogue(request('/playlist/track/all?id=42&offset=1&limit=1'));
        expect(await response.json()).toMatchObject({ songs: [{ id: 2 }] });
        expect(JSON.parse(new URL(fetch.mock.calls[1][0]).searchParams.get('c') ?? '[]')).toEqual([{ id: '2' }]);
    });

    it('honours the existing 1000-song continuation page and uses the all-genres category', async () => {
        const trackIds = Array.from({ length: 1200 }, (_, index) => ({ id: index + 1 }));
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ code: 200, playlist: { trackIds } }))
            .mockResolvedValue(Response.json({ code: 200, songs: [] }));
        vi.stubGlobal('fetch', fetch);
        await handleCatalogue(request('/playlist/track/all?id=42&offset=150&limit=1000'));
        expect(JSON.parse(new URL(fetch.mock.calls[1][0]).searchParams.get('c') ?? '[]')).toHaveLength(1000);
        await handleCatalogue(request('/top/playlist'));
        expect(new URL(fetch.mock.calls[2][0]).searchParams.get('cat')).toBe('\u5168\u90e8');
    });

    it('never handles platform audio, account mutations, or arbitrary upstream URLs', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        for (const route of ['/song/url/v1?id=42', '/like?id=42', '/login/qr/key', '/https://example.com']) {
            expect((await handleCatalogue(request(route))).status).toBe(501);
        }
        expect((await handleCatalogue(request('/album?id=../evil'))).status).toBe(400);
        expect((await handleCatalogue(new Request('https://music.example/api/netease/toplist', { method: 'POST' }))).status).toBe(405);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('reports an anonymous session without creating platform credentials', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        const response = await handleCatalogue(request('/login/status'));
        expect(await response.json()).toEqual({ code: 200, data: { code: 200, profile: null, account: null } });
        expect(response.headers.has('set-cookie')).toBe(false);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('reports upstream failures without leaking request details', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('private detail')));
        const response = await handleCatalogue(request('/toplist'));
        expect(response.status).toBe(502);
        expect(await response.text()).not.toContain('private detail');
    });
});
