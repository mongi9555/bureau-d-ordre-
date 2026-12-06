import React, { useState } from 'react';
import { Download, Monitor, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-blue-700" />
        Installer sur le bureau
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Monitor className="w-3.5 h-3.5 text-blue-700" />
        Mode bureau
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-slate-900">
                {isIOS
                  ? "Installer sur iPhone / iPad"
                  : "Installer l'application sur ce poste"}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
                <li>
                  Touchez le bouton <strong>Partager</strong> dans la barre
                  Safari.
                </li>
                <li>
                  Sélectionnez <strong>Sur l’écran d’accueil</strong> puis
                  confirmez.
                </li>
              </ol>
            ) : (
              <div className="mt-3 space-y-2.5 text-sm text-slate-600">
                <p>
                  Cette application fonctionne comme un logiciel exécutable
                  autonome (PWA) avec base locale hors ligne :
                </p>
                <ol className="space-y-1.5 list-decimal list-inside">
                  <li>
                    Ouvrez l’application dans <strong>Google Chrome</strong> ou{' '}
                    <strong>Microsoft Edge</strong> (hors cadre intégré si
                    nécessaire).
                  </li>
                  <li>
                    Cliquez sur l’icône d’installation dans la barre d’adresse
                    ou via le menu <strong>Installer BureauOrdre</strong>.
                  </li>
                </ol>
              </div>
            )}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 shadow-sm">
      <WifiOff className="w-3.5 h-3.5 text-amber-700" />
      <span>
        Mode hors ligne — Le registre local et vos documents numérisés restent
        accessibles.
      </span>
    </div>
  );
};
