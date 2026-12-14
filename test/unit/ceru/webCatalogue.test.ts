import { afterEach, expect, it, vi } from 'vitest';
import { omni } from '@/services/onlineMusic/omni';
import { registerWebSource } from '@/services/onlineMusic/web/netease';
import * as ceru from '@/services/onlineMusic/ceru/ceruClient';

// Exercise the web adapter through Omni without a platform account or a private audio session.
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

it('keeps public catalogue search separate from audio and distinguishes refusal from an empty page', async () => {
    vi.stubEnv('VITE_NETEASE_API_BASE', '/api/netease');
    vi.spyOn(ceru, 'isCeruPlaybackRequired').mockReturnValue(true);
    const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ code: 200, result: { songs: [], songCount: 0 } }))
        .mockResolvedValueOnce(Response.json({ code: 403, message: 'refused' }))
        .mockResolvedValueOnce(Response.json({ code: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(registerWebSource()).toEqual(['netease']);
    expect(omni.getProviderSummaries().find(p => p.providerId === 'netease')).toMatchObject({ canBrowseAnonymously: true });
    await expect(omni.readAccount('netease', 'switch')).resolves.toBe('unknown');
    expect(fetch).not.toHaveBeenCalled();
    const search = () => omni.searchProviderSongs('netease', 'test', { limit: 10, offset: 0 });
    await expect(search()).resolves.toMatchObject({ items: [] });
    await expect(search()).rejects.toThrow();
    await expect(search()).rejects.toThrow();
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(Array(3).fill(expect.stringContaining('/api/netease/cloudsearch')));
});
