import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderInput,
  Inbox,
  Paperclip,
  RefreshCw,
  Reply,
  Search,
} from 'lucide-react';
import { formatDateTime, formatFileSize } from '../lib/format';
import {
  downloadGmailAttachment,
  fetchGmailMessages,
  GmailAuthExpiredError,
} from '../lib/gmail';
import type { GmailMessageItem, MailRecord } from '../types/mail';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { ScanDraftPrefill } from './ScanWorkbench';

interface GmailInboxViewProps {
  accessToken: string | null;
  userEmail: string | null;
  isLoggingIn: boolean;
  onLogin: () => void;
  onAuthExpired: () => void;
  registeredMails: MailRecord[];
  onImportToWorkbench: (draft: ScanDraftPrefill) => void;
  onReplyToGmailMessage: (msg: GmailMessageItem) => void;
  onSelectRegisteredMail: (mail: MailRecord) => void;
}

export const GmailInboxView: React.FC<GmailInboxViewProps> = ({
  accessToken,
  userEmail,
  isLoggingIn,
  onLogin,
  onAuthExpired,
  registeredMails,
  onImportToWorkbench,
  onReplyToGmailMessage,
  onSelectRegisteredMail,
}) => {
  const [messages, setMessages] = useState<GmailMessageItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [selectedId, setSelectedId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState<
    Record<string, boolean>
  >({});

  const registeredByMessageId = useMemo(() => {
    const map = new Map<string, MailRecord>();
    for (const m of registeredMails) {
      if (m.gmailContext?.messageId) {
        map.set(m.gmailContext.messageId, m);
      }
    }
    return map;
  }, [registeredMails]);

  const loadMessages = useCallback(
    async (query: string, append = false, pageToken?: string) => {
      if (!accessToken) return;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorMsg('');
      try {
        const res = await fetchGmailMessages(accessToken, {
          query,
          maxResults: 20,
          pageToken,
        });
        setMessages((prev) =>
          append ? [...prev, ...res.messages] : res.messages
        );
        setNextPageToken(res.nextPageToken);
        if (!append && res.messages.length > 0) {
          setSelectedId(res.messages[0].id);
        }
      } catch (err) {
        if (err instanceof GmailAuthExpiredError) {
          onAuthExpired();
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Impossible de charger les messages Gmail.'
          );
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [accessToken, onAuthExpired]
  );

  useEffect(() => {
    if (accessToken) {
      loadMessages(activeQuery, false);
    } else {
      setMessages([]);
      setSelectedId('');
    }
  }, [accessToken, activeQuery, loadMessages]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedId) ?? messages[0] ?? null,
    [messages, selectedId]
  );

  useEffect(() => {
    if (selectedMessage) {
      const defaults: Record<string, boolean> = {};
      for (const att of selectedMessage.attachments) {
        defaults[att.attachmentId] = true;
      }
      setSelectedAttachmentIds(defaults);
    }
  }, [selectedMessage?.id]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput);
  };

  const handleImport = async () => {
    if (!selectedMessage || !accessToken) return;
    setImporting(true);
    setErrorMsg('');
    try {
      const chosenAttachments = selectedMessage.attachments.filter(
        (att) => selectedAttachmentIds[att.attachmentId]
      );
      const downloadedFiles = await Promise.all(
        chosenAttachments.map(async (att) => {
          const file = await downloadGmailAttachment(
            accessToken,
            selectedMessage.id,
            att
          );
          return { file, source: 'gmail_pj' as const };
        })
      );

      const dateStr = selectedMessage.isoDate.slice(0, 10);
      onImportToWorkbench({
        direction: 'arrivee',
        subject: selectedMessage.subject,
        correspondent: selectedMessage.fromName || selectedMessage.fromEmail,
        correspondentEmail: selectedMessage.fromEmail,
        mailDate: dateStr,
        notes: selectedMessage.bodyText.slice(0, 1200),
        gmailContext: {
          messageId: selectedMessage.id,
          threadId: selectedMessage.threadId,
          fromEmail: selectedMessage.fromEmail,
          fromName: selectedMessage.fromName,
          subject: selectedMessage.subject,
          receivedAt: selectedMessage.isoDate,
          snippet: selectedMessage.snippet,
          bodyText: selectedMessage.bodyText,
          rfcMessageIdHeader: selectedMessage.rfcMessageIdHeader,
        },
        files: downloadedFiles,
      });
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Erreur lors de l'importation des pièces jointes Gmail."
        );
      }
    } finally {
      setImporting(false);
    }
  };

  if (!accessToken) {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-10 text-center max-w-xl mx-auto mt-6">
        <Inbox className="w-10 h-10 text-blue-800 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900">
          Connecter votre boîte Gmail au Bureau d’Ordre
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Consultez vos courriels reçus, importez directement les pièces jointes
          numérisées dans votre base locale et envoyez des réponses depuis le
          registre administratif.
        </p>
        <div className="mt-6 flex justify-center">
          <GoogleSignInButton
            onClick={onLogin}
            disabled={isLoggingIn}
            label={
              isLoggingIn ? 'Connexion en cours...' : 'Sign in with Google'
            }
          />
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Vos documents archivés restent stockés localement sur ce poste de
          travail.
        </p>
      </div>
    );
  }

  const linkedMail = selectedMessage
    ? registeredByMessageId.get(selectedMessage.id)
    : undefined;

  return (
    <div className="space-y-4">
      {/* Search & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2 flex-1 max-w-lg"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Rechercher dans Gmail (ex : has:attachment, facture, from:...)"
              className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Rechercher
          </button>
        </form>

        <div className="flex items-center gap-3 text-xs text-slate-600">
          {userEmail && (
            <span className="font-mono text-slate-700">{userEmail}</span>
          )}
          <button
            type="button"
            onClick={() => loadMessages(activeQuery, false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            Actualiser
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Two-Column Inbox & Message Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Message List */}
        <div className="lg:col-span-5 rounded-md border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
            Boîte de réception ({messages.length})
          </div>

          {loading ? (
            <div className="divide-y divide-slate-200">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2 animate-pulse">
                  <div className="h-3.5 w-36 rounded bg-slate-200" />
                  <div className="h-3.5 w-56 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucun message trouvé pour cette requête.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {messages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                const registered = registeredByMessageId.get(msg.id);
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedId(msg.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {msg.fromName || msg.fromEmail}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                        {formatDateTime(msg.isoDate).slice(0, 10)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-800 truncate">
                      {msg.subject}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{msg.snippet}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        {msg.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-slate-600">
                            <Paperclip className="w-3 h-3" />
                            {msg.attachments.length}
                          </span>
                        )}
                        {registered && (
                          <span className="font-mono font-semibold text-emerald-700">
                            {registered.orderNumber}
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}

              {nextPageToken && (
                <div className="p-3 text-center bg-slate-50">
                  <button
                    type="button"
                    onClick={() =>
                      loadMessages(activeQuery, true, nextPageToken)
                    }
                    disabled={loadingMore}
                    className="text-xs font-medium text-blue-800 hover:underline cursor-pointer disabled:opacity-60"
                  >
                    {loadingMore
                      ? 'Chargement...'
                      : 'Charger les messages suivants'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Message Inspector */}
        <div className="lg:col-span-7 rounded-md border border-slate-200 bg-white">
          {!selectedMessage ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Sélectionnez un courriel pour afficher son contenu et ses pièces
              jointes.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              <div className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {selectedMessage.subject}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">
                        {selectedMessage.fromName}
                      </span>
                      <span className="font-mono text-slate-500">
                        &lt;{selectedMessage.fromEmail}&gt;
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateTime(selectedMessage.isoDate)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onReplyToGmailMessage(selectedMessage)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      Répondre
                    </button>

                    {linkedMail ? (
                      <button
                        type="button"
                        onClick={() => onSelectRegisteredMail(linkedMail)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Archivé ({linkedMail.orderNumber})
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleImport}
                        disabled={importing}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                        {importing
                          ? 'Téléchargement...'
                          : 'Enregistrer au Bureau d’Ordre'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Attachments selector */}
              {selectedMessage.attachments.length > 0 && (
                <div className="bg-slate-50 px-5 py-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Pièces jointes détectées ({selectedMessage.attachments.length}
                    ) — sélectionnez celles à archiver localement :
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedMessage.attachments.map((att) => (
                      <label
                        key={att.attachmentId}
                        className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-xs cursor-pointer hover:border-slate-300"
                      >
                        <input
                          type="checkbox"
                          checked={!!selectedAttachmentIds[att.attachmentId]}
                          onChange={(e) =>
                            setSelectedAttachmentIds((prev) => ({
                              ...prev,
                              [att.attachmentId]: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 text-blue-800 focus:ring-blue-700"
                        />
                        <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate font-medium text-slate-800 flex-1">
                          {att.filename}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                          {formatFileSize(att.size)}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Body */}
              <div className="p-5">
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 leading-relaxed max-h-[380px] overflow-y-auto">
                  {selectedMessage.bodyText || '(Message sans contenu texte)'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
