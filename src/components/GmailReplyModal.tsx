import React, { useMemo, useState } from 'react';
import { AlertTriangle, Mail, Paperclip, Send, X } from 'lucide-react';
import { appendMailHistory } from '../lib/db';
import { formatFileSize, formatShortDate } from '../lib/format';
import { GmailAuthExpiredError, sendGmailReply } from '../lib/gmail';
import type {
  GmailMessageItem,
  MailRecord,
  ScannedAttachment,
  StaDepartment,
  WorkstationSettings,
} from '../types/mail';
import { GoogleSignInButton } from './GoogleSignInButton';

export type ReplyTarget =
  | {
      kind: 'mail_record';
      mail: MailRecord;
      attachments: ScannedAttachment[];
    }
  | {
      kind: 'gmail_message';
      message: GmailMessageItem;
    }
  | {
      kind: 'department_dispatch';
      mail: MailRecord;
      attachments: ScannedAttachment[];
      department: StaDepartment;
      mode: 'dispatch' | 'reminder';
    };

interface GmailReplyModalProps {
  target: ReplyTarget;
  settings: WorkstationSettings;
  accessToken: string | null;
  isLoggingIn: boolean;
  onLogin: () => void;
  onAuthExpired: () => void;
  onClose: () => void;
  onSent: (linkedMailUpdated?: MailRecord) => void;
}

export const GmailReplyModal: React.FC<GmailReplyModalProps> = ({
  target,
  settings,
  accessToken,
  isLoggingIn,
  onLogin,
  onAuthExpired,
  onClose,
  onSent,
}) => {
  const initialTo =
    target.kind === 'mail_record'
      ? target.mail.correspondentEmail ||
        target.mail.gmailContext?.fromEmail ||
        ''
      : target.kind === 'department_dispatch'
        ? target.department.email
        : target.message.fromEmail;

  const baseSubject =
    target.kind === 'mail_record'
      ? target.mail.gmailContext?.subject || target.mail.subject
      : target.kind === 'department_dispatch'
        ? target.mode === 'reminder'
          ? `[RAPPEL DÉLAI] ${target.mail.orderNumber} — ${target.mail.category} : ${target.mail.subject}`
          : `[AFFECTATION] ${target.mail.orderNumber} — ${target.mail.category} : ${target.mail.subject}`
        : target.message.subject;

  const initialSubject =
    target.kind === 'department_dispatch'
      ? baseSubject
      : baseSubject.toLowerCase().startsWith('re:')
        ? baseSubject
        : `Re: ${baseSubject}`;

  const orderTag =
    target.kind === 'mail_record' || target.kind === 'department_dispatch'
      ? target.mail.orderNumber
      : undefined;

  const threadId =
    target.kind === 'mail_record'
      ? target.mail.gmailContext?.threadId
      : target.kind === 'gmail_message'
        ? target.message.threadId
        : undefined;

  const inReplyTo =
    target.kind === 'mail_record'
      ? target.mail.gmailContext?.rfcMessageIdHeader
      : target.kind === 'gmail_message'
        ? target.message.rfcMessageIdHeader
        : undefined;

  const localAttachments =
    target.kind === 'mail_record' || target.kind === 'department_dispatch'
      ? target.attachments
      : [];

  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [bodyText, setBodyText] = useState(() => {
    if (target.kind === 'department_dispatch') {
      const m = target.mail;
      const dueStr = m.dueDate
        ? `Échéance de traitement : ${formatShortDate(m.dueDate)}.\n`
        : '';
      if (target.mode === 'reminder') {
        return `Bonjour ${target.department.headName || target.department.name},\n\nRappel concernant le courrier en attente de traitement ou d'accusé de réception :\n- N° d'ordre : ${m.orderNumber}\n- Désignation : ${m.category}\n- Objet : ${m.subject}\n- Expéditeur : ${m.correspondent}\n${dueStr}\nMerci de confirmer la réception et la prise en charge auprès du ${settings.bureauLabel}.\n\nCordialement,\n${settings.agentName}`;
      }
      return `Bonjour ${target.department.headName || target.department.name},\n\nUn nouveau courrier vient d'être affecté à votre département (${target.department.code} — ${target.department.name}) :\n- N° d'ordre : ${m.orderNumber}\n- Désignation : ${m.category}\n- Date de réception du transfert : ${formatShortDate(m.transferReceiptDate || m.registeredAt)}\n- Expéditeur : ${m.correspondent}\n- Objet : ${m.subject}\n${dueStr}\nMerci de confirmer l'accusé de réception.\n\nCordialement,\n${settings.bureauLabel}`;
    }

    return orderTag
      ? `Madame, Monsieur,\n\nNous accusons bonne réception de votre correspondance enregistrée sous le numéro d'ordre ${orderTag} (${settings.bureauLabel}).\n\nCordialement,\n${settings.bureauLabel}\n${settings.organizationName}`
      : `Madame, Monsieur,\n\nSuite à votre message,\n\nCordialement,\n${settings.bureauLabel}`;
  });
  const [selectedAttIds, setSelectedAttIds] = useState<Record<string, boolean>>(
    () => {
      if (target.kind === 'department_dispatch') {
        const defaults: Record<string, boolean> = {};
        for (const a of target.attachments) defaults[a.id] = true;
        return defaults;
      }
      return {};
    }
  );
  const [confirmStep, setConfirmStep] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const chosenAttachments = useMemo(
    () => localAttachments.filter((a) => selectedAttIds[a.id]),
    [localAttachments, selectedAttIds]
  );

  const applyTemplate = (kind: 'ack' | 'routed' | 'blank') => {
    const ref = orderTag ? `sous le numéro d'ordre ${orderTag}` : '';
    const srv =
      target.kind === 'mail_record' || target.kind === 'department_dispatch'
        ? target.mail.assignedService
        : '';
    if (kind === 'ack') {
      setBodyText(
        `Madame, Monsieur,\n\nNous accusons bonne réception de votre courrier enregistré ${ref}.\nIl est actuellement pris en charge par nos services.\n\nCordialement,\n${settings.bureauLabel}\n${settings.organizationName}`
      );
    } else if (kind === 'routed') {
      setBodyText(
        `Madame, Monsieur,\n\nVotre dossier enregistré ${ref} a été transmis pour traitement au département suivant : ${srv || 'Service compétent'}.\n\nCordialement,\n${settings.bureauLabel}\n${settings.organizationName}`
      );
    } else {
      setBodyText('');
    }
  };

  const handlePrepareSend = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!to.trim()) {
      setErrorMsg('Veuillez saisir une adresse courriel destinataire.');
      return;
    }
    if (!subject.trim() || !bodyText.trim()) {
      setErrorMsg("Veuillez renseigner l'objet et le contenu du message.");
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmedSend = async () => {
    if (!accessToken) return;
    setSending(true);
    setErrorMsg('');
    try {
      await sendGmailReply(accessToken, {
        to: to.trim(),
        subject: subject.trim(),
        bodyText,
        threadId,
        inReplyTo,
        attachments: chosenAttachments.map((a) => ({
          fileName: a.fileName,
          mimeType: a.mimeType,
          blob: a.blob,
        })),
      });

      let updatedMail: MailRecord | undefined;
      if (target.kind === 'mail_record') {
        const res = await appendMailHistory(
          target.mail.id,
          'Réponse envoyée par Gmail',
          `À : ${to.trim()} · ${chosenAttachments.length} pièce(s) jointe(s)`,
          settings.agentName
        );
        if (res) updatedMail = res;
      } else if (target.kind === 'department_dispatch') {
        const actionText =
          target.mode === 'reminder'
            ? 'Rappel délai envoyé au département (Gmail)'
            : 'Notification d’affectation envoyée (Gmail)';
        const res = await appendMailHistory(
          target.mail.id,
          actionText,
          `Département : ${target.department.name} (${to.trim()})`,
          settings.agentName
        );
        if (res) updatedMail = res;
      }

      onSent(updatedMail);
    } catch (err) {
      setConfirmStep(false);
      if (err instanceof GmailAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Échec de l'envoi via l'API Gmail."
        );
      }
    } finally {
      setSending(false);
    }
  };

  const modalTitle =
    target.kind === 'department_dispatch'
      ? target.mode === 'reminder'
        ? `Rappel par Gmail au département (${target.department.code})`
        : `Notification d’affectation par Gmail (${target.department.code})`
      : `Répondre par Gmail ${orderTag ? `(${orderTag})` : ''}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-800" />
            <h3 className="text-base font-semibold text-slate-900">
              {modalTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!accessToken ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm text-slate-600">
              Connectez votre compte Gmail pour envoyer ce message directement
              depuis l’application.
            </p>
            <div className="flex justify-center">
              <GoogleSignInButton
                onClick={onLogin}
                disabled={isLoggingIn}
                label={
                  isLoggingIn ? 'Connexion en cours...' : 'Sign in with Google'
                }
              />
            </div>
          </div>
        ) : confirmStep ? (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-4">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-950">
                <p className="font-semibold">
                  Confirmer l’envoi du courriel via votre compte Gmail ?
                </p>
                <p className="mt-1 text-xs text-amber-900">
                  Une fois expédié, ce message sera transmis au destinataire et
                  tracé dans l’historique du Bureau d’Ordre.
                </p>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div>
                <span className="text-slate-500">Destinataire : </span>
                <span className="font-mono font-medium text-slate-900">
                  {to}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Objet : </span>
                <span className="font-medium text-slate-900">{subject}</span>
              </div>
              <div>
                <span className="text-slate-500">Pièces jointes : </span>
                <span className="text-slate-800">
                  {chosenAttachments.length > 0
                    ? chosenAttachments.map((a) => a.fileName).join(', ')
                    : 'Aucune'}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmStep(false)}
                disabled={sending}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Modifier
              </button>
              <button
                type="button"
                onClick={handleConfirmedSend}
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {sending
                  ? 'Envoi en cours...'
                  : 'Confirmer et envoyer via Gmail'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePrepareSend} className="p-6 space-y-4">
            {target.kind !== 'department_dispatch' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Modèles rapides :</span>
                <button
                  type="button"
                  onClick={() => applyTemplate('ack')}
                  className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Accusé de réception
                </button>
                {target.kind === 'mail_record' && (
                  <button
                    type="button"
                    onClick={() => applyTemplate('routed')}
                    className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Avis d’orientation
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => applyTemplate('blank')}
                  className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Texte vierge
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                À (Destinataire)
              </label>
              <input
                type="email"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Objet
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Message
              </label>
              <textarea
                rows={7}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {localAttachments.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">
                  Joindre des documents numérisés du dossier :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {localAttachments.map((att) => (
                    <label
                      key={att.id}
                      className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={!!selectedAttIds[att.id]}
                        onChange={(e) =>
                          setSelectedAttIds((prev) => ({
                            ...prev,
                            [att.id]: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-blue-800"
                      />
                      <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate flex-1 text-slate-800">
                        {att.fileName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {formatFileSize(att.sizeBytes)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Vérifier avant envoi
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
