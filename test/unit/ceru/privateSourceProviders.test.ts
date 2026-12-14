import { describe, expect, it } from 'vitest';
import type { ProviderAccountSummary } from '@/types/onlineMusic';
import { privateSourceProviders } from '@/components/app/private-source/privateSourceProviders';

const source = (providerId: string, patch: Partial<ProviderAccountSummary> = {}): ProviderAccountSummary => ({
    providerId, displayName: providerId, shortName: providerId, status: 'anonymous', user: null, collections: [],
    availability: { configured: true }, canBrowseAnonymously: true, ...patch,
});

describe('private source platform choices', () => {
    it('offers anonymous catalogues supported by the resolver without a platform account', () => {
        const providers = [source('netease'), source('qq'), source('kugou', { availability: { configured: false } })];
        expect(privateSourceProviders(providers, ['netease', 'qq', 'kugou']).map(provider => provider.providerId))
            .toEqual(['netease', 'qq']);
        expect(providers.every(provider => provider.status === 'anonymous' && !provider.user)).toBe(true);
    });

    it('keeps public catalogues selectable when the private service cannot answer', () => {
        const choices = privateSourceProviders([source('qq'), source('other', { canBrowseAnonymously: false })], null);
        expect(choices.map(item => item.providerId)).toEqual(['qq']);
    });

    it('does not offer an unsupported or login-only catalogue', () => {
        expect(privateSourceProviders([source('other'), source('qq', { canBrowseAnonymously: false })], ['qq'])).toEqual([]);
        expect(privateSourceProviders([source('qq')], [])).toEqual([]);
    });
});
