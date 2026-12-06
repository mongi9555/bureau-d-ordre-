import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Clock,
  FilePlus2,
} from 'lucide-react';
import {
  computeProcessingDays,
  evaluateMailDeadline,
  formatShortDate,
  isClosedStatus,
} from '../lib/format';
import type { MailRecord, StaDepartment } from '../types/mail';

interface AnalyticsDashboardViewProps {
  mails: MailRecord[];
  departments: StaDepartment[];
  onSelectMail: (mail: MailRecord) => void;
  onNewScan: () => void;
}

type PeriodFilter = '7d' | '30d' | 'year' | 'all';

export const AnalyticsDashboardView: React.FC<AnalyticsDashboardViewProps> = ({
  mails,
  departments,
  onSelectMail,
  onNewScan,
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('30d');

  const periodMails = useMemo(() => {
    if (period === 'all') return mails;
    const now = new Date();
    const cutoff = new Date(now);
    if (period === '7d') cutoff.setDate(now.getDate() - 7);
    else if (period === '30d') cutoff.setDate(now.getDate() - 30);
    else if (period === 'year') cutoff.setMonth(0, 1);

    const cutoffTime = cutoff.getTime();
    return mails.filter((m) => {
      const t = Date.parse(m.transferReceiptDate || m.registeredAt);
      return !Number.isNaN(t) && t >= cutoffTime;
    });
  }, [mails, period]);

  const metrics = useMemo(() => {
    const incoming = periodMails.filter((m) => m.direction === 'arrivee');
    const closed = periodMails.filter((m) => isClosedStatus(m.status));
    const processingTimes = closed
      .map((m) => computeProcessingDays(m))
      .filter((v): v is number => v !== null);
    const avgProcessingDays =
      processingTimes.length > 0
        ? processingTimes.reduce((a, b) => a + b, 0) / processingTimes.length
        : null;

    const pendingAlerts = mails
      .filter(
        (m) => !isClosedStatus(m.status) && evaluateMailDeadline(m).level !== 'ok'
      )
      .sort(
        (a, b) =>
          evaluateMailDeadline(a).daysDelta - evaluateMailDeadline(b).daysDelta
      );

    const awaitingAck = mails.filter(
      (m) =>
        !isClosedStatus(m.status) &&
        !m.circuit?.acknowledgedAt &&
        (m.status === 'transmis' || m.status === 'affecte')
    ).length;

    const closureRate =
      periodMails.length > 0
        ? Math.round((closed.length / periodMails.length) * 100)
        : 0;

    return {
      incomingCount: incoming.length,
      totalCount: periodMails.length,
      closureRate,
      avgProcessingDays,
      pendingAlerts,
      awaitingAck,
    };
  }, [periodMails, mails]);

  // Build daily or monthly volume buckets for incoming vs treated mails
  const volumeBuckets = useMemo(() => {
    const useMonthly = period === 'year' || period === 'all';
    const bucketsMap = new Map<
      string,
      { label: string; incoming: number; other: number; closed: number }
    >();

    if (!useMonthly) {
      const days = period === '7d' ? 7 : 14;
      const now = new Date();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
        bucketsMap.set(key, { label, incoming: 0, other: 0, closed: 0 });
      }
      for (const m of periodMails) {
        const key = (m.transferReceiptDate || m.registeredAt).slice(0, 10);
        const b = bucketsMap.get(key);
        if (b) {
          if (m.direction === 'arrivee') b.incoming += 1;
          else b.other += 1;
          if (isClosedStatus(m.status)) b.closed += 1;
        }
      }
    } else {
      const months = [
        'Jan',
        'Fév',
        'Mar',
        'Avr',
        'Mai',
        'Juin',
        'Juil',
        'Août',
        'Sep',
        'Oct',
        'Nov',
        'Déc',
      ];
      const year = new Date().getFullYear();
      for (let i = 0; i < 12; i++) {
        const key = `${year}-${String(i + 1).padStart(2, '0')}`;
        bucketsMap.set(key, {
          label: months[i],
          incoming: 0,
          other: 0,
          closed: 0,
        });
      }
      for (const m of periodMails) {
        const key = (m.transferReceiptDate || m.registeredAt).slice(0, 7);
        const b = bucketsMap.get(key);
        if (b) {
          if (m.direction === 'arrivee') b.incoming += 1;
          else b.other += 1;
          if (isClosedStatus(m.status)) b.closed += 1;
        }
      }
    }

    return Array.from(bucketsMap.values());
  }, [periodMails, period]);

  const maxBucketValue = useMemo(() => {
    const m = Math.max(
      1,
      ...volumeBuckets.map((b) => Math.max(b.incoming + b.other, b.closed))
    );
    return m;
  }, [volumeBuckets]);

  const designationBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of periodMails) {
      counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct:
          periodMails.length > 0
            ? Math.round((count / periodMails.length) * 100)
            : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [periodMails]);

  const departmentStats = useMemo(() => {
    return departments.map((dept) => {
      const deptMails = periodMails.filter(
        (m) =>
          m.assignedDepartmentId === dept.id || m.assignedService === dept.name
      );
      const awaitingAck = deptMails.filter(
        (m) => !isClosedStatus(m.status) && !m.circuit?.acknowledgedAt
      ).length;
      const overdue = deptMails.filter(
        (m) =>
          !isClosedStatus(m.status) &&
          evaluateMailDeadline(m).level === 'overdue'
      ).length;
      const closed = deptMails.filter((m) => isClosedStatus(m.status));
      const durations = closed
        .map((m) => computeProcessingDays(m))
        .filter((v): v is number => v !== null);
      const avgDays =
        durations.length > 0
          ? durations.reduce((a, b) => a + b, 0) / durations.length
          : null;
      return {
        dept,
        total: deptMails.length,
        awaitingAck,
        overdue,
        closedCount: closed.length,
        avgDays,
      };
    });
  }, [departments, periodMails]);

  if (mails.length === 0) {
    return (
      <div className="rounded-md border border-slate-200 bg-white py-16 px-6 text-center">
        <BarChart3 className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">
          Tableau de bord des volumes et délais STA
        </h2>
        <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
          Les statistiques de volume des courriers entrants, la répartition par
          désignation et les délais moyens de traitement par département
          apparaîtront dès votre premier enregistrement.
        </p>
        <button
          type="button"
          onClick={onNewScan}
          className="mt-5 inline-flex items-center gap-2 rounded-md bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4" />
          Enregistrer un premier courrier
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Volume des courriers entrants &amp; Délais de traitement
          </h2>
          <p className="text-xs text-slate-500">
            Indicateurs calculés en temps réel depuis la base locale du poste
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md bg-slate-200/70 p-1">
          {(
            [
              { id: '7d', label: '7 jours' },
              { id: '30d', label: '30 jours' },
              { id: 'year', label: 'Année en cours' },
              { id: 'all', label: 'Tout' },
            ] as Array<{ id: PeriodFilter; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                period === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-md border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Courriers entrants (période)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-blue-800">
              {metrics.incomingCount}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {metrics.totalCount} total
            </span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Délai moyen de traitement
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.avgProcessingDays !== null
              ? `${metrics.avgProcessingDays.toFixed(1)} j`
              : '—'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            En attente d’accusé de réception
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {metrics.awaitingAck}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            Taux de validation / clôture
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {metrics.closureRate}%
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Volume Chart */}
        <div className="lg:col-span-7 rounded-md border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Flux des courriers par période
            </h3>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-800 inline-block" />
                Entrants (Arrivée)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 inline-block" />
                Départ / Interne
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 inline-block" />
                Traités
              </span>
            </div>
          </div>

          <div className="h-56 flex items-end gap-2 pt-4">
            {volumeBuckets.map((bucket) => {
              const inHeight = Math.round(
                (bucket.incoming / maxBucketValue) * 160
              );
              const otherHeight = Math.round(
                (bucket.other / maxBucketValue) * 160
              );
              const closedHeight = Math.round(
                (bucket.closed / maxBucketValue) * 160
              );
              return (
                <div
                  key={bucket.label}
                  className="flex-1 flex flex-col items-center justify-end gap-1.5 min-w-0"
                  title={`${bucket.label} : ${bucket.incoming} entrant(s), ${bucket.other} autre(s), ${bucket.closed} traité(s)`}
                >
                  <div className="w-full flex items-end justify-center gap-1 h-[168px]">
                    <div className="w-3 sm:w-4 flex flex-col justify-end bg-slate-100 rounded-t overflow-hidden h-full">
                      {bucket.other > 0 && (
                        <div
                          style={{ height: `${otherHeight}px` }}
                          className="w-full bg-slate-300"
                        />
                      )}
                      {bucket.incoming > 0 && (
                        <div
                          style={{ height: `${inHeight}px` }}
                          className="w-full bg-blue-800"
                        />
                      )}
                    </div>
                    <div className="w-2 sm:w-3 flex flex-col justify-end h-full">
                      {bucket.closed > 0 && (
                        <div
                          style={{ height: `${closedHeight}px` }}
                          className="w-full bg-emerald-600 rounded-t"
                        />
                      )}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 truncate max-w-full">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Designation Breakdown */}
        <div className="lg:col-span-5 rounded-md border border-slate-200 bg-white p-5 space-y-4">
          <div className="border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Répartition par désignation du courrier
            </h3>
          </div>

          {designationBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune donnée sur la période sélectionnée.
            </p>
          ) : (
            <div className="space-y-3">
              {designationBreakdown.map((item) => (
                <div key={item.name} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 truncate">
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${item.pct}%` }}
                      className="h-full bg-blue-800 rounded-full"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Department Performance & Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Department Table */}
        <div className="lg:col-span-7 rounded-md border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Volumes &amp; Délais par département STA
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Département</th>
                  <th className="py-2.5 px-3 text-right">Affectés</th>
                  <th className="py-2.5 px-3 text-right">Sans accusé</th>
                  <th className="py-2.5 px-3 text-right">En retard</th>
                  <th className="py-2.5 px-3 text-right">Validés</th>
                  <th className="py-2.5 px-4 text-right">Délai moy.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {departmentStats.map((row) => (
                  <tr key={row.dept.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold text-blue-800 mr-1.5">
                        {row.dept.code}
                      </span>
                      <span className="text-slate-800">{row.dept.name}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {row.total}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                      {row.awaitingAck}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700 font-semibold">
                      {row.overdue}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {row.closedCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.avgDays !== null ? `${row.avgDays.toFixed(1)} j` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Priority Reminder Queue */}
        <div className="lg:col-span-5 rounded-md border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-amber-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Rappels des courriers en attente ({metrics.pendingAlerts.length})
              </h3>
            </div>
          </div>

          {metrics.pendingAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              <Clock className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              Aucun courrier en retard ou en attente d’accusé de réception.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
              {metrics.pendingAlerts.map((m) => {
                const alert = evaluateMailDeadline(m);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMail(m)}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-blue-800">
                        {m.orderNumber}
                      </span>
                      <span
                        className={
                          alert.level === 'overdue'
                            ? 'font-semibold text-red-700'
                            : 'font-semibold text-amber-700'
                        }
                      >
                        {alert.label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-900 truncate">
                      {m.subject}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {m.category} · {m.assignedService}
                      {m.dueDate
                        ? ` · Échéance ${formatShortDate(m.dueDate)}`
                        : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
