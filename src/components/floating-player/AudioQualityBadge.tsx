import { useTranslation } from 'react-i18next';
import { audioQualityLabel } from '../../i18n/audioQuality';
import { currentAudioQualityForDisplay, usePlaybackStore } from '../../stores/usePlaybackStore';

export function AudioQualityBadge() {
    const quality = usePlaybackStore(currentAudioQualityForDisplay);
    const { t } = useTranslation();
    if (!quality) return null;
    return (
        <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[color:var(--text-secondary)]"
            title={t('account.audioQuality')}>
            {t(audioQualityLabel[quality])}
        </span>
    );
}
