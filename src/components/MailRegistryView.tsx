import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Download,
  FilePlus2,
  FolderArchive,
  Mail,
  Paperclip,
  Search,
} from 'lucide-react';
import { buildRegistryCsv } from '../lib/db';
import {
  DIRECTION_LABELS,
  evaluateMailDeadline,
  formatShortDate,
  isClosedStatus,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../lib/format';
import type {
  MailDirection,
  MailRecord,
  MailStatus,
  StaDepartment,
  WorkstationSettings,
} from '../types/mail';

interface MailRegistryViewProps {
  mails: MailRecord[];
  loading: boolean;
  settings: WorkstationSettings;
  departments: StaDepartment[];
  onSelectMail: (mail: MailRecord) => void;
  onNewScan: () => void;
  onOpenGmail: () => void;
}

type QuickFilter =
  | 'all'
  | MailDirection
  | 'pending'
  | 'reminders'
  | 'archived';

const STATUS_TEXT_CLASS: Record<MailStatus, string> = {
  enregistre: 'text-slate-700',
  affecte: 'text-blue-800',
  transmis: 'text-blue-800',
  accuse: 'text-indigo-700',
  en_cours: 'text-amber-700',
  traite: 'text-emerald-700',
  valide: 'text-emerald-700',
  archive: 'text-slate-500',
};

export const MailRegistryView: React.FC<MailRegistryViewProps> = ({
  mails,
  loading,
  settings,
  departments,
  onSelectMail,
  onNewScan,
  onOpenGmail,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [designationFilter, setDesignationFilter] = useState<string>('all');

  const kpis = useMemo(() => {
    const total = mails.length;
    const pending = mails.filter((m) => !isClosedStatus(m.status)).length;
    const reminders = mails.filter(
      (m) => !isClosedStatus(m.status) && evaluateMailDeadline(m).level !== 'ok'
    ).length;
    const archived = mails.filter((m) => isClosedStatus(m.status)).length;
    return { total, pending, reminders, archived };
  }, [mails]);

  const filteredMails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mails.filter((mail) => {
      if (quickFilter === 'arrivee' && mail.direction !== 'arrivee')
        return false;
      if (quickFilter === 'depart' && mail.direction !== 'depart') return false;
      if (quickFilter === 'interne' && mail.direction !== 'interne')
        return false;
      if (quickFilter === 'pending' && isClosedStatus(mail.status)) return false;
      if (
        quickFilter === 'reminders' &&
        (isClosedStatus(mail.status) ||
          evaluateMailDeadline(mail).level === 'ok')
      ) {
        return false;
      }
      if (quickFilter === 'archived' && !isClosedStatus(mail.status))
        return false;

      if (serviceFilter !== 'all' && mail.assignedService !== serviceFilter) {
        return false;
      }
      if (
        designationFilter !== 'all' &&
        mail.category !== designationFilter
      ) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        mail.orderNumber,
        mail.subject,
        mail.correspondent,
        mail.correspondentEmail ?? '',
        mail.externalRef ?? '',
        mail.assignedService,
        mail.category,
        mail.keywords.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [mails, quickFilter, serviceFilter, designationFilter, searchQuery]);

  const handleExportCsv = () => {
    const csv = buildRegistryCsv(filteredMails);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registre-bureau-ordre-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Reminder Banner when pending mails exceed SLA or await ack */}
      {kpis.reminders > 0 && quickFilter !== 'reminders' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>{kpis.reminders} courrier(s)</strong> en attente
              nécessitent une relance (échéance proche, délai dépassé ou sans
              accusé de réception depuis plus de 24 h).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuickFilter('reminders')}
            className="rounded border border-amber-400 bg-white px-3 py-1 font-medium text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
          >
            Afficher les rappels
          </button>
        </div>
      )}

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-md border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Total courriers enregistrés
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {kpis.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            En circulation / En cours
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-blue-800">
            {kpis.pending}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Rappels &amp; Délais critiques
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-red-700">
            {kpis.reminders}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Validés &amp; Archivés
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {kpis.archived}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'arrivee', label: 'Arrivée' },
                { id: 'depart', label: 'Départ' },
                { id: 'interne', label: 'Interne' },
                { id: 'pending', label: 'En cours' },
                { id: 'reminders', label: `Rappels (${kpis.reminders})` },
                { id: 'archived', label: 'Clôturés' },
              ] as Array<{ id: QuickFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQuickFilter(tab.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  quickFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[260px]">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher N°, objet, expéditeur..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <select
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              aria-label="Filtrer par désignation"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-700 focus:outline-none max-w-[180px]"
            >
              <option value="all">Toutes désignations</option>
              {settings.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              aria-label="Filtrer par département"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-700 focus:outline-none max-w-[200px]"
            >
              <option value="all">Tous départements STA</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>
                  [{d.code}] {d.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredMails.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="divide-y divide-slate-200">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-11 px-4 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="h-3.5 w-28 rounded bg-slate-200" />
                <div className="h-3.5 w-64 rounded bg-slate-200" />
                <div className="h-3.5 w-32 rounded bg-slate-200" />
                <div className="h-3.5 w-20 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : mails.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <FolderArchive className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-900">
              Le registre local du Bureau d’Ordre STA est vide
            </h3>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              Enregistrez un premier document numérisé (Dossier VN, Facture,
              Appel d’Offres…) ou connectez Gmail pour importer vos courriels.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNewScan}
                className="inline-flex items-center gap-2 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Archiver un document numérisé
              </button>
              <button
                type="button"
                onClick={onOpenGmail}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Mail className="w-4 h-4 text-blue-700" />
                Ouvrir la boîte Gmail
              </button>
            </div>
          </div>
        ) : filteredMails.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              Aucun courrier ne correspond aux critères sélectionnés.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setQuickFilter('all');
                setServiceFilter('all');
                setDesignationFilter('all');
              }}
              className="mt-2 text-xs font-medium text-blue-800 underline hover:text-blue-950 cursor-pointer"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[12px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">N° d’Ordre</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    Désignation
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    Récep. Transfert
                  </th>
                  <th className="py-2.5 px-3">Correspondant &amp; Objet</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    Département STA
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Délai</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Scans
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    Circuit / Statut
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredMails.map((mail) => {
                  const deadline = evaluateMailDeadline(mail);
                  return (
                    <tr
                      key={mail.id}
                      onClick={() => onSelectMail(mail)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs font-semibold text-blue-800 whitespace-nowrap">
                        <div>{mail.orderNumber}</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {DIRECTION_LABELS[mail.direction]}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {mail.category}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatShortDate(
                          mail.transferReceiptDate || mail.registeredAt
                        )}
                      </td>
                      <td className="py-2.5 px-3 min-w-[240px] max-w-[380px]">
                        <div className="font-medium text-slate-900 truncate">
                          {mail.subject}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate mt-0.5">
                          <span className="truncate">{mail.correspondent}</span>
                          {mail.priority !== 'normale' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  mail.priority === 'urgente'
                                    ? 'font-semibold text-red-700'
                                    : 'font-medium text-amber-700'
                                }
                              >
                                {PRIORITY_LABELS[mail.priority]}
                              </span>
                            </>
                          )}
                          {mail.gmailContext && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Gmail</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap max-w-[190px] truncate">
                        {mail.assignedService}
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        {isClosedStatus(mail.status) ? (
                          <span className="text-slate-400 font-mono tabular-nums">
                            {mail.dueDate ? formatShortDate(mail.dueDate) : '—'}
                          </span>
                        ) : deadline.level === 'overdue' ? (
                          <span className="font-semibold text-red-700">
                            {deadline.label}
                          </span>
                        ) : deadline.level === 'due_soon' ||
                          deadline.level === 'awaiting_ack' ? (
                          <span className="font-semibold text-amber-700">
                            {deadline.label}
                          </span>
                        ) : (
                          <span className="font-mono tabular-nums text-slate-600">
                            {mail.dueDate ? formatShortDate(mail.dueDate) : '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        <span className="inline-flex items-center justify-end gap-1">
                          <Paperclip className="w-3 h-3 text-slate-400" />
                          {mail.attachmentIds.length}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${STATUS_TEXT_CLASS[mail.status]}`}
                        >
                          {STATUS_LABELS[mail.status]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
