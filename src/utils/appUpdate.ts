import { useEffect } from 'react';

// Keeps track of things that a surprise reload would interrupt (unsaved edits, a live duel, map combat), and holds
// the tools to check for a new version of the app and load it. Used by UpdatePrompt.

const holds = new Map<number, string>();
let nextHold = 1;

/** Stop the app from reloading itself to update while this is held. Returns the function that lets go. */
export function holdReload(reason: string): () => void {
  const id = nextHold++;
  holds.set(id, reason);
  return () => { holds.delete(id); };
}

/** Hold off automatic updates while `active` is true (e.g. unsaved changes, a duel in progress). */
export function useHoldReload(active: boolean, reason: string) {
  useEffect(() => (active ? holdReload(reason) : undefined), [active, reason]);
}

/** True when reloading now would not lose anything: nothing is held, no text box is being typed in, no pop-up is open. */
export function isSafeToReload(): boolean {
  if (holds.size > 0) return false;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return false;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return false;
  return true;
}

export interface ServerVersion { version: string; build: string }

/** The version that is live on the server right now, read from /version.json, which is never cached. */
export async function fetchServerVersion(): Promise<ServerVersion | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.build === 'string' ? { version: String(data.version ?? ''), build: data.build } : null;
  } catch {
    return null; // offline or the file is missing: just try again later
  }
}

/** Last resort: remove the service worker and every stored copy of the app, then reload from the server.
 * Characters and settings in localStorage are not touched. */
export async function clearAppCacheAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch { /* reload anyway */ }
  window.location.reload();
}
