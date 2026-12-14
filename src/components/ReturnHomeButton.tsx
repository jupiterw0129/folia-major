import { House } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppChromeStore } from '../stores/useAppChromeStore';
import { useAppViewStore } from '../stores/useAppViewStore';

// Shows a return affordance only when Folia was opened from the personal homepage.
export default function ReturnHomeButton() {
    const { t } = useTranslation();
    const fromHomepage = new URLSearchParams(window.location.search).get('from') === 'leleo-home';
    const currentView = useAppViewStore(state => state.view);
    const isPlayerChromeHidden = useAppChromeStore(state => state.isPlayerChromeHidden);

    if (!fromHomepage) return null;
    const hidden = currentView === 'player' && isPlayerChromeHidden;

    return (
        <button
            type="button"
            onClick={() => window.history.back()}
            className={`inline-flex size-10 transition-opacity ${hidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'} items-center justify-center rounded-full border border-white/15 bg-black/35 text-white/85 shadow-lg backdrop-blur-md hover:border-white/30 hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70`}
            aria-label={t('ui.backToHome')}
            title={t('ui.backToHome')}
            disabled={hidden}
            aria-hidden={hidden}
            tabIndex={hidden ? -1 : 0}
        >
            <House size={16} aria-hidden="true" />
        </button>
    );
}
