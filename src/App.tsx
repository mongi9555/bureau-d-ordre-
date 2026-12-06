import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Building2,
  FilePlus2,
  FolderArchive,
  HardDrive,
  Inbox,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AnalyticsDashboardView } from './components/AnalyticsDashboardView';
import { BackupSettingsView } from './components/BackupSettingsView';
import { DirectoryView } from './components/DirectoryView';
import { GmailInboxView } from './components/GmailInboxView';
import { GmailReplyModal, type ReplyTarget } from './components/GmailReplyModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { MailDetailModal } from './components/MailDetailModal';
import { MailRegistryView } from './components/MailRegistryView';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import {
  ScanWorkbench,
  type ScanDraftPrefill,
} from './components/ScanWorkbench';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STA_DEPARTMENTS,
  getSettings,
  getWorkstationStats,
  listDepartments,
  listMails,
} from './lib/db';
import {
  clearCachedAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './lib/firebaseAuth';
import { evaluateMailDeadline, formatFileSize, isClosedStatus } from './lib/format';
import type {
  GmailMessageItem,
  MailRecord,
  ScannedAttachment,
  StaDepartment,
  WorkstationSettings,
} from './types/mail';

type ActiveView =
  | 'dashboard'
  | 'registry'
  | 'scan'
  | 'gmail'
  | 'directory'
  | 'backup';

const VIEW_TITLES: Record<ActiveView, string> = {
  dashboard: 'Tableau de bord & Délais',
  registry: 'Registre & Suivi des courriers',
  scan: 'Archiver un document numérisé',
  gmail: 'Boîte Gmail connectée',
  directory: 'Annuaire électronique STA',
  backup: 'Sauvegarde & Paramètres',
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('registry');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [mails, setMails] = useState<MailRecord[]>([]);
  const [departments, setDepartments] = useState<StaDepartment[]>(
    DEFAULT_STA_DEPARTMENTS
  );
  const [loadingMails, setLoadingMails] = useState(true);
  const [settings, setSettings] =
    useState<WorkstationSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState({
    totalMails: 0,
    totalAttachments: 0,
    totalBytes: 0,
  });

  const [selectedMail, setSelectedMail] = useState<MailRecord | null>(null);
  const [scanPrefill, setScanPrefill] = useState<ScanDraftPrefill | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 4500);
  }, []);

  const refreshLocalDatabase = useCallback(async () => {
    setLoadingMails(true);
    try {
      const [allMails, loadedSettings, loadedDepts, nextStats] =
        await Promise.all([
          listMails(),
          getSettings(),
          listDepartments(),
          getWorkstationStats(),
        ]);
      setMails(allMails);
      setSettings(loadedSettings);
      setDepartments(loadedDepts);
      setStats(nextStats);
    } finally {
      setLoadingMails(false);
    }
  }, []);

  useEffect(() => {
    refreshLocalDatabase();
  }, [refreshLocalDatabase]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
      },
      () => {
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const reminderCount = useMemo(
    () =>
      mails.filter(
        (m) =>
          !isClosedStatus(m.status) && evaluateMailDeadline(m).level !== 'ok'
      ).length,
    [mails]
  );

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError('');
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      showToast(`Compte Gmail connecté : ${result.user.email ?? ''}`);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Connexion Google interrompue ou refusée.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutGoogle();
    setUser(null);
    setAccessToken(null);
    showToast('Session Gmail déconnectée.');
  };

  const handleAuthExpired = useCallback(() => {
    clearCachedAccessToken();
    setAccessToken(null);
    setAuthError('Votre session Gmail a expiré. Veuillez vous reconnecter.');
  }, []);

  const handleMailCreated = async (created: MailRecord) => {
    await refreshLocalDatabase();
    setActiveView('registry');
    setSelectedMail(created);
    showToast(
      `Courrier ${created.orderNumber} enregistré et archivé localement.`
    );
  };

  const handleMailUpdated = async (updated: MailRecord) => {
    setMails((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    setSelectedMail((prev) => (prev?.id === updated.id ? updated : prev));
    const nextStats = await getWorkstationStats();
    setStats(nextStats);
  };

  const handleMailDeleted = async (_mailId: string) => {
    setSelectedMail(null);
    await refreshLocalDatabase();
    showToast('Courrier supprimé de la base locale.');
  };

  const handleOpenImportFromGmail = (draft: ScanDraftPrefill) => {
    setScanPrefill(draft);
    setActiveView('scan');
  };

  const handleOpenReplyFromMail = (
    mail: MailRecord,
    attachments: ScannedAttachment[]
  ) => {
    setReplyTarget({ kind: 'mail_record', mail, attachments });
  };

  const handleNotifyDepartment = (
    mail: MailRecord,
    attachments: ScannedAttachment[],
    department: StaDepartment,
    mode: 'dispatch' | 'reminder'
  ) => {
    setReplyTarget({
      kind: 'department_dispatch',
      mail,
      attachments,
      department,
      mode,
    });
  };

  const handleOpenReplyFromGmail = (message: GmailMessageItem) => {
    setReplyTarget({ kind: 'gmail_message', message });
  };

  const navItems: Array<{
    id: ActiveView;
    label: string;
    icon: React.ReactNode;
    counter?: number;
  }> = [
    {
      id: 'dashboard',
      label: 'Tableau de bord',
      icon: <BarChart3 className="w-4 h-4" />,
      counter: reminderCount > 0 ? reminderCount : undefined,
    },
    {
      id: 'registry',
      label: 'Registre des courriers',
      icon: <FolderArchive className="w-4 h-4" />,
    },
    {
      id: 'scan',
      label: 'Archiver un scan',
      icon: <FilePlus2 className="w-4 h-4" />,
    },
    {
      id: 'gmail',
      label: 'Boîte Gmail',
      icon: <Inbox className="w-4 h-4" />,
    },
    {
      id: 'directory',
      label: 'Annuaire STA',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'backup',
      label: 'Sauvegarde & Paramètres',
      icon: <HardDrive className="w-4 h-4" />,
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Brand Zone */}
        <div className="h-16 flex items-center px-5 border-b border-slate-200">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Bureau d’Ordre
          </span>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'scan' && activeView !== 'scan') {
                    setScanPrefill(null);
                  }
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className={active ? 'text-blue-800' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.counter !== undefined && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                    {item.counter}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quiet Workstation Info */}
        <div className="mx-3 mt-4 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs space-y-1">
          <div className="font-medium text-slate-900 truncate">
            {settings.bureauLabel}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {settings.organizationName} · {departments.length} départements
          </div>
          <div className="pt-1.5 font-mono tabular-nums text-[11px] text-slate-600">
            {stats.totalMails} courriers · {formatFileSize(stats.totalBytes)}
          </div>
        </div>
      </div>

      {/* Gmail Account Block */}
      <div className="border-t border-slate-200 p-4 space-y-2.5">
        <div className="text-[11px] font-medium text-slate-500">
          Compte Gmail lié
        </div>
        {accessToken && user ? (
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-900 truncate">
              {user.displayName || 'Compte connecté'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">
              {user.email}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Déconnecter Gmail
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="w-full flex justify-start">
              <GoogleSignInButton
                onClick={handleGoogleLogin}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Connexion...' : 'Sign in with Google'}
              />
            </div>
            {authError && (
              <p className="text-[11px] text-red-700 leading-snug">
                {authError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-white">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 bg-white h-full border-r border-slate-200">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Fermer le menu"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb — Actions */}
        <header className="no-print sticky top-0 z-30 h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Ouvrir la navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {settings.bureauLabel}
              </span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            {activeView !== 'scan' && (
              <button
                type="button"
                onClick={() => {
                  setScanPrefill(null);
                  setActiveView('scan');
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Nouveau courrier
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="no-print flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'dashboard' && (
            <AnalyticsDashboardView
              mails={mails}
              departments={departments}
              onSelectMail={(mail) => setSelectedMail(mail)}
              onNewScan={() => {
                setScanPrefill(null);
                setActiveView('scan');
              }}
            />
          )}

          {activeView === 'registry' && (
            <MailRegistryView
              mails={mails}
              loading={loadingMails}
              settings={settings}
              departments={departments}
              onSelectMail={(mail) => setSelectedMail(mail)}
              onNewScan={() => {
                setScanPrefill(null);
                setActiveView('scan');
              }}
              onOpenGmail={() => setActiveView('gmail')}
            />
          )}

          {activeView === 'scan' && (
            <ScanWorkbench
              settings={settings}
              departments={departments}
              prefill={scanPrefill}
              onClearPrefill={() => setScanPrefill(null)}
              onCreated={handleMailCreated}
              onCancel={() => {
                setScanPrefill(null);
                setActiveView('registry');
              }}
            />
          )}

          {activeView === 'gmail' && (
            <GmailInboxView
              accessToken={accessToken}
              userEmail={user?.email ?? null}
              isLoggingIn={isLoggingIn}
              onLogin={handleGoogleLogin}
              onAuthExpired={handleAuthExpired}
              registeredMails={mails}
              onImportToWorkbench={handleOpenImportFromGmail}
              onReplyToGmailMessage={handleOpenReplyFromGmail}
              onSelectRegisteredMail={(mail) => {
                setActiveView('registry');
                setSelectedMail(mail);
              }}
            />
          )}

          {activeView === 'directory' && (
            <DirectoryView
              departments={departments}
              mails={mails}
              onDepartmentsChanged={(next) => {
                setDepartments(next);
                showToast('Annuaire STA mis à jour.');
              }}
            />
          )}

          {activeView === 'backup' && (
            <BackupSettingsView
              settings={settings}
              mails={mails}
              stats={stats}
              onSettingsSaved={(next) => setSettings(next)}
              onRestored={refreshLocalDatabase}
            />
          )}
        </main>
      </div>

      {/* Mail Detail & Printable Bordereau Modal */}
      {selectedMail && (
        <MailDetailModal
          mail={selectedMail}
          settings={settings}
          departments={departments}
          onClose={() => setSelectedMail(null)}
          onUpdated={handleMailUpdated}
          onDeleted={handleMailDeleted}
          onOpenReply={handleOpenReplyFromMail}
          onNotifyDepartment={handleNotifyDepartment}
        />
      )}

      {/* Gmail Reply / Department Dispatch Modal */}
      {replyTarget && (
        <GmailReplyModal
          target={replyTarget}
          settings={settings}
          accessToken={accessToken}
          isLoggingIn={isLoggingIn}
          onLogin={handleGoogleLogin}
          onAuthExpired={handleAuthExpired}
          onClose={() => setReplyTarget(null)}
          onSent={(updatedMail) => {
            setReplyTarget(null);
            if (updatedMail) {
              handleMailUpdated(updatedMail);
            }
            showToast('Message envoyé via Gmail avec succès.');
          }}
        />
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="no-print fixed bottom-4 right-4 z-50 rounded-md border border-slate-800 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Offline PWA Banner */}
      <OfflineIndicator />
    </div>
  );
}
