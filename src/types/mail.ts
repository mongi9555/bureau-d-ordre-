export type MailDirection = 'arrivee' | 'depart' | 'interne';

export type MailStatus =
  | 'enregistre'
  | 'affecte'
  | 'transmis'
  | 'accuse'
  | 'en_cours'
  | 'traite'
  | 'valide'
  | 'archive';

export type MailPriority = 'normale' | 'urgente' | 'confidentielle';

export interface MailHistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  department?: string;
  details?: string;
}

export interface MailCircuitInfo {
  dispatchedAt?: string;
  dispatchedBy?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  validatedAt?: string;
  validatedBy?: string;
  archivedAt?: string;
  archivedBy?: string;
}

export interface StaDepartment {
  id: string;
  code: string;
  name: string;
  headName: string;
  email: string;
  phone: string;
  officeLocation: string;
  defaultSlaDays: number;
}

export interface GmailContext {
  messageId: string;
  threadId: string;
  fromEmail: string;
  fromName?: string;
  subject: string;
  receivedAt: string;
  snippet?: string;
  bodyText?: string;
  rfcMessageIdHeader?: string;
}

export interface MailRecord {
  id: string;
  orderNumber: string;
  year: number;
  sequenceNumber: number;
  direction: MailDirection;
  status: MailStatus;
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
  registeredAt: string;
  dueDate?: string;
  notes?: string;
  gmailContext?: GmailContext;
  attachmentIds: string[];
  circuit?: MailCircuitInfo;
  history: MailHistoryEntry[];
}

export interface ScannedAttachment {
  id: string;
  mailId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  createdAt: string;
  source: 'scan_local' | 'gmail_pj';
}

export interface WorkstationSettings {
  organizationName: string;
  bureauLabel: string;
  agentName: string;
  services: string[];
  categories: string[];
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageItem {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  fromEmail: string;
  fromName: string;
  to: string;
  date: string;
  isoDate: string;
  snippet: string;
  bodyText: string;
  rfcMessageIdHeader?: string;
  labelIds: string[];
  attachments: GmailAttachmentMeta[];
}

export interface BackupAttachmentSerialized {
  id: string;
  mailId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
  createdAt: string;
  source: 'scan_local' | 'gmail_pj';
}

export interface WorkstationBackupBundle {
  version: number;
  exportedAt: string;
  settings: WorkstationSettings;
  departments?: StaDepartment[];
  sequences: Array<{ key: string; value: number }>;
  mails: MailRecord[];
  attachments: BackupAttachmentSerialized[];
}
