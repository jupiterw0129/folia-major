import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isCeruPlaybackRequired } from '../../../services/onlineMusic/ceru/ceruClient';
import { omni } from '../../../services/onlineMusic/omni';
import ThemedDialog from '../../shared/ThemedDialog';
import { SheetButton } from '../../shared/Sheet';
import { useAppChromeStore } from '../../../stores/useAppChromeStore';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import type { LibraryAccountController } from '../../../library/core/account/account.contract';
import { useLibraryAccountProviders } from '../../../library/core/account/useLibraryAccount';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { CustomSelect } from '../../shared/CustomSelect';
import { privateSourceProviders } from './privateSourceProviders';

// Personal source authorization is separate from music-platform sign-in and never exposes the upstream key.
export default function PrivateSourceControl({ account, onBrowse }: { account: LibraryAccountController; onBrowse: () => void }) {
    const { t } = useTranslation();
    const [configured, setConfigured] = useState(false);
    const [authenticated, setAuthenticated] = useState(false);
    const [sourceIds, setSourceIds] = useState<string[] | null>(null);
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const [switching, setSwitching] = useState(false);
    const [switchError, setSwitchError] = useState(false);
    const sourceOptions = privateSourceProviders(providers, sourceIds);
    const [open, setOpen] = useState(false);
    const [token, setToken] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const currentView = useAppViewStore(state => state.view);
    const isPlayerChromeHidden = useAppChromeStore(state => state.isPlayerChromeHidden);
    useEffect(() => {
        let active = true;
        const refresh = () => {
            void omni.getPrivateSourceSession().then(session => {
                if (active) { setConfigured(session.configured); setAuthenticated(session.authenticated); setSourceIds(session.configured ? session.providers : null); }
            });
        };
        const unsubscribe = omni.subscribePrivateSourceSession(refresh);
        refresh();
        return () => { active = false; unsubscribe(); };
    }, [open]);
    if (!configured && !isCeruPlaybackRequired()) return null;
    const close = () => { setOpen(false); setToken(''); setError(false); setSwitchError(false); };
    const authorize = async () => {
        setBusy(true); setError(false);
        try {
            const ok = await omni.setPrivateSourceSession(authenticated ? null : token.trim());
            if (!ok) { setError(true); return; }
            setAuthenticated(!authenticated);
            close();
        } catch { setError(true); }
        finally { setBusy(false); }
    };
    const chooseSource = async (providerId: string) => {
        if (switching || busy || !sourceOptions.some(source => source.providerId === providerId)) return;
        setSwitching(true); setSwitchError(false);
        try {
            const result = await account.selectProvider(providerId);
            if (result.action !== 'switch' || result.result.status !== 'switched') { setSwitchError(true); return; }
            if (omni.getProviderCapabilities(providerId).explore) useSearchNavigationStore.getState().setHomeViewTab('explore');
            onBrowse();
            close();
        } catch { setSwitchError(true); }
        finally { setSwitching(false); }
    };
    const hidden = currentView === 'player' && isPlayerChromeHidden;
    return <>
        <button type="button" onClick={() => setOpen(true)}
            className={`inline-flex size-10 transition-opacity ${hidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'} items-center justify-center rounded-full border border-white/15 hover:border-white/30 bg-black/35 text-white/85 shadow-lg backdrop-blur-md hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70`}
            aria-label={t(authenticated ? 'privateSource.active' : 'privateSource.title')}
            title={t(authenticated ? 'privateSource.active' : 'privateSource.title')}
            disabled={hidden}
            aria-hidden={hidden}
            tabIndex={hidden ? -1 : 0}>
            <KeyRound size={16} aria-hidden="true" />
        </button>
        <ThemedDialog isOpen={open} onClose={close} closeDisabled={busy || switching} title={t('privateSource.title')}
            description={t(authenticated ? 'privateSource.connected' : 'privateSource.description')}
            footer={<SheetButton variant="primary" disabled={busy || switching || (!authenticated && !token.trim())} onClick={() => void authorize()}>
                {t(busy ? 'privateSource.wait' : authenticated ? 'privateSource.disconnect' : 'privateSource.connect')}
            </SheetButton>}>
            {sourceOptions.length > 0 && <div className="mb-4 flex flex-col gap-2">
                <span className="text-sm text-[color:var(--st-t1)]">{t('privateSource.platform')}</span>
                <CustomSelect value={activeProviderId} ariaLabel={t('privateSource.platform')}
                    options={sourceOptions.map(source => ({ value: source.providerId, label: omni.getProviderLabel(source.providerId) }))}
                    disabled={busy || switching} onChange={providerId => void chooseSource(providerId)} />
                <SheetButton disabled={busy || switching || !sourceOptions.some(source => source.providerId === activeProviderId)} onClick={() => void chooseSource(activeProviderId)}>{t('privateSource.browse')}</SheetButton>
                <p className="text-xs leading-5 text-[color:var(--st-t2)]">{t('privateSource.platformNote')}</p>
                {switchError && <p role="alert" className="text-sm text-[color:var(--st-err)]">{t('privateSource.platformError')}</p>}
            </div>}
            {!authenticated && <form onSubmit={event => { event.preventDefault(); if (!busy && !switching && token.trim()) void authorize(); }}>
                <label className="flex flex-col gap-2 text-sm text-[color:var(--st-t1)]">
                    {t('privateSource.passphrase')}
                    <input type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} disabled={busy || switching}
                        className="rounded-lg border border-[var(--st-line)] bg-[var(--st-fill)] px-3 py-2 focus:outline-2 focus:outline-[var(--st-accent)]" />
                </label>
            </form>}
            {error && <p role="alert" className="mt-3 text-sm text-[color:var(--st-err)]">{t('privateSource.error')}</p>}
        </ThemedDialog>
    </>;
}
