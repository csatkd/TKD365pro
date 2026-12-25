'use client';

import { useEffect, useState } from 'react';
import { Download, HelpCircle, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type InstallPlatform = 'ios' | 'android' | 'desktop';

const DISMISSED_UNTIL_KEY = 'tkd365-pwa-install-dismissed-until';
const DISMISSAL_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

function detectPlatform(): InstallPlatform {
  const userAgent = navigator.userAgent.toLowerCase();
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/.test(userAgent) || isIPadOS) return 'ios';
  if (/android/.test(userAgent)) return 'android';
  return 'desktop';
}

function isInstalled(): boolean {
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return standaloneMedia || iosStandalone;
}

export default function PWAInstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>('desktop');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    setPlatform(detectPlatform());
    if (isInstalled()) {
      setInstalled(true);
      return;
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setVisible(false);
      setShowInstructions(false);
    };
    const onDisplayModeChange = () => {
      if (isInstalled()) onInstalled();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    const displayMode = window.matchMedia?.('(display-mode: standalone)');
    displayMode?.addEventListener?.('change', onDisplayModeChange);

    let dismissedUntil = 0;
    try {
      dismissedUntil = Number(localStorage.getItem(DISMISSED_UNTIL_KEY)) || 0;
    } catch {
      // Storage can be unavailable in private or restricted browser contexts.
    }

    const timer = window.setTimeout(() => {
      if (Date.now() >= dismissedUntil && !isInstalled()) setVisible(true);
    }, 7000);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      displayMode?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISSAL_DURATION_MS));
    } catch {
      // Hiding the prompt should still work when storage is unavailable.
    }
    setVisible(false);
    setShowInstructions(false);
  };

  const startInstall = async () => {
    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') {
        setVisible(false);
        setShowInstructions(false);
      } else {
        setShowInstructions(true);
      }
    } catch {
      setInstallPrompt(null);
      setShowInstructions(true);
    }
  };

  if (!visible || installed) return null;

  const instructions = platform === 'ios'
    ? 'Dans le menu Partager de votre navigateur, choisissez « Ajouter à l’écran d’accueil », puis confirmez.'
    : platform === 'android'
      ? 'Ouvrez le menu ⋮ de votre navigateur, puis choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
      : 'Dans Chrome ou Edge, utilisez l’icône d’installation de la barre d’adresse ou le menu du navigateur, puis choisissez « Installer TKD365 pro ».';

  return (
    <aside
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[110] mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5"
      role="region"
      aria-label="Installation de TKD365 pro"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-700">
          <Download size={19} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="pr-5 text-sm font-semibold">Installer TKD365 pro</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            Accédez plus rapidement à la plateforme depuis votre appareil.
          </p>
          {showInstructions && (
            <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs leading-5 text-slate-700" role="status">
              {instructions}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void startInstall()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {installPrompt ? <Download size={14} aria-hidden="true" /> : <HelpCircle size={14} aria-hidden="true" />}
              {installPrompt ? 'Installer' : 'Comment installer ?'}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="min-h-9 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
            >
              Plus tard
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="absolute right-2 top-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
          aria-label="Fermer le conseil d’installation"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
