import { readFileSync } from 'node:fs';

// Guard integration points of the personal deployment; runtime verification remains mandatory.
const rules = [
    ['src/components/ReturnHomeButton.tsx', ['House', 'leleo-home', 'isPlayerChromeHidden', 'tabIndex={hidden ? -1 : 0}']],
    ['src/components/app/private-source/PrivateSourceControl.tsx', ['KeyRound', 'privateSourceProviders', 'isPlayerChromeHidden']],
    ['src/App.tsx', ['right-4 top-4', '<ReturnHomeButton', '<PrivateSourceControl']],
    ['src/components/ponder/PagePonderTouchButton.tsx', ['hasPersonalControls', 'hotspotRight', "'right-20' : 'right-5'"]],
    ['src/services/onlineMusic/ceru/ceruClient.ts', ['music.jupiterw.com', 'VITE_CERU_ONLY', "'folia-ceru-session'", 'getCeruAudioQualityLevels']],
    ['src/services/onlineMusic/omni.ts', ['isCeruPlaybackRequired()', 'resolveCeruAudio', "purpose === 'prefetch'"]],
    ['worker/ceru.ts', ['180 * 24 * 60 * 60', "'master'", 'qualityOrder']],
    ['src/stores/useAudioSettingsStore.ts', ["'default_audio_quality'", "privateSource ? 'master' : 'high'"]],
    ['src/components/floating-player/AudioQualityBadge.tsx', ['currentAudioQuality', 'audioQualityLabel']],
    ['src/components/FloatingPlayerControls.tsx', ['<AudioQualityBadge']],
    ['src/components/floating-player/compact/CompactCapsuleContent.tsx', ['<AudioQualityBadge']],
    ['src/services/settingsSafetyMigration.ts', ['backupSettingsBeforeRelease', 'LEGACY_PLAYER_LAYOUT_STORAGE_KEY']],
    ['worker/index.ts', ['CATALOGUE_PREFIX', 'handleCatalogue(request)', '/api/ceru']],
    ['worker/netease/catalogue.ts', ['/api/netease']],
    ['deploy-cloudflare.ps1', ['VITE_QQ_API_BASE', 'VITE_NETEASE_API_BASE', "$env:VITE_CERU_ONLY = 'true'"]],
];
const failures = [];
for (const [file, needles] of rules) {
    try {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        for (const needle of needles) if (!source.includes(needle)) failures.push(`${file}: missing ${needle}`);
    } catch {
        failures.push(`${file}: unavailable`);
    }
}
if (failures.length) {
    for (const failure of failures) console.error(`[Personalization] ${failure}`);
    process.exitCode = 1;
} else {
    console.info(`[Personalization] ${rules.length} integration points present; follow docs/personalization.md for runtime checks.`);
}
