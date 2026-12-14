// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import PagePonderTouchButton from '@/components/ponder/PagePonderTouchButton';

// Keep the hidden tutorial hotspot out of the personal source control column.
const probe = vi.hoisted(() => ({ personal: true, configured: false, open: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useReducedMotionFor', () => ({ useReducedMotionFor: () => true }));
vi.mock('@/hooks/useSupportsFinePointer', () => ({ useSupportsFinePointer: () => false }));
vi.mock('@/services/onlineMusic/ceru/ceruClient', () => ({ isCeruPlaybackRequired: () => probe.personal }));
vi.mock('@/services/onlineMusic/omni', () => ({ omni: {
    getPrivateSourceSession: async () => ({ configured: probe.configured }),
    subscribePrivateSourceSession: () => () => undefined,
} }));
vi.mock('@/services/ponder/pagePonderTarget', () => ({ openCurrentPagePonder: probe.open }));
vi.mock('@/stores/usePonderStore', () => ({ usePonderStore: (select: (state: unknown) => unknown) => select({ session: null, showPonderTouchButton: true }) }));
vi.mock('@/stores/useAppViewStore', () => ({ useAppViewStore: (select: (state: unknown) => unknown) => select({ view: 'home' }) }));
vi.mock('@/stores/useSettingsModalStore', () => ({ useSettingsModalStore: (select: (state: unknown) => unknown) => select({ isUserGuideModalOpen: false }) }));

let root: Root | undefined;
beforeAll(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
});

describe('personal touch tutorial hotspot', () => {
    it.each([[true, false], [false, false], [false, true]])('keeps placement and wake region aligned (personal=%s, configured=%s)', async (personal, configured) => {
        probe.personal = personal;
        probe.configured = configured;
        const shifted = personal || configured;
        vi.useFakeTimers();
        const host = document.body.appendChild(document.createElement('div'));
        root = createRoot(host);
        await act(async () => root!.render(React.createElement(PagePonderTouchButton, { isDaylight: false })));
        const button = host.querySelector('button')!;
        expect(button.classList.contains(shifted ? 'right-20' : 'right-5')).toBe(true);
        await act(async () => vi.advanceTimersByTime(4001));
        expect(button.hasAttribute('data-ponder-touch-revealed')).toBe(false);
        const touch = (right: number) => {
            const event = new Event('pointerdown');
            Object.defineProperties(event, {
                pointerType: { value: 'touch' }, clientY: { value: 24 },
                clientX: { value: window.innerWidth - right },
            });
            window.dispatchEvent(event);
        };
        await act(async () => touch(36));
        expect(button.hasAttribute('data-ponder-touch-revealed')).toBe(!shifted);
        if (shifted) {
            await act(async () => touch(110));
            expect(button.hasAttribute('data-ponder-touch-revealed')).toBe(true);
        }
    });
});
