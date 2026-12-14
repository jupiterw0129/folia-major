import type { AudioQualityPreference } from '../types/onlineMusic';

export const audioQualityLabel = {
    standard: 'account.qualityStandard',
    high: 'account.qualityExhigh',
    ultra: 'account.qualityUltra',
    lossless: 'account.qualityLossless',
    hires: 'account.qualityHires',
    master: 'account.qualityMaster',
} satisfies Record<AudioQualityPreference, string>;
