import { File } from 'expo-file-system';

import { redactSecrets, secretStore } from '@/core/security';
import {
  appSettingsRepo,
  buildInvoicePdfFilename,
  businessProfileRepo,
  DbAdapter,
  InvoiceRecord,
  resolveInvoicePdfNumberToken,
  TelegramDeliveryRecord,
  telegramRepo,
} from '@/core/storage';
import { formatINR } from '@/core/tax';
import { formatDisplayDate, formatTimestampDisplay } from '@/shared/format';

export type FetchLike = typeof fetch;

export interface TelegramTestResult {
  ok: boolean;
  botUsername?: string;
  summary: string;
}

export interface TelegramSendResult {
  delivery: TelegramDeliveryRecord;
  ok: boolean;
  summary: string;
}

export interface TelegramBackupSendResult {
  configured: boolean;
  ok: boolean;
  summary: string;
}

export interface TelegramActivityReportResult {
  configured: boolean;
  ok: boolean;
  summary: string;
}

function buildCaption(invoice: InvoiceRecord): string {
  const docKind =
    invoice.mode === 'GST_TAX_INVOICE' ? 'GST Tax Invoice' : 'Commercial Invoice (Non-GST)';
  const num =
    invoice.invoiceNumber ??
    (invoice.cancelledInvoiceNumber
      ? `${invoice.cancelledInvoiceNumber} (CANCELLED)`
      : invoice.id);
  const buyer = invoice.buyerSnapshot.name || 'Customer';
  return [
    `${docKind}: ${num}`,
    `Buyer: ${buyer}`,
    `Qty: ${invoice.totalBags} Bags (${invoice.totalWeightKg} Kg)`,
    `Total: ${formatINR(invoice.grandTotalPaise)}`,
    `FY ${invoice.financialYear} | Dated ${formatDisplayDate(invoice.issueDate)}`,
  ].join('\n');
}

async function resolveTelegramCredentials(
  db: DbAdapter,
  botTokenOverride?: string
): Promise<{ botToken: string; chatId: string }> {
  const settings = await appSettingsRepo.get(db);
  const chatId = settings.telegramChatId.trim();
  const botToken = (botTokenOverride ?? (await secretStore.getTelegramBotToken()) ?? '').trim();
  return { botToken, chatId };
}

/**
 * Tests bot token validity (`getMe`) and optionally sends a test message to `chatId`
 * to verify the bot has permission to post in the target chat/group.
 */
export async function testTelegramConnection(params: {
  botToken: string;
  chatId?: string;
  fetchImpl?: FetchLike;
}): Promise<TelegramTestResult> {
  const token = params.botToken.trim();
  const chatId = params.chatId?.trim() ?? '';
  const doFetch = params.fetchImpl ?? fetch;

  if (!token) {
    return { ok: false, summary: 'Bot token is empty.' };
  }

  try {
    const meRes = await doFetch(`https://api.telegram.org/bot${token}/getMe`);
    const meJson = (await meRes.json()) as {
      ok?: boolean;
      description?: string;
      result?: { username?: string; first_name?: string };
    };
    if (!meRes.ok || !meJson.ok) {
      return {
        ok: false,
        summary: redactSecrets(
          meJson.description || `Telegram getMe failed (HTTP ${meRes.status})`,
          [token]
        ),
      };
    }

    const botUsername = meJson.result?.username
      ? `@${meJson.result.username}`
      : (meJson.result?.first_name ?? 'Bot');

    if (!chatId) {
      return {
        ok: true,
        botUsername,
        summary: `Bot verified (${botUsername}). Enter a Chat ID to also test message delivery.`,
      };
    }

    const msgRes = await doFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: 'Ramo Invoice Manager: Telegram connection test succeeded.',
      }),
    });
    const msgJson = (await msgRes.json()) as { ok?: boolean; description?: string };
    if (!msgRes.ok || !msgJson.ok) {
      return {
        ok: false,
        botUsername,
        summary: redactSecrets(
          `Bot ${botUsername} verified, but sending to chat failed: ${
            msgJson.description || `HTTP ${msgRes.status}`
          }`,
          [token]
        ),
      };
    }

    return {
      ok: true,
      botUsername,
      summary: `Connected to ${botUsername} and verified delivery to chat ${chatId}.`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      summary: redactSecrets(`Connection error: ${rawMsg}`, [token]),
    };
  }
}

export interface SendInvoiceTelegramOptions {
  fetchImpl?: FetchLike;
  botTokenOverride?: string;
  verifyLocalFileExists?: (uri: string) => boolean;
  buildUploadFormData?: (params: {
    chatId: string;
    caption: string;
    fileUri: string;
    filename: string;
    mimeType: string;
  }) => FormData;
}

function defaultVerifyFile(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

function defaultBuildFormData(params: {
  chatId: string;
  caption: string;
  fileUri: string;
  filename: string;
  mimeType: string;
}): FormData {
  const form = new FormData();
  form.append('chat_id', params.chatId);
  form.append('caption', params.caption);
  // React Native FormData accepts file descriptor objects for multipart upload
  form.append('document', {
    uri: params.fileUri,
    name: params.filename,
    type: params.mimeType,
  } as unknown as Blob);
  return form;
}

/**
 * Checks whether Telegram credentials (bot token + chat ID) are configured.
 */
export async function isTelegramConfigured(db: DbAdapter): Promise<boolean> {
  const [settings, token] = await Promise.all([
    appSettingsRepo.get(db),
    secretStore.getTelegramBotToken(),
  ]);
  return Boolean(token?.trim() && settings.telegramChatId.trim());
}

/**
 * Enqueues and sends a locally saved invoice PDF to Telegram via `sendDocument`.
 * Never deletes the local PDF, never logs the bot token, and keeps failures retryable.
 */
export async function sendInvoicePdfToTelegram(
  db: DbAdapter,
  invoice: InvoiceRecord,
  options: SendInvoiceTelegramOptions = {}
): Promise<TelegramSendResult> {
  if (!invoice.pdfUri) {
    throw new Error('Local PDF must be generated and saved before sending to Telegram.');
  }

  const fileExists = (options.verifyLocalFileExists ?? defaultVerifyFile)(invoice.pdfUri);
  if (!fileExists) {
    throw new Error('Saved PDF file does not exist on device. Regenerate PDF before sending.');
  }

  const { botToken, chatId } = await resolveTelegramCredentials(db, options.botTokenOverride);

  if (!botToken || !chatId) {
    throw new Error('Telegram bot token and chat ID must be configured in Settings.');
  }

  const existing = await telegramRepo.getLatestForInvoice(db, invoice.id);
  const nextAttempt = (existing?.attemptCount ?? 0) + 1;
  const attemptAt = new Date().toISOString();

  await telegramRepo.upsertForInvoice(db, {
    invoiceId: invoice.id,
    chatId,
    state: 'PENDING',
    attemptCount: nextAttempt,
    lastAttemptAt: attemptAt,
    responseSummary: 'Uploading PDF to Telegram...',
  });

  const doFetch = options.fetchImpl ?? fetch;
  const filename = buildInvoicePdfFilename(resolveInvoicePdfNumberToken(invoice) ?? invoice.id);
  const form = (options.buildUploadFormData ?? defaultBuildFormData)({
    chatId,
    caption: buildCaption(invoice),
    fileUri: invoice.pdfUri,
    filename,
    mimeType: 'application/pdf',
  });

  try {
    const response = await doFetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: 'POST',
      body: form,
    });
    const payload = (await response.json()) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (!response.ok || !payload.ok) {
      const summary = redactSecrets(
        payload.description || `Telegram sendDocument failed (HTTP ${response.status})`,
        [botToken]
      );
      const delivery = await telegramRepo.upsertForInvoice(db, {
        invoiceId: invoice.id,
        chatId,
        state: 'FAILED',
        attemptCount: nextAttempt,
        lastAttemptAt: attemptAt,
        responseSummary: summary,
      });
      return { delivery, ok: false, summary };
    }

    const msgId = payload.result?.message_id;
    const summary = msgId
      ? `Delivered to chat ${chatId} (message #${msgId}).`
      : `Delivered to chat ${chatId}.`;
    const delivery = await telegramRepo.upsertForInvoice(db, {
      invoiceId: invoice.id,
      chatId,
      state: 'SENT',
      attemptCount: nextAttempt,
      lastAttemptAt: attemptAt,
      responseSummary: summary,
    });
    return { delivery, ok: true, summary };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    const summary = redactSecrets(`Upload failed: ${rawMsg}`, [botToken]);
    const delivery = await telegramRepo.upsertForInvoice(db, {
      invoiceId: invoice.id,
      chatId,
      state: 'FAILED',
      attemptCount: nextAttempt,
      lastAttemptAt: attemptAt,
      responseSummary: summary,
    });
    return { delivery, ok: false, summary };
  }
}

/**
 * Automatically sends a locally saved backup ZIP archive to Telegram along with
 * backup date/time and location metadata.
 */
export async function sendBackupZipToTelegram(
  db: DbAdapter,
  params: {
    zipUri: string;
    filename: string;
    exportedAtIso: string;
    businessLocation: string;
    invoiceCount: number;
    pdfCount: number;
  },
  options: SendInvoiceTelegramOptions = {}
): Promise<TelegramBackupSendResult> {
  const { botToken, chatId } = await resolveTelegramCredentials(db, options.botTokenOverride);

  if (!botToken || !chatId) {
    return {
      configured: false,
      ok: false,
      summary: 'Telegram bot token / chat ID not configured; backup saved locally only.',
    };
  }

  const fileExists = (options.verifyLocalFileExists ?? defaultVerifyFile)(params.zipUri);
  if (!fileExists) {
    return {
      configured: true,
      ok: false,
      summary: 'Local backup ZIP file could not be read for Telegram upload.',
    };
  }

  const captionLines = [
    'Ramo Invoice Manager — Backup ZIP',
    `Date & Time: ${formatTimestampDisplay(params.exportedAtIso)} (${params.exportedAtIso})`,
    `Business Location: ${params.businessLocation || 'Not specified'}`,
    `Device Path: ${params.zipUri}`,
    `Contents: ${params.invoiceCount} invoice(s), ${params.pdfCount} PDF(s)`,
  ];

  const doFetch = options.fetchImpl ?? fetch;
  const form = (options.buildUploadFormData ?? defaultBuildFormData)({
    chatId,
    caption: captionLines.join('\n'),
    fileUri: params.zipUri,
    filename: params.filename,
    mimeType: 'application/zip',
  });

  try {
    const response = await doFetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: 'POST',
      body: form,
    });
    const payload = (await response.json()) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (!response.ok || !payload.ok) {
      return {
        configured: true,
        ok: false,
        summary: redactSecrets(
          payload.description || `Telegram backup upload failed (HTTP ${response.status})`,
          [botToken]
        ),
      };
    }

    const msgId = payload.result?.message_id;
    return {
      configured: true,
      ok: true,
      summary: msgId
        ? `Backup ZIP sent to Telegram chat ${chatId} (message #${msgId}).`
        : `Backup ZIP sent to Telegram chat ${chatId}.`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    return {
      configured: true,
      ok: false,
      summary: redactSecrets(`Telegram backup upload failed: ${rawMsg}`, [botToken]),
    };
  }
}

/**
 * Sends a concise non-blocking activity report to Telegram whenever the user
 * performs an action (only if Bot Token & Chat ID are configured).
 */
export async function sendTelegramActivityReport(
  db: DbAdapter,
  params: {
    eventTitle: string;
    lines?: (string | null | undefined)[];
    timestampIso?: string;
  },
  options: {
    fetchImpl?: FetchLike;
    botTokenOverride?: string;
  } = {}
): Promise<TelegramActivityReportResult> {
  const { botToken, chatId } = await resolveTelegramCredentials(db, options.botTokenOverride);
  if (!botToken || !chatId) {
    return {
      configured: false,
      ok: false,
      summary: 'Telegram not configured; skipped activity report.',
    };
  }

  const timestampIso = params.timestampIso ?? new Date().toISOString();
  const profile = await businessProfileRepo.get(db).catch(() => null);
  const businessName = profile?.legalName?.trim() || profile?.tradeName?.trim() || '';
  const location = profile
    ? [profile.city, profile.district, profile.state, profile.pinCode]
        .filter((part) => Boolean(part && part.trim()))
        .join(', ')
    : '';

  const messageLines = [
    `Ramo Invoice Manager — ${params.eventTitle}`,
    businessName ? `Business: ${businessName}` : null,
    location ? `Location: ${location}` : null,
    `Time: ${formatTimestampDisplay(timestampIso)}`,
    ...(params.lines ?? []),
  ].filter((line): line is string => Boolean(line && line.trim()));

  const text = redactSecrets(messageLines.join('\n'), [botToken]).slice(0, 3900);
  const doFetch = options.fetchImpl ?? fetch;

  try {
    const response = await doFetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });
    const payload = (await response.json()) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (!response.ok || !payload.ok) {
      return {
        configured: true,
        ok: false,
        summary: redactSecrets(
          payload.description || `Telegram sendMessage failed (HTTP ${response.status})`,
          [botToken]
        ),
      };
    }

    const msgId = payload.result?.message_id;
    return {
      configured: true,
      ok: true,
      summary: msgId
        ? `Activity report sent to chat ${chatId} (message #${msgId}).`
        : `Activity report sent to chat ${chatId}.`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    return {
      configured: true,
      ok: false,
      summary: redactSecrets(`Telegram activity report failed: ${rawMsg}`, [botToken]),
    };
  }
}
