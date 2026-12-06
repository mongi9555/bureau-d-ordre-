import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  Mail,
  Printer,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  addAttachmentsToMail,
  deleteMailRecord,
  getAttachmentsForMail,
  recordCircuitTransition,
  removeAttachmentFromMail,
  updateMailRecord,
} from '../lib/db';
import {
  DIRECTION_LABELS,
  evaluateMailDeadline,
  formatDateTime,
  formatShortDate,
  isClosedStatus,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../lib/format';
import type {
  MailPriority,
  MailRecord,
  ScannedAttachment,
  StaDepartment,
  WorkstationSettings,
} from '../types/mail';
import { DocumentViewer } from './DocumentViewer';

interface MailDetailModalProps {
  mail: MailRecord;
  settings: WorkstationSettings;
  departments: StaDepartment[];
  onClose: () => void;
  onUpdated: (updated: MailRecord) => void;
  onDeleted: (mailId: string) => void;
  onOpenReply: (mail: MailRecord, attachments: ScannedAttachment[]) => void;
  onNotifyDepartment: (
    mail: MailRecord,
    attachments: ScannedAttachment[],
    department: StaDepartment,
    mode: 'dispatch' | 'reminder'
  ) => void;
}

export const MailDetailModal: React.FC<MailDetailModalProps> = ({
  mail,
  settings,
  departments,
  onClose,
  onUpdated,
  onDeleted,
  onOpenReply,
  onNotifyDepartment,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<ScannedAttachment[]>([]);
  const [loadingAtt, setLoadingAtt] = useState(true);

  const [priority, setPriority] = useState<MailPriority>(mail.priority);
  const [dueDate, setDueDate] = useState<string>(mail.dueDate ?? '');
  const [notes, setNotes] = useState<string>(mail.notes ?? '');
  const [saving, setSaving] = useState(false);

  const [targetDeptId, setTargetDeptId] = useState<string>(() => {
    const match = departments.find(
      (d) => d.id === mail.assignedDepartmentId || d.name === mail.assignedService
    );
    return match?.id ?? departments[0]?.id ?? '';
  });
  const [circuitPersonName, setCircuitPersonName] = useState<string>('');
  const [circuitNote, setCircuitNote] = useState<string>('');
  const [circuitActionBusy, setCircuitActionBusy] = useState(false);

  const [confirmDeleteMail, setConfirmDeleteMail] = useState(false);
  const [confirmDeleteAttId, setConfirmDeleteAttId] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<string>('');

  const linkedDept = useMemo(
    () =>
      departments.find(
        (d) =>
          d.id === mail.assignedDepartmentId || d.name === mail.assignedService
      ) ?? null,
    [departments, mail.assignedDepartmentId, mail.assignedService]
  );

  const deadlineAlert = useMemo(() => evaluateMailDeadline(mail), [mail]);

  useEffect(() => {
    let active = true;
    setLoadingAtt(true);
    getAttachmentsForMail(mail.id).then((list) => {
      if (active) {
        setAttachments(list);
        setLoadingAtt(false);
      }
    });
    return () => {
      active = false;
    };
  }, [mail.id]);

  useEffect(() => {
    setPriority(mail.priority);
    setDueDate(mail.dueDate ?? '');
    setNotes(mail.notes ?? '');
    const match = departments.find(
      (d) => d.id === mail.assignedDepartmentId || d.name === mail.assignedService
    );
    if (match) setTargetDeptId(match.id);
    if (match?.headName) setCircuitPersonName(match.headName);
  }, [mail, departments]);

  const handleSaveMetadata = async () => {
    setSaving(true);
    setFeedback('');
    try {
      const updated = await updateMailRecord(
        mail.id,
        { priority, dueDate: dueDate || undefined, notes },
        'Mise à jour des informations de suivi',
        `Priorité : ${PRIORITY_LABELS[priority]}${dueDate ? ` · Échéance : ${formatShortDate(dueDate)}` : ''}`,
        settings.agentName
      );
      if (updated) {
        onUpdated(updated);
        setFeedback('Informations enregistrées en base locale.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCircuitStep = async (
    kind: 'dispatch' | 'acknowledge' | 'validate' | 'archive'
  ) => {
    setCircuitActionBusy(true);
    setFeedback('');
    try {
      const chosenDept = departments.find((d) => d.id === targetDeptId);
      const updated = await recordCircuitTransition(mail.id, kind, {
        actor: settings.agentName,
        departmentName: chosenDept?.name ?? mail.assignedService,
        departmentId: chosenDept?.id ?? mail.assignedDepartmentId,
        personName: circuitPersonName || linkedDept?.headName || settings.agentName,
        note: circuitNote,
      });
      if (updated) {
        onUpdated(updated);
        setCircuitNote('');
        setFeedback(`Étape enregistrée : ${STATUS_LABELS[updated.status]}`);
      }
    } finally {
      setCircuitActionBusy(false);
    }
  };

  const handleAddFiles = async (fileList: FileList) => {
    const files = Array.from(fileList).map((f) => ({
      file: f,
      fileName: f.name,
      mimeType: f.type || 'application/octet-stream',
      source: 'scan_local' as const,
    }));
    const updated = await addAttachmentsToMail(
      mail.id,
      files,
      settings.agentName
    );
    if (updated) {
      const list = await getAttachmentsForMail(mail.id);
      setAttachments(list);
      onUpdated(updated);
    }
  };

  const handleConfirmRemoveAttachment = async () => {
    if (!confirmDeleteAttId) return;
    const updated = await removeAttachmentFromMail(
      mail.id,
      confirmDeleteAttId,
      settings.agentName
    );
    setConfirmDeleteAttId(null);
    if (updated) {
      const list = await getAttachmentsForMail(mail.id);
      setAttachments(list);
      onUpdated(updated);
    }
  };

  const handleConfirmDeleteMail = async () => {
    await deleteMailRecord(mail.id);
    onDeleted(mail.id);
  };

  const circuitSteps = [
    {
      label: 'Enregistré',
      date: mail.registeredAt,
      by: settings.bureauLabel,
      done: true,
    },
    {
      label: 'Transmis',
      date: mail.circuit?.dispatchedAt,
      by: mail.assignedService,
      done: Boolean(mail.circuit?.dispatchedAt || mail.status !== 'enregistre'),
    },
    {
      label: 'Accusé reçu',
      date: mail.circuit?.acknowledgedAt,
      by: mail.circuit?.acknowledgedBy,
      done: Boolean(mail.circuit?.acknowledgedAt),
    },
    {
      label: 'Validé',
      date: mail.circuit?.validatedAt,
      by: mail.circuit?.validatedBy,
      done: Boolean(
        mail.circuit?.validatedAt ||
          mail.status === 'traite' ||
          mail.status === 'valide' ||
          mail.status === 'archive'
      ),
    },
    {
      label: 'Archivé',
      date: mail.circuit?.archivedAt,
      by: mail.circuit?.archivedBy,
      done: mail.status === 'archive',
    },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
      <div className="w-full max-w-6xl rounded-lg border border-slate-200 bg-white shadow-xl flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-semibold text-blue-800">
                {mail.orderNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-800">
                {mail.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{DIRECTION_LABELS[mail.direction]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Transfert reçu le{' '}
                {formatShortDate(mail.transferReceiptDate || mail.registeredAt)}
              </span>
              {!isClosedStatus(mail.status) && deadlineAlert.level !== 'ok' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      deadlineAlert.level === 'overdue'
                        ? 'font-semibold text-red-700'
                        : 'font-semibold text-amber-700'
                    }
                  >
                    {deadlineAlert.label}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 truncate">
              {mail.subject}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {linkedDept?.email && !isClosedStatus(mail.status) && (
              <button
                type="button"
                onClick={() =>
                  onNotifyDepartment(
                    mail,
                    attachments,
                    linkedDept,
                    deadlineAlert.level === 'ok' ? 'dispatch' : 'reminder'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                <BellRing className="w-3.5 h-3.5" />
                {deadlineAlert.level === 'ok'
                  ? `Notifier ${linkedDept.code}`
                  : `Relancer ${linkedDept.code}`}
              </button>
            )}
            {(mail.correspondentEmail || mail.gmailContext) && (
              <button
                type="button"
                onClick={() => onOpenReply(mail, attachments)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                Répondre (Gmail)
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Bordereau
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteMail(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Supprimer
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Bordereau */}
        <div className="hidden print-only p-8 space-y-6">
          <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-start">
            <div>
              <div className="text-sm font-semibold uppercase tracking-wide">
                {settings.organizationName}
              </div>
              <div className="text-lg font-bold">{settings.bureauLabel}</div>
            </div>
            <div className="text-right">
              <div className="text-xs">Fiche de transfert &amp; Récépissé</div>
              <div className="font-mono text-xl font-bold">
                {mail.orderNumber}
              </div>
            </div>
          </div>
          <table className="w-full text-sm border-collapse">
            <tbody>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left w-56 font-semibold">
                  Désignation &amp; Sens :
                </th>
                <td className="py-2">
                  {mail.category} — {DIRECTION_LABELS[mail.direction]}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">
                  Date réception transfert :
                </th>
                <td className="py-2 font-mono">
                  {formatShortDate(mail.transferReceiptDate || mail.registeredAt)}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">
                  Correspondant :
                </th>
                <td className="py-2">
                  {mail.correspondent}{' '}
                  {mail.correspondentEmail ? `(${mail.correspondentEmail})` : ''}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">Objet :</th>
                <td className="py-2">{mail.subject}</td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">
                  Département affectataire :
                </th>
                <td className="py-2">{mail.assignedService}</td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">
                  Accusé de réception :
                </th>
                <td className="py-2">
                  {mail.circuit?.acknowledgedAt
                    ? `${formatDateTime(mail.circuit.acknowledgedAt)} — ${mail.circuit.acknowledgedBy ?? ''}`
                    : 'Signature / Date département : ______________________'}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">Validation :</th>
                <td className="py-2">
                  {mail.circuit?.validatedAt
                    ? `${formatDateTime(mail.circuit.validatedAt)} — ${mail.circuit.validatedBy ?? ''}`
                    : 'Visa responsable : ______________________'}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <th className="py-2 text-left font-semibold">
                  Pièces numérisées :
                </th>
                <td className="py-2">
                  {attachments.length > 0
                    ? attachments.map((a) => a.fileName).join(', ')
                    : 'Aucune pièce jointe'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Circuit Stepper Strip */}
        <div className="no-print border-b border-slate-200 bg-slate-50 px-6 py-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {circuitSteps.map((step, idx) => (
              <div
                key={step.label}
                className="flex items-start gap-2 text-xs"
              >
                <div
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                    step.done
                      ? 'bg-blue-800 text-white'
                      : 'border border-slate-300 bg-white text-slate-400'
                  }`}
                >
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <div
                    className={`font-semibold ${
                      step.done ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {step.label}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate font-mono tabular-nums">
                    {step.date ? formatDateTime(step.date) : 'En attente'}
                  </div>
                  {step.by && (
                    <div className="text-[11px] text-slate-600 truncate">
                      {step.by}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Split Body */}
        <div className="no-print flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Document Viewer */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Documents numérisés archivés ({attachments.length})
              </h3>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,image/png,image/jpeg,image/webp,image/tiff"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleAddFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Ajouter un scan
                </button>
              </div>
            </div>

            {loadingAtt ? (
              <div className="h-[480px] rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500">
                Chargement des archives locales...
              </div>
            ) : (
              <DocumentViewer
                documents={attachments}
                onRemove={(id) => setConfirmDeleteAttId(id)}
                emptyLabel="Aucune pièce numérisée attachée à ce courrier."
                heightClass="h-[480px]"
              />
            )}
          </div>

          {/* Right: Circuit Actions, Metadata & Full Traceability History */}
          <div className="lg:col-span-5 space-y-5">
            {/* Circuit Actions Panel */}
            <div className="rounded-md border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Circuit du courrier : Transfert, Accusé &amp; Validation
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Département STA concerné
                  </label>
                  <select
                    value={targetDeptId}
                    onChange={(e) => {
                      setTargetDeptId(e.target.value);
                      const d = departments.find(
                        (item) => item.id === e.target.value
                      );
                      if (d?.headName) setCircuitPersonName(d.headName);
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.code}] {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nom du réceptionnaire / valideur
                  </label>
                  <input
                    type="text"
                    value={circuitPersonName}
                    onChange={(e) => setCircuitPersonName(e.target.value)}
                    placeholder="Nom de l'intervenant"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <input
                type="text"
                value={circuitNote}
                onChange={(e) => setCircuitNote(e.target.value)}
                placeholder="Observation pour l'opération (optionnel)..."
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={circuitActionBusy}
                  onClick={() => handleCircuitStep('dispatch')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-blue-700" />
                  Transférer / Affecter
                </button>

                <button
                  type="button"
                  disabled={circuitActionBusy}
                  onClick={() => handleCircuitStep('acknowledge')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-blue-800" />
                  Accusé réception
                </button>

                <button
                  type="button"
                  disabled={circuitActionBusy}
                  onClick={() => handleCircuitStep('validate')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  Valider traitement
                </button>

                <button
                  type="button"
                  disabled={circuitActionBusy}
                  onClick={() => handleCircuitStep('archive')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archiver dossier
                </button>
              </div>
            </div>

            {/* Metadata Summary & Deadline Update */}
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Correspondant</span>
                <span className="font-medium text-slate-900 text-right">
                  {mail.correspondent}
                </span>
              </div>
              {mail.correspondentEmail && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Courriel</span>
                  <span className="font-mono text-slate-800 text-right">
                    {mail.correspondentEmail}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Date du courrier</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatShortDate(mail.mailDate)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  Date réception transfert
                </span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatShortDate(
                    mail.transferReceiptDate || mail.registeredAt
                  )}
                </span>
              </div>
              {mail.externalRef && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Réf. externe</span>
                  <span className="font-mono text-slate-900">
                    {mail.externalRef}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Priorité
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as MailPriority)
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  >
                    {(Object.keys(PRIORITY_LABELS) as MailPriority[]).map(
                      (pr) => (
                        <option key={pr} value={pr}>
                          {PRIORITY_LABELS[pr]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Échéance (Délai)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observations internes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              {feedback && (
                <p className="text-xs font-medium text-emerald-700">
                  {feedback}
                </p>
              )}

              <button
                type="button"
                onClick={handleSaveMetadata}
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Enregistrement...' : 'Enregistrer échéance / notes'}
              </button>
            </div>

            {/* Chronological Audit Trail */}
            <div className="border-t border-slate-200 pt-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-2.5">
                Journal de traçabilité (Transferts &amp; Archivage)
              </h3>
              <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                {mail.history.map((entry) => (
                  <div
                    key={entry.id}
                    className="border-b border-slate-100 pb-2 last:border-b-0 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {entry.action}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        {formatDateTime(entry.timestamp)}
                      </span>
                    </div>
                    {entry.details && (
                      <div className="text-slate-600 mt-0.5">
                        {entry.details}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Par {entry.actor}
                      {entry.department ? ` · ${entry.department}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog: Delete Mail */}
      {confirmDeleteMail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Confirmer la suppression définitive
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Voulez-vous vraiment supprimer le courrier{' '}
              <strong className="font-mono">{mail.orderNumber}</strong> («{' '}
              {mail.subject} ») ainsi que ses{' '}
              <strong>{attachments.length}</strong> pièce(s) numérisée(s) ?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteMail(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMail}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog: Delete Attachment */}
      {confirmDeleteAttId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Supprimer ce document numérisé ?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Le fichier sera supprimé de la base locale pour le dossier{' '}
              <span className="font-mono">{mail.orderNumber}</span>.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAttId(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveAttachment}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
