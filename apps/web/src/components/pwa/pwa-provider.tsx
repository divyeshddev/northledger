'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'nl-install-dismissed';

/**
 * Registers the service worker (production only), shows an explicit offline banner and offers the install prompt.
 * Offline is announced, never silent: a role="status" banner appears while navigator.onLine is false.
 */
export function PwaProvider() {
  const online = useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify);
      window.addEventListener('offline', notify);
      return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        /* the app works without it; there is nothing to tell the user */
      });
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(DISMISS_KEY) === '1';
      } catch {
        /* storage blocked: show the prompt */
      }
      if (!dismissed) setInstallEvent(e as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', () => setInstallEvent(null));
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, []);

  return (
    <>
      {!online && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-50 bg-warning-soft px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-center text-sm text-warning-soft-foreground"
        >
          You are offline. Changes cannot be saved until you reconnect.
        </div>
      )}
      {installEvent && (
        <div
          role="region"
          aria-label="Install NorthLedger"
          className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 flex items-center gap-3 rounded-md border border-border-strong bg-card p-4 text-sm shadow-overlay sm:left-auto sm:max-w-sm"
        >
          <p className="flex-1">Install NorthLedger on this device for quicker access.</p>
          <Button
            size="sm"
            onClick={async () => {
              await installEvent.prompt();
              await installEvent.userChoice;
              setInstallEvent(null);
            }}
          >
            Install
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              try {
                localStorage.setItem(DISMISS_KEY, '1');
              } catch {
                /* ignore */
              }
              setInstallEvent(null);
            }}
          >
            Not now
          </Button>
        </div>
      )}
    </>
  );
}
