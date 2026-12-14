import type { ProviderAccountSummary } from '../../../types/onlineMusic';

/** The resolver supplies playable platforms; each catalogue must also allow anonymous browsing. */
export const privateSourceProviders = (
    providers: readonly ProviderAccountSummary[],
    sourceIds: readonly string[],
): ProviderAccountSummary[] => providers.filter(provider => (
    sourceIds.includes(provider.providerId)
    && provider.canBrowseAnonymously === true
    && provider.availability.configured
));
