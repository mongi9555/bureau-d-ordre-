import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FilePlus2, Mail, UploadCloud } from 'lucide-react';
import {
  createMailRecord,
  peekNextOrderNumber,
} from '../lib/db';
import {
  addDaysToInputDate,
  DIRECTION_LABELS,
  todayInputDate,
} from '../lib/format';
import type {
  GmailContext,
  MailDirection,
  MailPriority,
  MailRecord,
  StaDepartment,
  WorkstationSettings,
} from '../types/mail';
import { DocumentViewer, type ViewableDocument } from './DocumentViewer';

export interface ScanDraftPrefill {
  direction?: MailDirection;
  subject?: string;
  correspondent?: string;
  correspondentEmail?: string;
  mailDate?: string;
  notes?: string;
  gmailContext?: GmailContext;
  files?: Array<{
    file: File;
    source: 'scan_local' | 'gmail_pj';
  }>;
}

interface ScanWorkbenchProps {
  settings: WorkstationSettings;
  departments: StaDepartment[];
  prefill?: ScanDraftPrefill | null;
  onClearPrefill?: () => void;
  onCreated: (mail: MailRecord) => void;
  onCancel: () => void;
}

interface QueuedFile extends ViewableDocument {
  file: File;
  source: 'scan_local' | 'gmail_pj';
}

export const ScanWorkbench: React.FC<ScanWorkbenchProps> = ({
  settings,
  departments,
  prefill,
  onClearPrefill,
  onCreated,
  onCancel,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [direction, setDirection] = useState<MailDirection>(
    prefill?.direction ?? 'arrivee'
  );
  const [priority, setPriority] = useState<MailPriority>('normale');
  const [nextOrderPreview, setNextOrderPreview] =
    useState<string>('ARR-2026-0001');
  const [mailDate, setMailDate] = useState<string>(
    prefill?.mailDate ?? todayInputDate()
  );
  const [transferReceiptDate, setTransferReceiptDate] = useState<string>(
    todayInputDate()
  );
  const [externalRef, setExternalRef] = useState<string>('');
  const [correspondent, setCorrespondent] = useState<string>(
    prefill?.correspondent ?? ''
  );
  const [correspondentEmail, setCorrespondentEmail] = useState<string>(
    prefill?.correspondentEmail ?? ''
  );
  const [subject, setSubject] = useState<string>(prefill?.subject ?? '');
  const [category, setCategory] = useState<string>(
    settings.categories[0] ?? 'DOSSIER VN'
  );

  const defaultDept = departments[0];
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    defaultDept?.id ?? ''
  );
  const [dispatchNow, setDispatchNow] = useState<boolean>(true);
  const [dueDate, setDueDate] = useState<string>(() =>
    addDaysToInputDate(todayInputDate(), defaultDept?.defaultSlaDays ?? 3)
  );
  const [dueDateManuallyEdited, setDueDateManuallyEdited] = useState(false);
  const [keywordsInput, setKeywordsInput] = useState<string>('');
  const [notes, setNotes] = useState<string>(prefill?.notes ?? '');
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>(() =>
    (prefill?.files ?? []).map((item) => ({
      id: crypto.randomUUID(),
      file: item.file,
      fileName: item.file.name,
      mimeType: item.file.type || 'application/octet-stream',
      sizeBytes: item.file.size,
      blob: item.file,
      source: item.source,
    }))
  );
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedDeptId) ?? departments[0],
    [departments, selectedDeptId]
  );

  useEffect(() => {
    if (!selectedDeptId && departments[0]) {
      setSelectedDeptId(departments[0].id);
    }
  }, [departments, selectedDeptId]);

  useEffect(() => {
    if (!dueDateManuallyEdited && selectedDept) {
      setDueDate(
        addDaysToInputDate(
          transferReceiptDate || todayInputDate(),
          selectedDept.defaultSlaDays
        )
      );
    }
  }, [selectedDept, transferReceiptDate, dueDateManuallyEdited]);

  useEffect(() => {
    if (prefill) {
      setDirection(prefill.direction ?? 'arrivee');
      setSubject(prefill.subject ?? '');
      setCorrespondent(prefill.correspondent ?? '');
      setCorrespondentEmail(prefill.correspondentEmail ?? '');
      setMailDate(prefill.mailDate ?? todayInputDate());
      setNotes(prefill.notes ?? '');
      if (prefill.files && prefill.files.length > 0) {
        const mapped: QueuedFile[] = prefill.files.map((item) => ({
          id: crypto.randomUUID(),
          file: item.file,
          fileName: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          sizeBytes: item.file.size,
          blob: item.file,
          source: item.source,
        }));
        setQueuedFiles(mapped);
        setSelectedDocId(mapped[0].id);
      }
    }
  }, [prefill]);

  useEffect(() => {
    let active = true;
    peekNextOrderNumber(direction).then((res) => {
      if (active) setNextOrderPreview(res.orderNumber);
    });
    return () => {
      active = false;
    };
  }, [direction]);

  const appendFiles = (fileList: FileList | File[]) => {
    const additions: QueuedFile[] = Array.from(fileList).map((f) => ({
      id: crypto.randomUUID(),
      file: f,
      fileName: f.name,
      mimeType: f.type || 'application/octet-stream',
      sizeBytes: f.size,
      blob: f,
      source: 'scan_local',
    }));
    if (additions.length === 0) return;
    setQueuedFiles((prev) => [...prev, ...additions]);
    setSelectedDocId(additions[0].id);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((item) => item.id !== id));
    if (selectedDocId === id) {
      setSelectedDocId('');
    }
  };

  const parsedKeywords = useMemo(
    () =>
      keywordsInput
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    [keywordsInput]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!subject.trim()) {
      setErrorMsg("Veuillez saisir l'objet du courrier.");
      return;
    }
    if (!correspondent.trim()) {
      setErrorMsg(
        direction === 'depart'
          ? 'Veuillez saisir le destinataire.'
          : "Veuillez saisir l'expéditeur."
      );
      return;
    }

    setSubmitting(true);
    try {
      const assignedServiceName =
        selectedDept?.name ?? settings.services[0] ?? 'Direction Générale';
      const { mail } = await createMailRecord({
        direction,
        priority,
        subject,
        correspondent,
        correspondentEmail,
        externalRef,
        assignedService: assignedServiceName,
        assignedDepartmentId: selectedDept?.id,
        category,
        keywords: parsedKeywords,
        mailDate,
        transferReceiptDate,
        dueDate: dueDate || undefined,
        notes,
        dispatchNow,
        actorName: settings.agentName,
        gmailContext: prefill?.gmailContext,
        files: queuedFiles.map((q) => ({
          file: q.file,
          fileName: q.fileName,
          mimeType: q.mimeType,
          source: q.source,
        })),
      });
      onClearPrefill?.();
      onCreated(mail);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement en base locale."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {prefill?.gmailContext && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              Importation depuis Gmail :{' '}
              <strong>{prefill.gmailContext.subject}</strong> (
              {prefill.gmailContext.fromEmail})
            </span>
          </div>
          {onClearPrefill && (
            <button
              type="button"
              onClick={onClearPrefill}
              className="text-xs font-medium text-blue-800 underline hover:text-blue-950 cursor-pointer"
            >
              Réinitialiser en saisie vierge
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Pane: Scan Upload & Split-Pane Viewer */}
        <div className="lg:col-span-6 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-md border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-blue-700 bg-blue-50'
                : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,image/png,image/jpeg,image/webp,image/tiff"
              onChange={(e) => {
                if (e.target.files) {
                  appendFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
            <div className="flex flex-col items-center justify-center gap-1.5">
              <UploadCloud className="w-7 h-7 text-blue-700" />
              <p className="text-sm font-medium text-slate-900">
                Déposer les documents numérisés ici ou cliquer pour parcourir
              </p>
              <p className="text-xs text-slate-500">
                PDF multi-pages, JPG, PNG ou WebP · Archivés localement sur ce
                poste ({queuedFiles.length} fichier(s) joint(s))
              </p>
            </div>
          </div>

          <DocumentViewer
            documents={queuedFiles}
            selectedId={selectedDocId}
            onSelect={setSelectedDocId}
            onRemove={handleRemoveFile}
            emptyLabel="Prévisualisation du document numérisé"
            heightClass="h-[520px]"
          />
        </div>

        {/* Right Pane: Bureau d'Ordre Identification & Dispatch Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-md border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Identification, Désignation &amp; Dispatching
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Numérotation automatique et affectation au circuit STA
              </p>
            </div>
            <div className="text-right">
              <span className="block text-[11px] font-medium text-slate-500">
                N° d’ordre attribué
              </span>
              <span className="font-mono tabular-nums text-sm font-semibold text-blue-800">
                {nextOrderPreview}
              </span>
            </div>
          </div>

          {/* Direction Segmented Control */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Sens du courrier
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1">
              {(['arrivee', 'depart', 'interne'] as MailDirection[]).map(
                (dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setDirection(dir)}
                    className={`rounded py-1.5 px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      direction === dir
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {DIRECTION_LABELS[dir]}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="bo-mail-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Date du courrier
              </label>
              <input
                id="bo-mail-date"
                type="date"
                value={mailDate}
                onChange={(e) => setMailDate(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bo-transfer-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Date réception transfert *
              </label>
              <input
                id="bo-transfer-date"
                type="date"
                value={transferReceiptDate}
                onChange={(e) => setTransferReceiptDate(e.target.value)}
                required
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bo-ext-ref"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Réf. d’origine
              </label>
              <input
                id="bo-ext-ref"
                type="text"
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
                placeholder="Ex : BL/412/2026"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bo-designation"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Désignation du courrier *
              </label>
              <select
                id="bo-designation"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {settings.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="bo-priority"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Priorité
              </label>
              <select
                id="bo-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as MailPriority)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="normale">Normale</option>
                <option value="urgente">Urgente</option>
                <option value="confidentielle">Confidentielle</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bo-correspondent"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {direction === 'depart'
                  ? 'Destinataire *'
                  : direction === 'interne'
                    ? 'Service émetteur *'
                    : 'Expéditeur *'}
              </label>
              <input
                id="bo-correspondent"
                type="text"
                value={correspondent}
                onChange={(e) => setCorrespondent(e.target.value)}
                placeholder="Organisme, client, fournisseur ou personne"
                required
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bo-correspondent-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Courriel correspondant (optionnel)
              </label>
              <input
                id="bo-correspondent-email"
                type="email"
                value={correspondentEmail}
                onChange={(e) => setCorrespondentEmail(e.target.value)}
                placeholder="contact@organisme.fr"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bo-subject"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Objet du courrier *
            </label>
            <input
              id="bo-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Résumé précis du dossier ou document"
              required
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          {/* STA Department Dispatching & SLA Due Date */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="bo-department"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Département destinataire (Annuaire STA)
                </label>
                <select
                  id="bo-department"
                  value={selectedDeptId}
                  onChange={(e) => {
                    setSelectedDeptId(e.target.value);
                    setDueDateManuallyEdited(false);
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      [{dept.code}] {dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="bo-due-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Délai / Échéance
                </label>
                <input
                  id="bo-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    setDueDateManuallyEdited(true);
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            {selectedDept && (
              <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-800">
                  {selectedDept.headName || selectedDept.name}
                </span>
                {selectedDept.email && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{selectedDept.email}</span>
                  </>
                )}
                {selectedDept.phone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selectedDept.phone}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Délai SLA : {selectedDept.defaultSlaDays} j</span>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={dispatchNow}
                onChange={(e) => setDispatchNow(e.target.checked)}
                className="rounded border-slate-300 text-blue-800"
              />
              <span>
                Transmettre immédiatement dans le circuit (en attente d’accusé
                de réception du département)
              </span>
            </label>
          </div>

          <div>
            <label
              htmlFor="bo-keywords"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Mots-clés d’archivage (séparés par des virgules)
            </label>
            <input
              id="bo-keywords"
              type="text"
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="Ex : châssis, facture fournisseur, appel d'offres 2026"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bo-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Observations / Instructions de transfert
            </label>
            <textarea
              id="bo-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Consignes pour le département destinataire..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Annuler
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Joindre un scan
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {submitting
                  ? 'Archivage en cours...'
                  : 'Enregistrer et archiver'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
