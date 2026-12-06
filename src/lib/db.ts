import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  BackupAttachmentSerialized,
  MailCircuitInfo,
  MailDirection,
  MailHistoryEntry,
  MailPriority,
  MailRecord,
  MailStatus,
  ScannedAttachment,
  StaDepartment,
  WorkstationBackupBundle,
  WorkstationSettings,
} from '../types/mail';

interface BureauOrdreDB extends DBSchema {
  mails: {
    key: string;
    value: MailRecord;
    indexes: {
      'by-registeredAt': string;
      'by-direction': MailDirection;
      'by-status': MailStatus;
      'by-orderNumber': string;
    };
  };
  attachments: {
    key: string;
    value: ScannedAttachment;
    indexes: {
      'by-mailId': string;
    };
  };
  sequences: {
    key: string;
    value: { key: string; value: number };
  };
  settings: {
    key: string;
    value: { key: string; data: WorkstationSettings };
  };
  departments: {
    key: string;
    value: StaDepartment;
    indexes: {
      'by-code': string;
    };
  };
}

const DB_NAME = 'bureau-ordre-local-db';
const DB_VERSION = 2;

export const DEFAULT_DESIGNATIONS: string[] = [
  'DOSSIER VN',
  'FACTURES',
  'CV',
  'DEMANDE SPONSORING',
  'RECLAMATION',
  "APPEL D'OFFRES",
  'DHL',
  'COURRIER RAPIDE POSTE',
  'AVIS',
  'RELEVE BANCAIRE',
  'FAX',
  'ETABLISSEMENT ETATIQUE',
  'CORRESPONDANCE OFFICIELLE',
  'AUTRE',
];

export const DEFAULT_STA_DEPARTMENTS: StaDepartment[] = [
  {
    id: 'dept-dg',
    code: 'DG',
    name: 'Direction Générale',
    headName: 'Secrétariat Direction Générale',
    email: 'direction.generale@sta.local',
    phone: 'Poste 101',
    officeLocation: 'Bâtiment Principal · 2e étage',
    defaultSlaDays: 2,
  },
  {
    id: 'dept-vn',
    code: 'VN',
    name: 'Département Véhicules Neufs (VN)',
    headName: 'Responsable Commercial VN',
    email: 'vn@sta.local',
    phone: 'Poste 115',
    officeLocation: 'Showroom & Administration VN',
    defaultSlaDays: 2,
  },
  {
    id: 'dept-fin',
    code: 'FIN',
    name: 'Direction Financière & Comptabilité',
    headName: 'Chef Comptable / DAF',
    email: 'comptabilite@sta.local',
    phone: 'Poste 120',
    officeLocation: 'Bâtiment Principal · 1er étage',
    defaultSlaDays: 3,
  },
  {
    id: 'dept-rh',
    code: 'RH',
    name: 'Ressources Humaines',
    headName: 'Responsable RH',
    email: 'rh@sta.local',
    phone: 'Poste 130',
    officeLocation: 'Bâtiment Principal · 1er étage',
    defaultSlaDays: 4,
  },
  {
    id: 'dept-sav',
    code: 'SAV',
    name: 'Service Après-Vente & Réclamations',
    headName: 'Responsable SAV',
    email: 'sav@sta.local',
    phone: 'Poste 140',
    officeLocation: 'Zone Technique / Atelier',
    defaultSlaDays: 2,
  },
  {
    id: 'dept-ach',
    code: 'ACH',
    name: 'Achats, Marchés & Appels d’Offres',
    headName: 'Responsable Achats',
    email: 'achats@sta.local',
    phone: 'Poste 150',
    officeLocation: 'Annexe Administrative',
    defaultSlaDays: 3,
  },
  {
    id: 'dept-jur',
    code: 'JUR',
    name: 'Service Juridique & Contentieux',
    headName: 'Juriste Principal',
    email: 'juridique@sta.local',
    phone: 'Poste 160',
    officeLocation: 'Bâtiment Principal · 2e étage',
    defaultSlaDays: 3,
  },
  {
    id: 'dept-mkt',
    code: 'MKT',
    name: 'Marketing & Sponsoring',
    headName: 'Responsable Marketing',
    email: 'marketing@sta.local',
    phone: 'Poste 170',
    officeLocation: 'Annexe Administrative',
    defaultSlaDays: 5,
  },
];

export const DEFAULT_SETTINGS: WorkstationSettings = {
  organizationName: 'STA',
  bureauLabel: "Bureau d'Ordre Central — STA",
  agentName: 'Agent Bureau d’Ordre',
  services: DEFAULT_STA_DEPARTMENTS.map((d) => d.name),
  categories: DEFAULT_DESIGNATIONS,
};

let dbPromise: Promise<IDBPDatabase<BureauOrdreDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<BureauOrdreDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BureauOrdreDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('mails')) {
            const mailStore = db.createObjectStore('mails', { keyPath: 'id' });
            mailStore.createIndex('by-registeredAt', 'registeredAt');
            mailStore.createIndex('by-direction', 'direction');
            mailStore.createIndex('by-status', 'status');
            mailStore.createIndex('by-orderNumber', 'orderNumber', {
              unique: true,
            });
          }
          if (!db.objectStoreNames.contains('attachments')) {
            const attStore = db.createObjectStore('attachments', {
              keyPath: 'id',
            });
            attStore.createIndex('by-mailId', 'mailId');
          }
          if (!db.objectStoreNames.contains('sequences')) {
            db.createObjectStore('sequences', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
        }
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('departments')) {
            const deptStore = db.createObjectStore('departments', {
              keyPath: 'id',
            });
            deptStore.createIndex('by-code', 'code');
            for (const dept of DEFAULT_STA_DEPARTMENTS) {
              deptStore.put(dept);
            }
          }
          // Ensure settings exist or adopt STA designations if default
          const settingsStore = tx.objectStore('settings');
          settingsStore.get('workstation').then((existing) => {
            if (!existing) {
              settingsStore.put({ key: 'workstation', data: DEFAULT_SETTINGS });
            }
          });
        }
      },
    });
  }
  return dbPromise;
}

export function formatOrderNumber(
  direction: MailDirection,
  year: number,
  sequence: number
): string {
  const prefix =
    direction === 'arrivee' ? 'ARR' : direction === 'depart' ? 'DEP' : 'INT';
  return `${prefix}-${year}-${String(sequence).padStart(4, '0')}`;
}

export async function getSettings(): Promise<WorkstationSettings> {
  const db = await getDB();
  const entry = await db.get('settings', 'workstation');
  if (!entry?.data) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...entry.data,
    categories:
      entry.data.categories?.length > 0
        ? entry.data.categories
        : DEFAULT_DESIGNATIONS,
  };
}

export async function saveSettings(settings: WorkstationSettings): Promise<void> {
  const db = await getDB();
  await db.put('settings', { key: 'workstation', data: settings });
}

export async function listDepartments(): Promise<StaDepartment[]> {
  const db = await getDB();
  const list = await db.getAll('departments');
  if (list.length === 0) {
    const tx = db.transaction('departments', 'readwrite');
    for (const dept of DEFAULT_STA_DEPARTMENTS) {
      await tx.store.put(dept);
    }
    await tx.done;
    return DEFAULT_STA_DEPARTMENTS;
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export async function saveDepartment(
  dept: StaDepartment
): Promise<StaDepartment[]> {
  const db = await getDB();
  await db.put('departments', dept);
  return listDepartments();
}

export async function deleteDepartment(id: string): Promise<StaDepartment[]> {
  const db = await getDB();
  await db.delete('departments', id);
  return listDepartments();
}

export async function peekNextOrderNumber(
  direction: MailDirection,
  year = new Date().getFullYear()
): Promise<{ orderNumber: string; sequenceNumber: number }> {
  const db = await getDB();
  const seqKey = `${year}_${direction}`;
  const current = await db.get('sequences', seqKey);
  const nextSeq = (current?.value ?? 0) + 1;
  return {
    orderNumber: formatOrderNumber(direction, year, nextSeq),
    sequenceNumber: nextSeq,
  };
}

export interface CreateMailInput {
  direction: MailDirection;
  status?: MailStatus;
  priority: MailPriority;
  subject: string;
  correspondent: string;
  correspondentEmail?: string;
  externalRef?: string;
  assignedService: string;
  assignedDepartmentId?: string;
  category: string;
  keywords: string[];
  mailDate: string;
  transferReceiptDate?: string;
  dueDate?: string;
  notes?: string;
  actorName?: string;
  dispatchNow?: boolean;
  gmailContext?: MailRecord['gmailContext'];
  files: Array<{
    file: File | Blob;
    fileName: string;
    mimeType: string;
    source: 'scan_local' | 'gmail_pj';
  }>;
}

export async function createMailRecord(
  input: CreateMailInput
): Promise<{ mail: MailRecord; attachments: ScannedAttachment[] }> {
  const db = await getDB();
  const now = new Date();
  const year = now.getFullYear();
  const seqKey = `${year}_${input.direction}`;
  const mailId = crypto.randomUUID();
  const nowIso = now.toISOString();

  const tx = db.transaction(['sequences', 'mails', 'attachments'], 'readwrite');
  const seqStore = tx.objectStore('sequences');
  const existingSeq = await seqStore.get(seqKey);
  const nextSeq = (existingSeq?.value ?? 0) + 1;
  await seqStore.put({ key: seqKey, value: nextSeq });

  const orderNumber = formatOrderNumber(input.direction, year, nextSeq);

  const createdAttachments: ScannedAttachment[] = [];
  const attStore = tx.objectStore('attachments');

  for (const item of input.files) {
    const attId = crypto.randomUUID();
    const record: ScannedAttachment = {
      id: attId,
      mailId,
      fileName: item.fileName,
      mimeType: item.mimeType || 'application/octet-stream',
      sizeBytes: item.file.size,
      blob: item.file,
      createdAt: nowIso,
      source: item.source,
    };
    await attStore.put(record);
    createdAttachments.push(record);
  }

  const actor = input.actorName || 'Agent Bureau d’Ordre';
  const dispatchNow = input.dispatchNow ?? Boolean(input.assignedService);

  const history: MailHistoryEntry[] = [
    {
      id: crypto.randomUUID(),
      timestamp: nowIso,
      action: input.gmailContext
        ? 'Identification & enregistrement depuis Gmail'
        : 'Identification & enregistrement au Bureau d’Ordre',
      actor,
      department: input.assignedService || undefined,
      details: `${orderNumber} · Désignation : ${input.category} · ${createdAttachments.length} pièce(s) numérisée(s)`,
    },
  ];

  const circuit: MailCircuitInfo = {};
  if (dispatchNow && input.assignedService) {
    circuit.dispatchedAt = nowIso;
    circuit.dispatchedBy = actor;
    history.unshift({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      action: 'Transfert / Affectation au département',
      actor,
      department: input.assignedService,
      details: `Date réception transfert : ${input.transferReceiptDate || nowIso.slice(0, 10)}`,
    });
  }

  const mail: MailRecord = {
    id: mailId,
    orderNumber,
    year,
    sequenceNumber: nextSeq,
    direction: input.direction,
    status: input.status ?? (dispatchNow ? 'transmis' : 'enregistre'),
    priority: input.priority,
    subject: input.subject.trim(),
    correspondent: input.correspondent.trim(),
    correspondentEmail: input.correspondentEmail?.trim() || undefined,
    externalRef: input.externalRef?.trim() || undefined,
    assignedService: input.assignedService,
    assignedDepartmentId: input.assignedDepartmentId,
    category: input.category,
    keywords: input.keywords,
    mailDate: input.mailDate,
    transferReceiptDate: input.transferReceiptDate || nowIso.slice(0, 10),
    registeredAt: nowIso,
    dueDate: input.dueDate || undefined,
    notes: input.notes?.trim() || undefined,
    gmailContext: input.gmailContext,
    attachmentIds: createdAttachments.map((a) => a.id),
    circuit,
    history,
  };

  await tx.objectStore('mails').put(mail);
  await tx.done;

  return { mail, attachments: createdAttachments };
}

export async function listMails(): Promise<MailRecord[]> {
  const db = await getDB();
  const all = await db.getAll('mails');
  return all.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
}

export async function getAttachmentsForMail(
  mailId: string
): Promise<ScannedAttachment[]> {
  const db = await getDB();
  return db.getAllFromIndex('attachments', 'by-mailId', mailId);
}

export async function addAttachmentsToMail(
  mailId: string,
  files: Array<{
    file: File | Blob;
    fileName: string;
    mimeType: string;
    source: 'scan_local' | 'gmail_pj';
  }>,
  actor = 'Agent Bureau d’Ordre'
): Promise<MailRecord | null> {
  const db = await getDB();
  const tx = db.transaction(['mails', 'attachments'], 'readwrite');
  const mailStore = tx.objectStore('mails');
  const attStore = tx.objectStore('attachments');
  const mail = await mailStore.get(mailId);
  if (!mail) {
    await tx.done;
    return null;
  }

  const nowIso = new Date().toISOString();
  const addedIds: string[] = [];

  for (const item of files) {
    const attId = crypto.randomUUID();
    await attStore.put({
      id: attId,
      mailId,
      fileName: item.fileName,
      mimeType: item.mimeType || 'application/octet-stream',
      sizeBytes: item.file.size,
      blob: item.file,
      createdAt: nowIso,
      source: item.source,
    });
    addedIds.push(attId);
  }

  const updated: MailRecord = {
    ...mail,
    attachmentIds: [...mail.attachmentIds, ...addedIds],
    history: [
      {
        id: crypto.randomUUID(),
        timestamp: nowIso,
        action: 'Archivage de document numérisé supplémentaire',
        actor,
        department: mail.assignedService,
        details: `${addedIds.length} fichier(s) annexé(s)`,
      },
      ...mail.history,
    ],
  };

  await mailStore.put(updated);
  await tx.done;
  return updated;
}

export async function removeAttachmentFromMail(
  mailId: string,
  attachmentId: string,
  actor = 'Agent Bureau d’Ordre'
): Promise<MailRecord | null> {
  const db = await getDB();
  const tx = db.transaction(['mails', 'attachments'], 'readwrite');
  const mailStore = tx.objectStore('mails');
  const attStore = tx.objectStore('attachments');
  const mail = await mailStore.get(mailId);
  const att = await attStore.get(attachmentId);
  if (!mail) {
    await tx.done;
    return null;
  }
  await attStore.delete(attachmentId);

  const updated: MailRecord = {
    ...mail,
    attachmentIds: mail.attachmentIds.filter((id) => id !== attachmentId),
    history: [
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        action: 'Suppression de pièce numérisée',
        actor,
        department: mail.assignedService,
        details: att?.fileName,
      },
      ...mail.history,
    ],
  };

  await mailStore.put(updated);
  await tx.done;
  return updated;
}

export type CircuitTransitionKind =
  | 'dispatch'
  | 'acknowledge'
  | 'validate'
  | 'archive';

export async function recordCircuitTransition(
  mailId: string,
  kind: CircuitTransitionKind,
  params: {
    actor: string;
    departmentName?: string;
    departmentId?: string;
    personName?: string;
    note?: string;
  }
): Promise<MailRecord | null> {
  const db = await getDB();
  const existing = await db.get('mails', mailId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const circuit: MailCircuitInfo = { ...(existing.circuit ?? {}) };
  let nextStatus: MailStatus = existing.status;
  let assignedService = existing.assignedService;
  let assignedDepartmentId = existing.assignedDepartmentId;
  let action = '';
  let details = params.note?.trim() || '';

  if (kind === 'dispatch') {
    nextStatus = 'transmis';
    assignedService = params.departmentName || existing.assignedService;
    assignedDepartmentId =
      params.departmentId ?? existing.assignedDepartmentId;
    circuit.dispatchedAt = nowIso;
    circuit.dispatchedBy = params.actor;
    circuit.acknowledgedAt = undefined;
    circuit.acknowledgedBy = undefined;
    action = 'Transfert / Affectation au département';
    details = [
      `Département : ${assignedService}`,
      details ? `Note : ${details}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  } else if (kind === 'acknowledge') {
    nextStatus = 'accuse';
    const recipient = params.personName?.trim() || params.actor;
    circuit.acknowledgedAt = nowIso;
    circuit.acknowledgedBy = recipient;
    action = 'Accusé de réception confirmé';
    details = [
      `Réceptionné par : ${recipient}`,
      details ? `Obs. : ${details}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  } else if (kind === 'validate') {
    nextStatus = 'valide';
    const validator = params.personName?.trim() || params.actor;
    if (!circuit.acknowledgedAt) {
      circuit.acknowledgedAt = nowIso;
      circuit.acknowledgedBy = validator;
    }
    circuit.validatedAt = nowIso;
    circuit.validatedBy = validator;
    action = 'Validation du traitement';
    details = [
      `Validé par : ${validator}`,
      details ? `Décision : ${details}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  } else if (kind === 'archive') {
    nextStatus = 'archive';
    circuit.archivedAt = nowIso;
    circuit.archivedBy = params.actor;
    action = 'Archivage définitif au Bureau d’Ordre';
    details = details || 'Dossier classé dans les archives locales';
  }

  const entry: MailHistoryEntry = {
    id: crypto.randomUUID(),
    timestamp: nowIso,
    action,
    actor: params.actor,
    department: assignedService,
    details,
  };

  const updated: MailRecord = {
    ...existing,
    status: nextStatus,
    assignedService,
    assignedDepartmentId,
    circuit,
    history: [entry, ...existing.history],
  };

  await db.put('mails', updated);
  return updated;
}

export async function updateMailRecord(
  mailId: string,
  patch: Partial<
    Pick<
      MailRecord,
      | 'status'
      | 'priority'
      | 'subject'
      | 'correspondent'
      | 'correspondentEmail'
      | 'externalRef'
      | 'assignedService'
      | 'assignedDepartmentId'
      | 'category'
      | 'keywords'
      | 'mailDate'
      | 'transferReceiptDate'
      | 'dueDate'
      | 'notes'
    >
  >,
  actionLabel: string,
  details?: string,
  actor = 'Agent Bureau d’Ordre'
): Promise<MailRecord | null> {
  const db = await getDB();
  const existing = await db.get('mails', mailId);
  if (!existing) return null;

  const historyEntry: MailHistoryEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    action: actionLabel,
    actor,
    department: patch.assignedService ?? existing.assignedService,
    details,
  };

  const updated: MailRecord = {
    ...existing,
    ...patch,
    history: [historyEntry, ...existing.history],
  };

  await db.put('mails', updated);
  return updated;
}

export async function appendMailHistory(
  mailId: string,
  action: string,
  details?: string,
  actor = 'Agent Bureau d’Ordre'
): Promise<MailRecord | null> {
  const db = await getDB();
  const existing = await db.get('mails', mailId);
  if (!existing) return null;

  const updated: MailRecord = {
    ...existing,
    history: [
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        action,
        actor,
        department: existing.assignedService,
        details,
      },
      ...existing.history,
    ],
  };
  await db.put('mails', updated);
  return updated;
}

export async function deleteMailRecord(mailId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['mails', 'attachments'], 'readwrite');
  const attStore = tx.objectStore('attachments');
  const attKeys = await attStore.index('by-mailId').getAllKeys(mailId);
  for (const key of attKeys) {
    await attStore.delete(key);
  }
  await tx.objectStore('mails').delete(mailId);
  await tx.done;
}

export async function getWorkstationStats(): Promise<{
  totalMails: number;
  totalAttachments: number;
  totalBytes: number;
}> {
  const db = await getDB();
  const [mailsCount, attachments] = await Promise.all([
    db.count('mails'),
    db.getAll('attachments'),
  ]);
  const totalBytes = attachments.reduce(
    (sum, a) => sum + (a.sizeBytes || 0),
    0
  );
  return {
    totalMails: mailsCount,
    totalAttachments: attachments.length,
    totalBytes,
  };
}

export function buildRegistryCsv(mails: MailRecord[]): string {
  const escapeCell = (val: string | undefined) => {
    const text = (val ?? '').replace(/\r?\n/g, ' ');
    return `"${text.replace(/"/g, '""')}"`;
  };
  const headers = [
    "N° d'Ordre",
    'Sens',
    'Statut',
    'Priorité',
    'Désignation',
    'Date du courrier',
    'Date réception transfert',
    'Date enregistrement',
    'Expéditeur / Destinataire',
    'Courriel',
    'Réf. externe',
    'Objet',
    'Département affectataire',
    'Échéance',
    'Accusé de réception',
    'Validation',
    'Pièces jointes',
    'Mots-clés',
  ];

  const rows = mails.map((m) =>
    [
      m.orderNumber,
      m.direction,
      m.status,
      m.priority,
      m.category,
      m.mailDate,
      m.transferReceiptDate ?? '',
      m.registeredAt,
      m.correspondent,
      m.correspondentEmail ?? '',
      m.externalRef ?? '',
      m.subject,
      m.assignedService,
      m.dueDate ?? '',
      m.circuit?.acknowledgedAt
        ? `${m.circuit.acknowledgedAt.slice(0, 10)} (${m.circuit.acknowledgedBy ?? ''})`
        : '',
      m.circuit?.validatedAt
        ? `${m.circuit.validatedAt.slice(0, 10)} (${m.circuit.validatedBy ?? ''})`
        : '',
      String(m.attachmentIds.length),
      m.keywords.join('; '),
    ]
      .map(escapeCell)
      .join(';')
  );

  return '\uFEFF' + [headers.map(escapeCell).join(';'), ...rows].join('\n');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export async function exportWorkstationBackup(): Promise<WorkstationBackupBundle> {
  const db = await getDB();
  const [mails, attachments, sequences, settings, departments] =
    await Promise.all([
      db.getAll('mails'),
      db.getAll('attachments'),
      db.getAll('sequences'),
      getSettings(),
      listDepartments(),
    ]);

  const serializedAttachments: BackupAttachmentSerialized[] = [];
  for (const att of attachments) {
    serializedAttachments.push({
      id: att.id,
      mailId: att.mailId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      base64Data: await blobToBase64(att.blob),
      createdAt: att.createdAt,
      source: att.source,
    });
  }

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings,
    departments,
    sequences,
    mails,
    attachments: serializedAttachments,
  };
}

export async function restoreWorkstationBackup(
  bundle: WorkstationBackupBundle,
  mode: 'merge' | 'replace'
): Promise<{ importedMails: number; importedAttachments: number }> {
  if (
    !bundle ||
    typeof bundle !== 'object' ||
    !Array.isArray(bundle.mails) ||
    !Array.isArray(bundle.attachments)
  ) {
    throw new Error('Format de fichier de sauvegarde invalide.');
  }

  const db = await getDB();
  const tx = db.transaction(
    ['mails', 'attachments', 'sequences', 'settings', 'departments'],
    'readwrite'
  );

  if (mode === 'replace') {
    await tx.objectStore('mails').clear();
    await tx.objectStore('attachments').clear();
    await tx.objectStore('sequences').clear();
    if (Array.isArray(bundle.departments)) {
      await tx.objectStore('departments').clear();
    }
  }

  if (bundle.settings) {
    await tx
      .objectStore('settings')
      .put({ key: 'workstation', data: bundle.settings });
  }

  if (Array.isArray(bundle.departments)) {
    const deptStore = tx.objectStore('departments');
    for (const dept of bundle.departments) {
      await deptStore.put(dept);
    }
  }

  const seqStore = tx.objectStore('sequences');
  if (Array.isArray(bundle.sequences)) {
    for (const seq of bundle.sequences) {
      const existing = await seqStore.get(seq.key);
      const maxVal = Math.max(existing?.value ?? 0, seq.value ?? 0);
      await seqStore.put({ key: seq.key, value: maxVal });
    }
  }

  const mailStore = tx.objectStore('mails');
  for (const mail of bundle.mails) {
    await mailStore.put(mail);
  }

  const attStore = tx.objectStore('attachments');
  for (const att of bundle.attachments) {
    await attStore.put({
      id: att.id,
      mailId: att.mailId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      blob: base64ToBlob(att.base64Data, att.mimeType),
      createdAt: att.createdAt,
      source: att.source,
    });
  }

  await tx.done;
  return {
    importedMails: bundle.mails.length,
    importedAttachments: bundle.attachments.length,
  };
}
