import type { GmailAttachmentMeta, GmailMessageItem } from '../types/mail';

export class GmailAuthExpiredError extends Error {
  constructor(message = 'La session Gmail a expiré. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailPart[];
}

interface GmailMessageRaw {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

function decodeBase64UrlToUint8Array(base64Url: string): Uint8Array {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlUtf8(base64Url: string): string {
  const bytes = decodeBase64UrlToUint8Array(base64Url);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function encodeUint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeMimeHeader(value: string): string {
  // Encode non-ASCII subjects safely using RFC 2047 UTF-8 Base64
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${encodeUtf8ToBase64(value)}?=`;
}

function getHeader(
  headers: Array<{ name: string; value: string }> | undefined,
  name: string
): string {
  if (!headers) return '';
  const match = headers.find(
    (h) => h.name.toLowerCase() === name.toLowerCase()
  );
  return match?.value ?? '';
}

function parseFromHeader(rawFrom: string): { name: string; email: string } {
  const angleMatch = rawFrom.match(/^(.*?)\s*<([^>]+)>$/);
  if (angleMatch) {
    const cleanName = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim();
    return { name: cleanName || email, email };
  }
  const clean = rawFrom.trim();
  return { name: clean, email: clean };
}

function extractBodyAndAttachments(part: GmailPart | undefined): {
  plainText: string;
  htmlText: string;
  attachments: GmailAttachmentMeta[];
} {
  let plainText = '';
  let htmlText = '';
  const attachments: GmailAttachmentMeta[] = [];

  const walk = (node: GmailPart | undefined) => {
    if (!node) return;
    if (node.filename && node.body?.attachmentId) {
      attachments.push({
        attachmentId: node.body.attachmentId,
        filename: node.filename,
        mimeType: node.mimeType || 'application/octet-stream',
        size: node.body.size || 0,
      });
    } else if (node.mimeType === 'text/plain' && node.body?.data && !plainText) {
      plainText = decodeBase64UrlUtf8(node.body.data);
    } else if (node.mimeType === 'text/html' && node.body?.data && !htmlText) {
      htmlText = decodeBase64UrlUtf8(node.body.data);
    }

    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  };

  walk(part);
  return { plainText, htmlText, attachments };
}

function htmlToPlainText(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body?.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

async function gmailFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new GmailAuthExpiredError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Erreur API Gmail (${res.status}) : ${errText || res.statusText}`
    );
  }
  return res;
}

export async function fetchGmailMessages(
  accessToken: string,
  options: { query?: string; maxResults?: number; pageToken?: string } = {}
): Promise<{ messages: GmailMessageItem[]; nextPageToken?: string }> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 20));
  if (options.query?.trim()) {
    params.set('q', options.query.trim());
  } else {
    params.set('labelIds', 'INBOX');
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listRes = await gmailFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
  };

  if (!listData.messages || listData.messages.length === 0) {
    return { messages: [], nextPageToken: undefined };
  }

  const details = await Promise.all(
    listData.messages.map(async (item) => {
      const msgRes = await gmailFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
        accessToken
      );
      return (await msgRes.json()) as GmailMessageRaw;
    })
  );

  const parsed: GmailMessageItem[] = details.map((raw) => {
    const headers = raw.payload?.headers;
    const subject = getHeader(headers, 'Subject') || '(Sans objet)';
    const fromRaw = getHeader(headers, 'From');
    const toRaw = getHeader(headers, 'To');
    const dateHeader = getHeader(headers, 'Date');
    const rfcMessageIdHeader = getHeader(headers, 'Message-ID') || getHeader(headers, 'Message-Id');
    const { name: fromName, email: fromEmail } = parseFromHeader(fromRaw);
    const { plainText, htmlText, attachments } = extractBodyAndAttachments(
      raw.payload
    );

    const internalMs = raw.internalDate
      ? Number(raw.internalDate)
      : Date.parse(dateHeader) || Date.now();
    const isoDate = new Date(internalMs).toISOString();

    return {
      id: raw.id,
      threadId: raw.threadId,
      subject,
      from: fromRaw,
      fromEmail,
      fromName,
      to: toRaw,
      date: dateHeader,
      isoDate,
      snippet: raw.snippet ?? '',
      bodyText: plainText || (htmlText ? htmlToPlainText(htmlText) : raw.snippet ?? ''),
      rfcMessageIdHeader: rfcMessageIdHeader || undefined,
      labelIds: raw.labelIds ?? [],
      attachments,
    };
  });

  return {
    messages: parsed,
    nextPageToken: listData.nextPageToken,
  };
}

export async function downloadGmailAttachment(
  accessToken: string,
  messageId: string,
  attachmentMeta: GmailAttachmentMeta
): Promise<File> {
  const res = await gmailFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/attachments/${attachmentMeta.attachmentId}`,
    accessToken
  );
  const json = (await res.json()) as { data?: string };
  if (!json.data) {
    throw new Error(
      `Pièce jointe vide pour "${attachmentMeta.filename}".`
    );
  }
  const bytes = decodeBase64UrlToUint8Array(json.data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], attachmentMeta.filename, {
    type: attachmentMeta.mimeType || 'application/octet-stream',
  });
}

export interface SendGmailReplyParams {
  to: string;
  subject: string;
  bodyText: string;
  threadId?: string;
  inReplyTo?: string;
  attachments?: Array<{
    fileName: string;
    mimeType: string;
    blob: Blob;
  }>;
}

function blobToBase64Lines(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      const rawB64 = idx >= 0 ? str.slice(idx + 1) : str;
      const wrapped = rawB64.match(/.{1,76}/g)?.join('\r\n') ?? rawB64;
      resolve(wrapped);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function sendGmailReply(
  accessToken: string,
  params: SendGmailReplyParams
): Promise<{ id: string; threadId: string }> {
  const boundary = `bo_boundary_${crypto.randomUUID().replace(/-/g, '')}`;
  const headerLines = [
    `To: ${params.to}`,
    `Subject: ${encodeMimeHeader(params.subject)}`,
    'MIME-Version: 1.0',
  ];

  if (params.inReplyTo) {
    headerLines.push(`In-Reply-To: ${params.inReplyTo}`);
    headerLines.push(`References: ${params.inReplyTo}`);
  }

  let mimeMessage = '';
  const hasAttachments = params.attachments && params.attachments.length > 0;

  if (!hasAttachments) {
    headerLines.push('Content-Type: text/plain; charset="UTF-8"');
    headerLines.push('Content-Transfer-Encoding: base64');
    mimeMessage =
      headerLines.join('\r\n') +
      '\r\n\r\n' +
      encodeUtf8ToBase64(params.bodyText);
  } else {
    headerLines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    const parts: string[] = [];
    parts.push(
      `--${boundary}\r\n` +
        'Content-Type: text/plain; charset="UTF-8"\r\n' +
        'Content-Transfer-Encoding: base64\r\n\r\n' +
        encodeUtf8ToBase64(params.bodyText)
    );

    for (const att of params.attachments ?? []) {
      const b64 = await blobToBase64Lines(att.blob);
      const safeName = att.fileName.replace(/"/g, "'");
      parts.push(
        `--${boundary}\r\n` +
          `Content-Type: ${att.mimeType || 'application/octet-stream'}; name="${safeName}"\r\n` +
          'Content-Transfer-Encoding: base64\r\n' +
          `Content-Disposition: attachment; filename="${safeName}"\r\n\r\n` +
          b64
      );
    }

    mimeMessage =
      headerLines.join('\r\n') +
      '\r\n\r\n' +
      parts.join('\r\n') +
      `\r\n--${boundary}--`;
  }

  const rawBytes = new TextEncoder().encode(mimeMessage);
  const rawEncoded = encodeUint8ArrayToBase64Url(rawBytes);

  const res = await gmailFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        raw: rawEncoded,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      }),
    }
  );

  return (await res.json()) as { id: string; threadId: string };
}
