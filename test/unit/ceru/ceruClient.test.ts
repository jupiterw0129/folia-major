import { afterEach, describe, expect, it, vi } from 'vitest';

// Verify activation, platform identity and throttling at the Omni adapter boundary.
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
describe('Ceru client', () => {
    it.each([
        ['upstream-auth', 'upstream-auth'],
        ['upstream-server', 'upstream-server'],
        ['private upstream value', undefined],
    ])('only retains an approved 502 reason through cooldown: %s', async (error, code) => {
        vi.stubGlobal('window', {});
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ configured: true, authenticated: true, providers: ['qq'] }))
            .mockResolvedValueOnce(Response.json({ error }, { status: 502 }));
        vi.stubGlobal('fetch', fetch);
        const { resolveCeruAudio } = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        const { onlineFailureOf } = await import('../../../src/services/onlineMusic/failure/onlineFailureCase');
        for (const id of ['a', 'b']) {
            const thrown = await resolveCeruAudio('qq', id, 'master').catch(reason => reason);
            const shown = onlineFailureOf({ operation: 'audio', providerId: 'qq' }, { error: thrown });
            expect(shown.facts).toMatchObject({ httpStatus: 502, audioSource: 'ceru' });
            expect(shown.facts.code).toBe(code);
        }
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('requires Ceru on the personal hostname even if the build flag was omitted', async () => {
        vi.stubEnv('VITE_CERU_ONLY', '');
        vi.stubGlobal('window', { location: { hostname: 'music.jupiterw.com' } });
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        expect(client.isCeruPlaybackRequired()).toBe(true);
        vi.stubGlobal('window', { location: { hostname: 'localhost' } });
        expect(client.isCeruPlaybackRequired()).toBe(false);
    });

    it('does not shorten Retry-After when an in-flight service error arrives later', async () => {
        vi.stubGlobal('window', {});
        let finishFirst!: (response: Response) => void;
        let finishSecond!: (response: Response) => void;
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ configured: true, authenticated: true, providers: ['qq'] }))
            .mockReturnValueOnce(new Promise<Response>(resolve => { finishFirst = resolve; }))
            .mockReturnValueOnce(new Promise<Response>(resolve => { finishSecond = resolve; }));
        vi.stubGlobal('fetch', fetch);
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        const first = expect(client.resolveCeruAudio('qq', 'a', 'master')).rejects.toMatchObject({ httpStatus: 429 });
        const second = expect(client.resolveCeruAudio('qq', 'b', 'master')).rejects.toMatchObject({ httpStatus: 502 });
        await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
        finishFirst(Response.json({}, { status: 429, headers: { 'retry-after': '60' } }));
        await first;
        finishSecond(Response.json({}, { status: 502 }));
        await second;
        await expect(client.resolveCeruAudio('qq', 'c', 'master')).rejects.toMatchObject({ httpStatus: 429 });
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('orders renewal and disconnect across tabs and refreshes after disconnect', async () => {
        vi.stubGlobal('window', {});
        let queue = Promise.resolve();
        const lock = vi.fn((name: string, callback: () => Promise<unknown>) => {
            expect(name).toBe('folia-ceru-session');
            const task = queue.then(callback);
            queue = task.then(() => undefined);
            return task;
        });
        vi.stubGlobal('navigator', { locks: { request: lock } });
        let finishGet!: (response: Response) => void;
        const firstGet = new Promise<Response>(resolve => { finishGet = resolve; });
        const status = (authenticated: boolean) => Response.json({ configured: true, authenticated, providers: ['netease'] });
        const fetch = vi.fn().mockReturnValueOnce(firstGet)
            .mockResolvedValueOnce(status(false)).mockResolvedValueOnce(status(false));
        vi.stubGlobal('fetch', fetch);
        const first = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        vi.resetModules();
        const second = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        const renewal = first.getCeruSession();
        const disconnect = second.setCeruSession(null);
        await Promise.resolve();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0][1].headers).toEqual({ 'x-folia-ceru-renew': '1' });
        finishGet(status(true));
        await renewal;
        await expect(disconnect).resolves.toBe(true);
        expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['GET', 'DELETE', 'GET']);
        await expect(second.getCeruSession()).resolves.toMatchObject({ authenticated: false });
    });
    it('requires a private-source passphrase before resolving audio', async () => {
        vi.stubGlobal('window', {});
        const fetch = vi.fn().mockResolvedValue(Response.json({ configured: true, authenticated: false, providers: ['netease'] }));
        vi.stubGlobal('fetch', fetch);
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        await expect(client.resolveCeruAudio('netease', '123', 'high')).rejects.toThrow('private-source-auth-needed');
        expect(fetch).toHaveBeenCalledTimes(1);
    });
    it('reports platforms the private source does not support', async () => {
        vi.stubGlobal('window', {});
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ configured: true, authenticated: true, providers: ['netease'] })));
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        await expect(client.resolveCeruAudio('other', '123', 'high')).rejects.toThrow('private-source-unsupported');
    });
    it('sends source identity and selected quality without a secret', async () => {
        vi.stubGlobal('window', {});
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ configured: true, authenticated: true, providers: ['qq'] }))
            .mockResolvedValueOnce(Response.json({ url: 'https://audio.qq.com/a.mp3', quality: 'high' }));
        vi.stubGlobal('fetch', fetch);
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        await expect(client.resolveCeruAudio('qq', 'songMid', 'lossless')).resolves.toMatchObject({ url: 'https://audio.qq.com/a.mp3', quality: 'high' });
        expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ providerId: 'qq', mediaId: 'songMid', quality: 'lossless' });
    });
    it('reports the rate limit without contacting Ceru again until cooldown expires', async () => {
        vi.stubGlobal('window', {});
        const fetch = vi.fn().mockResolvedValueOnce(Response.json({ configured: true, authenticated: true, providers: ['netease'] }))
            .mockResolvedValueOnce(Response.json({ error: 'rate-limited' }, { status: 429, headers: { 'retry-after': '60' } }));
        vi.stubGlobal('fetch', fetch);
        const client = await import('../../../src/services/onlineMusic/ceru/ceruClient');
        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
        try {
            await expect(client.resolveCeruAudio('netease', '123', 'high')).rejects.toMatchObject({ httpStatus: 429, retryAfterMs: 60000 });
            clock.mockReturnValue(now + 1000);
            await expect(client.resolveCeruAudio('netease', '456', 'high')).rejects.toMatchObject({ httpStatus: 429, retryAfterMs: 59000 });
            expect(fetch).toHaveBeenCalledTimes(2);
            clock.mockReturnValue(now + 60000);
            fetch.mockResolvedValueOnce(Response.json({ configured: true, authenticated: true, providers: ['netease'] }))
                .mockResolvedValueOnce(Response.json({ url: 'https://music.126.net/a.flac', quality: 'lossless' }));
            await expect(client.resolveCeruAudio('netease', '456', 'lossless')).resolves.toMatchObject({ quality: 'lossless' });
            expect(fetch).toHaveBeenCalledTimes(4);
        } finally { clock.mockRestore(); }
    });
});
