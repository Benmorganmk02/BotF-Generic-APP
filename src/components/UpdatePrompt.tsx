import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, X } from 'lucide-react';
import { clearAppCacheAndReload, fetchServerVersion, isSafeToReload, type ServerVersion } from '@/utils/appUpdate';

const CHECK_EVERY_MS = 5 * 60 * 1000;
/** How long after opening the app (or coming back to the tab) it may still reload itself, if nothing was touched. */
const QUIET_WINDOW_MS = 30 * 1000;
/** Ignore focus events that come in quick bursts. */
const MIN_GAP_MS = 10 * 1000;
/** If the new version has not taken over by then, wipe the stored copies and reload. */
const FALLBACK_MS = 4000;
const TRIED_KEY = 'app_update_tried_build';

const APP_NAME = 'BotV';

/** Keeps the app on the newest version.
 * - Checks for a new version whenever the app is opened or the tab comes back into view (and every few minutes).
 * - If the app is behind and it is a safe moment (just opened or come back to, nothing touched yet, no unsaved
 *   changes, duel or map combat, no pop-up open), it updates itself straight away.
 * - Otherwise it shows a banner: "You're on an old version, tap to update". Tapping it updates, clearing the stored
 *   copy of the app if that is what it takes. */
export default function UpdatePrompt() {
  const regRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const wantReload = useRef(false);
  const quietFrom = useRef(Date.now());
  const lastInteraction = useRef(0);
  const lastCheck = useRef(0);
  const [server, setServer] = useState<ServerVersion | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) { regRef.current = registration; },
    // A new service worker has taken over: only reload if we asked for it (otherwise this page is already up to date)
    onNeedReload() { if (wantReload.current) window.location.reload(); },
  });

  const behind = !!server && server.build !== __APP_BUILD__;

  /** Swap to the new version now. */
  const applyUpdate = useCallback((manual: boolean) => {
    setUpdating(true);
    try { if (server) sessionStorage.setItem(TRIED_KEY, server.build); } catch { /* private mode */ }
    if (needRefresh) {
      // A new service worker is waiting: let it take over, then reload (onNeedReload)
      wantReload.current = true;
      void updateServiceWorker(true);
      window.setTimeout(() => { void clearAppCacheAndReload(); }, FALLBACK_MS);
    } else if (manual) {
      void clearAppCacheAndReload();
    } else {
      // Pages are loaded network-first, so a plain reload picks up the new version
      window.location.reload();
    }
  }, [needRefresh, server, updateServiceWorker]);

  const check = useCallback(async (quiet: boolean) => {
    if (Date.now() - lastCheck.current < MIN_GAP_MS) return;
    lastCheck.current = Date.now();
    if (quiet) quietFrom.current = Date.now();
    regRef.current?.update().catch(() => { /* offline: try again next time */ });
    const live = await fetchServerVersion();
    if (live) setServer(live);
  }, []);

  // Check on open, on coming back to the tab, and every few minutes while it stays open
  useEffect(() => {
    void check(true);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(true); };
    const onFocus = () => { void check(true); };
    const onTouch = () => { lastInteraction.current = Date.now(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pointerdown', onTouch, true);
    window.addEventListener('keydown', onTouch, true);
    const timer = window.setInterval(() => { void check(false); }, CHECK_EVERY_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pointerdown', onTouch, true);
      window.removeEventListener('keydown', onTouch, true);
      window.clearInterval(timer);
    };
  }, [check]);

  // Behind the live version: update by itself at a safe moment (once per new version, so it can never loop)
  useEffect(() => {
    if (!behind || !server || updating) return;
    const since = quietFrom.current;
    const quiet = lastInteraction.current < since && Date.now() - since < QUIET_WINDOW_MS && isSafeToReload();
    let tried = false;
    try { tried = sessionStorage.getItem(TRIED_KEY) === server.build; } catch { /* private mode */ }
    if (quiet && !tried) applyUpdate(false);
  }, [behind, server, needRefresh, updating, applyUpdate]);

  // This page is already the live version but a newer service worker is waiting: let it take over quietly
  useEffect(() => {
    if (needRefresh && server && !behind) void updateServiceWorker(false);
  }, [needRefresh, server, behind, updateServiceWorker]);

  // Shown when behind, or when a new version is waiting and the server could not be reached to compare
  const showBanner = (behind || (needRefresh && !server)) && dismissed !== (server?.build ?? 'sw');
  if (!showBanner) return null;

  return (
    <div
      role="status"
      style={{ top: 'max(0.5rem, env(safe-area-inset-top))' }}
      className="fixed left-1/2 z-[100] flex w-[min(34rem,calc(100%-1rem))] -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-500/60 bg-amber-950/95 px-3 py-2 text-amber-50 shadow-lg backdrop-blur"
    >
      <button
        type="button"
        onClick={() => applyUpdate(true)}
        disabled={updating}
        className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
      >
        <RefreshCw className={`h-4 w-4 shrink-0 ${updating ? 'animate-spin' : ''}`} />
        <span className="min-w-0">
          <span className="block font-semibold">
            {updating ? 'Updating…' : `You're on an old version of ${APP_NAME} (${__APP_VERSION__}). Tap to update.`}
          </span>
          {!updating && (
            <span className="block text-xs text-amber-100/80">
              {server && server.version && server.version !== __APP_VERSION__ ? `Newest is ${server.version}. ` : ''}
              Your characters and ships are kept.
            </span>
          )}
        </span>
      </button>
      {!updating && (
        <button
          type="button"
          aria-label="Later"
          onClick={() => setDismissed(server?.build ?? 'sw')}
          className="shrink-0 rounded p-1 text-amber-100/80 hover:bg-amber-900 hover:text-amber-50 touch:p-2"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
