// src/services/settingsSafetyMigration.ts
import { listStoredKeysStartingWith, getStoredString, readStoredKey, LEGACY_PLAYER_LAYOUT_STORAGE_KEY, setStoredString } from '../stores/storagePrimitives';
// Keep user-owned visual/player preferences recoverable across releases. This runs before the
// React bootstrap so a release can never overwrite the previous local settings without a snapshot.

const LAST_BACKUP_VERSION_KEY = 'folia_settings_backup_last_version';
const BACKUP_KEYS = [
    'visualizer_', 'background_', 'lyrics_', 'subtitle_', 'preferred_', 'player_', 'stage_',
    'lattice_', 'library_wall_', 'scratchpad_', 'custom_', 'theme_', 'follow_system_theme',
    'disable_home_dynamic_background', 'use_cover_color_bg', 'default_theme_daylight',
    'random_visualizer_', 'smart_beat', 'visualizer_frame_rate', 'visualizer_glow_blur_quantize',
    'lyric_render_quality', 'window_titlebar_side',
];

const isBackuppableKey = (key: string): boolean => {
    // Never copy provider sessions, tokens, cookies, or credentials into a second storage record.
    if (/(token|cookie|secret|password|credential|session|auth)/i.test(key)) return false;
    return BACKUP_KEYS.some(prefix => key === prefix || key.startsWith(prefix));
};

const getAppVersion = (): string | null => {
    try {
        return typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : null;
    } catch {
        return null;
    }
};

export const backupSettingsBeforeRelease = (): void => {
    if (typeof window === 'undefined') return;
    const version = getAppVersion();
    if (!version) return;

    try {
        const existingLayoutChoice = readStoredKey(LEGACY_PLAYER_LAYOUT_STORAGE_KEY);
        if (existingLayoutChoice === null) {
            let hasExistingSettings = false;
            for (const key of listStoredKeysStartingWith(BACKUP_KEYS)) {
                if (isBackuppableKey(key)) {
                    hasExistingSettings = true;
                    break;
                }
            }
            setStoredString(LEGACY_PLAYER_LAYOUT_STORAGE_KEY, hasExistingSettings ? 'true' : 'false');
        }
        if (getStoredString(LAST_BACKUP_VERSION_KEY, '') === version) return;

        const values: Record<string, string> = {};
        for (const key of listStoredKeysStartingWith(BACKUP_KEYS)) {
            if (!isBackuppableKey(key)) continue;
            const value = readStoredKey(key);
            if (value !== null) values[key] = value;
        }

        setStoredString(`folia_settings_backup_v1:${version}`, JSON.stringify({ version, savedAt: new Date().toISOString(), values }));
        setStoredString(LAST_BACKUP_VERSION_KEY, version);
    } catch {
        // Storage failures must never prevent the app from starting.
    }
};
backupSettingsBeforeRelease();
