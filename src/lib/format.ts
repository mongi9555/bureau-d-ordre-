import type {
  MailDirection,
  MailPriority,
  MailRecord,
  MailStatus,
} from '../types/mail';

export const DIRECTION_LABELS: Record<MailDirection, string> = {
  arrivee: 'Arrivée',
  depart: 'Départ',
  interne: 'Interne',
};

export const STATUS_LABELS: Record<MailStatus, string> = {
  enregistre: 'Enregistré',
  affecte: 'Transmis / Affecté',
  transmis: 'Transmis au département',
  accuse: 'Accusé de réception',
  en_cours: 'En cours de traitement',
  traite: 'Validé / Traité',
  valide: 'Validé / Traité',
  archive: 'Archivé',
};

export const PRIORITY_LABELS: Record<MailPriority, string> = {
  normale: 'Normale',
  urgente: 'Urgente',
  confidentielle: 'Confidentielle',
};

export function isClosedStatus(status: MailStatus): boolean {
  return status === 'traite' || status === 'valide' || status === 'archive';
}

export function formatShortDate(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function todayInputDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToInputDate(baseDate: string, days: number): string {
  const d = baseDate ? new Date(`${baseDate}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return todayInputDate();
  d.setDate(d.getDate() + Math.max(0, days));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface DeadlineAlertInfo {
  level: 'overdue' | 'due_soon' | 'awaiting_ack' | 'ok';
  label: string;
  daysDelta: number;
}

export function evaluateMailDeadline(mail: MailRecord): DeadlineAlertInfo {
  if (isClosedStatus(mail.status)) {
    return { level: 'ok', label: 'Clôturé', daysDelta: 0 };
  }

  const now = new Date();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  if (mail.dueDate) {
    const dueMidnight = new Date(`${mail.dueDate}T00:00:00`).getTime();
    if (!Number.isNaN(dueMidnight)) {
      const diffDays = Math.round(
        (dueMidnight - todayMidnight) / (1000 * 60 * 60 * 24)
      );
      if (diffDays < 0) {
        return {
          level: 'overdue',
          label: `En retard de ${Math.abs(diffDays)} j`,
          daysDelta: diffDays,
        };
      }
      if (diffDays === 0) {
        return {
          level: 'due_soon',
          label: 'Échéance aujourd’hui',
          daysDelta: 0,
        };
      }
      if (diffDays <= 2) {
        return {
          level: 'due_soon',
          label: `Échéance dans ${diffDays} j`,
          daysDelta: diffDays,
        };
      }
    }
  }

  if (
    (mail.status === 'transmis' || mail.status === 'affecte') &&
    !mail.circuit?.acknowledgedAt
  ) {
    const dispatchedMs = Date.parse(
      mail.circuit?.dispatchedAt ?? mail.registeredAt
    );
    const hoursWaiting = (Date.now() - dispatchedMs) / (1000 * 60 * 60);
    if (hoursWaiting >= 24) {
      return {
        level: 'awaiting_ack',
        label: `Sans accusé (${Math.floor(hoursWaiting / 24)} j)`,
        daysDelta: -Math.floor(hoursWaiting / 24),
      };
    }
  }

  return { level: 'ok', label: 'Dans les délais', daysDelta: 99 };
}

export function computeProcessingDays(mail: MailRecord): number | null {
  const endIso =
    mail.circuit?.validatedAt ||
    mail.circuit?.archivedAt ||
    (isClosedStatus(mail.status) ? mail.history[0]?.timestamp : undefined);
  if (!endIso) return null;

  const startMs = Date.parse(mail.registeredAt);
  const endMs = Date.parse(endIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return null;
  }
  return Number(((endMs - startMs) / (1000 * 60 * 60 * 24)).toFixed(1));
}
