import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Monitor,
  Save,
  Upload,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';
import {
  buildRegistryCsv,
  exportWorkstationBackup,
  restoreWorkstationBackup,
  saveSettings,
} from '../lib/db';
import { formatFileSize } from '../lib/format';
import type {
  MailRecord,
  WorkstationBackupBundle,
  WorkstationSettings,
} from '../types/mail';

interface BackupSettingsViewProps {
  settings: WorkstationSettings;
  mails: MailRecord[];
  stats: {
    totalMails: number;
    totalAttachments: number;
    totalBytes: number;
  };
  onSettingsSaved: (updated: WorkstationSettings) => void;
  onRestored: () => void;
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  settings,
  mails,
  stats,
  onSettingsSaved,
  onRestored,
}) => {
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [organizationName, setOrganizationName] = useState(
    settings.organizationName
  );
  const [bureauLabel, setBureauLabel] = useState(settings.bureauLabel);
  const [agentName, setAgentName] = useState(settings.agentName);
  const [servicesText, setServicesText] = useState(
    settings.services.join('\n')
  );
  const [categoriesText, setCategoriesText] = useState(
    settings.categories.join('\n')
  );

  const [savingSettings, setSavingSettings] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [pendingRestore, setPendingRestore] =
    useState<WorkstationBackupBundle | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const exeBuildCommand =
    'npm install && npm install -D electron electron-builder && npm run electron:exe';

  const handleCopyExeCmd = async () => {
    try {
      await navigator.clipboard.writeText(exeBuildCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch {
      setStatusMessage(exeBuildCommand);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const next: WorkstationSettings = {
        organizationName: organizationName.trim() || 'Direction Générale',
        bureauLabel: bureauLabel.trim() || "Bureau d'Ordre Central",
        agentName: agentName.trim() || 'Agent Bureau d’Ordre',
        services: servicesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        categories: categoriesText
          .split('\n')
          .map((c) => c.trim())
          .filter(Boolean),
      };
      await saveSettings(next);
      onSettingsSaved(next);
      setStatusMessage('Paramètres du poste enregistrés localement.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la sauvegarde des paramètres.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDownloadFullBackup = async () => {
    setExportingBackup(true);
    setErrorMessage('');
    try {
      const bundle = await exportWorkstationBackup();
      const json = JSON.stringify(bundle);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sauvegarde-bureau-ordre-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(
        `Archive locale générée (${bundle.mails.length} courriers, ${bundle.attachments.length} documents).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la génération de la sauvegarde.'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildRegistryCsv(mails);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registre-bureau-ordre-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleChooseBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkstationBackupBundle;
      if (
        !parsed ||
        !Array.isArray(parsed.mails) ||
        !Array.isArray(parsed.attachments)
      ) {
        throw new Error('Ce fichier ne correspond pas à une archive valide.');
      }
      setPendingRestore(parsed);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossible de lire le fichier de sauvegarde.'
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    setErrorMessage('');
    try {
      const res = await restoreWorkstationBackup(pendingRestore, restoreMode);
      setPendingRestore(null);
      setStatusMessage(
        `Restauration terminée : ${res.importedMails} courrier(s) et ${res.importedAttachments} document(s) importés sur ce poste.`
      );
      onRestored();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la restauration.'
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-900">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Workstation Local Storage & Backup */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-md border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
              <HardDrive className="w-4 h-4 text-blue-800" />
              <h2 className="text-base font-semibold text-slate-900">
                Base locale monoposte (IndexedDB)
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center rounded-md border border-slate-200 bg-slate-50 p-3">
              <div>
                <div className="text-[11px] text-slate-500">Courriers</div>
                <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
                  {stats.totalMails}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Documents</div>
                <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
                  {stats.totalAttachments}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Volume local</div>
                <div className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
                  {formatFileSize(stats.totalBytes)}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Toutes vos fiches courriers et pièces numérisées sont stockées
              directement sur ce poste. Pensez à exporter régulièrement un
              fichier de sauvegarde complet vers un disque externe ou un dossier
              sécurisé.
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadFullBackup}
                disabled={exportingBackup}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingBackup
                  ? 'Préparation de la sauvegarde...'
                  : 'Exporter sauvegarde complète (.json)'}
              </button>

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={mails.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter le registre en CSV (Excel)
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleChooseBackupFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Restaurer depuis une sauvegarde (.json)
              </button>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
              <Monitor className="w-4 h-4 text-blue-800" />
              <h2 className="text-base font-semibold text-slate-900">
                Application exécutable sur PC (.exe &amp; Bureau)
              </h2>
            </div>

            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <div>
                <p className="font-semibold text-slate-900">
                  1. Installation directe sur ce PC (sans compilation)
                </p>
                <p className="mt-1">
                  {isInstalled
                    ? 'L’application s’exécute déjà en mode fenêtre autonome sur votre poste.'
                    : 'Installez l’application directement depuis Chrome ou Microsoft Edge pour créer un raccourci sur le Bureau et le Menu Démarrer.'}
                </p>
                {!isInstalled && isInstallable && (
                  <button
                    type="button"
                    onClick={install}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Installer sur ce PC maintenant
                  </button>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3">
                <p className="font-semibold text-slate-900">
                  2. Générer un installeur Windows (.exe)
                </p>
                <p className="mt-1">
                  Le projet intègre la configuration Electron prête à compiler
                  un fichier d’installation Windows et une version portable dans
                  le dossier <span className="font-mono">dist-electron</span> :
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
                  <code className="font-mono text-[11px] text-slate-800 overflow-x-auto whitespace-nowrap">
                    {exeBuildCommand}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyExeCmd}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    {copiedCmd ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copier
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Administrative Settings Form */}
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-7 rounded-md border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Paramètres du Bureau d’Ordre
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ces informations apparaissent sur les bordereaux imprimables et
              dans les listes d’affectation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nom de l’organisme / établissement
              </label>
              <input
                type="text"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Intitulé du bureau
              </label>
              <input
                type="text"
                value={bureauLabel}
                onChange={(e) => setBureauLabel(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nom de l’agent responsable (journal d’audit)
            </label>
            <input
              type="text"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Services affectataires (un par ligne)
              </label>
              <textarea
                rows={7}
                value={servicesText}
                onChange={(e) => setServicesText(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catégories d’archivage (une par ligne)
              </label>
              <textarea
                rows={7}
                value={categoriesText}
                onChange={(e) => setCategoriesText(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings
                ? 'Enregistrement...'
                : 'Enregistrer les paramètres'}
            </button>
          </div>
        </form>
      </div>

      {/* Confirmation Modal for Backup Restore */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Restaurer une sauvegarde locale
            </h3>
            <p className="text-xs text-slate-600">
              Archive datée du{' '}
              <span className="font-mono">
                {pendingRestore.exportedAt.slice(0, 10)}
              </span>{' '}
              contenant <strong>{pendingRestore.mails.length}</strong>{' '}
              courrier(s) et{' '}
              <strong>{pendingRestore.attachments.length}</strong> document(s)
              numérisé(s).
            </p>

            <div className="space-y-2 text-xs">
              <label className="flex items-start gap-2 rounded border border-slate-200 p-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-slate-900 block">
                    Fusionner avec les données actuelles
                  </span>
                  <span className="text-slate-500">
                    Ajoute les courriers manquants et met à jour les fiches
                    existantes sans effacer le reste.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 rounded border border-slate-200 p-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-red-800 block">
                    Remplacer toute la base locale
                  </span>
                  <span className="text-slate-500">
                    Efface la base actuelle sur ce poste avant de restaurer
                    l’archive.
                  </span>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                disabled={restoring}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={restoring}
                className="rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
              >
                {restoring ? 'Restauration...' : 'Confirmer la restauration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
