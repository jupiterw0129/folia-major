import { describe, expect, it } from 'vitest';
import { resolveStoredAudioQuality } from '@/stores/useAudioSettingsStore';

// test/unit/settings/audioQualityMigration.test.ts

describe('audio quality migration', () => {
    it('maps the old NetEase exhigh preference to provider-neutral high', () => {
        expect(resolveStoredAudioQuality('exhigh')).toBe('high');
        expect(resolveStoredAudioQuality('high')).toBe('high');
    });

    it('defaults to master only when no valid preference was saved', () => {
        expect(resolveStoredAudioQuality(null, true)).toBe('master');
        expect(resolveStoredAudioQuality('unknown', true)).toBe('master');
        expect(resolveStoredAudioQuality(null, false)).toBe('high');
        expect(resolveStoredAudioQuality('unknown', false)).toBe('high');
    });

    it.each(['standard', 'ultra', 'lossless', 'hires', 'master'] as const)('preserves %s', quality => {
        expect(resolveStoredAudioQuality(quality)).toBe(quality);
    });
});
