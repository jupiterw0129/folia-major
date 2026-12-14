import type { ProviderAccountSummary } from '../../../types/onlineMusic';

/** The resolver supplies playable platforms; each catalogue must also allow anonymous browsing. */
export const privateSourceProviders = (
    providers: readonly ProviderAccountSummary[],
    sourceIds: readonly string[] | null,
): ProviderAccountSummary[] => providers.filter(provider => (
    // Status unavailable: Omni still identifies the supported public catalogues.
    (sourceIds === null || sourceIds.includes(provider.providerId))
    && provider.canBrowseAnonymously === true
    && provider.availability.configured
));
