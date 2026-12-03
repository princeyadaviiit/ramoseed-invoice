import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';
import { z } from 'zod';

import {
  appSettingsRepo,
  AppSettings,
  buildInvoicePdfFilename,
  BusinessProfile,
  businessProfileRepo,
  DbAdapter,
  getBackupsDirectory,
  getInvoicePdfTargetFile,
  InvoiceRecord,
  invoicesRepo,
  partiesRepo,
  Party,
  Product,
  productsRepo,
  resolveInvoicePdfNumberToken,
  ReusableInvoiceNumber,
  TelegramDeliveryRecord,
  telegramRepo,
} from '@/core/storage';
import { sendBackupZipToTelegram, sendTelegramActivityReport } from '@/features/telegram';

const BackupManifestSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  appName: z.string(),
  businessProfile: z.record(z.string(), z.unknown()),
  appSettings: z.record(z.string(), z.unknown()),
  parties: z.array(z.record(z.string(), z.unknown())),
  products: z.array(z.record(z.string(), z.unknown())),
  sequences: z.array(
    z.object({
      financialYear: z.string(),
      series: z.string(),
      lastSequence: z.number().int().nonnegative(),
    })
  ),
  reusableNumbers: z
    .array(
      z.object({
        financialYear: z.string(),
        series: z.enum(['GST', 'NON_GST']),
        sequenceNumber: z.number().int().positive(),
        invoiceNumber: z.string(),
        cancelledAt: z.string(),
      })
    )
    .optional(),
  invoices: z.array(
    z.object({
      record: z.record(z.string(), z.unknown()),
      pdfArchivePath: z.string().nullable(),
    })
  ),
  telegramDeliveries: z.array(z.record(z.string(), z.unknown())),
});

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  appName: string;
  businessProfile: BusinessProfile;
  appSettings: AppSettings;
  parties: Party[];
  products: Product[];
  sequences: { financialYear: string; series: string; lastSequence: number }[];
  reusableNumbers?: ReusableInvoiceNumber[];
  invoices: {
    record: InvoiceRecord;
    pdfArchivePath: string | null;
  }[];
  telegramDeliveries: TelegramDeliveryRecord[];
}

export async function serializeDatabaseToBackupPayload(db: DbAdapter): Promise<BackupPayload> {
  const businessProfile = await businessProfileRepo.get(db);
  const appSettings = await appSettingsRepo.get(db);
  const parties = await partiesRepo.list(db);
  const products = await productsRepo.list(db);
  const sequences = await invoicesRepo.getSequences(db);
  const reusableNumbers = await invoicesRepo.getReusableNumbers(db);
  const invoices = await invoicesRepo.list(db);
  const telegramDeliveries = await telegramRepo.listAll(db, 10000);

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    appName: 'Ramo Invoice Manager',
    businessProfile,
    appSettings,
    parties,
    products,
    sequences,
    reusableNumbers,
    invoices: invoices.map((record) => {
      const pdfToken = resolveInvoicePdfNumberToken(record);
      return {
        record,
        pdfArchivePath:
          record.pdfUri && pdfToken
            ? `pdfs/${record.financialYear}/${buildInvoicePdfFilename(pdfToken)}`
            : null,
      };
    }),
    telegramDeliveries,
  };
}

export async function restoreBackupPayloadToDatabase(
  db: DbAdapter,
  rawPayload: unknown,
  resolveRestoredPdfUri?: (
    record: InvoiceRecord,
    archivePath: string | null
  ) => Promise<string | null> | string | null
): Promise<{
  restoredInvoices: number;
  restoredParties: number;
  restoredProducts: number;
}> {
  const parsed = BackupManifestSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error(
      `Invalid backup manifest: ${parsed.error.issues[0]?.message ?? 'unknown format'}`
    );
  }

  const payload = rawPayload as BackupPayload;

  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync('DELETE FROM telegram_deliveries;');
    await tx.runAsync('DELETE FROM invoice_lines;');
    await tx.runAsync('DELETE FROM invoices;');
    await tx.runAsync('DELETE FROM reusable_invoice_numbers;');
    await tx.runAsync('DELETE FROM invoice_sequences;');
    await tx.runAsync('DELETE FROM products;');
    await tx.runAsync('DELETE FROM parties;');
    await tx.runAsync('DELETE FROM app_settings;');

    await businessProfileRepo.save(tx, payload.businessProfile);
    await appSettingsRepo.save(tx, payload.appSettings);

    for (const p of payload.parties) {
      await tx.runAsync(
        `INSERT INTO parties (
          id, name, billing_address, shipping_address, state, state_code, gstin, phone, email, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          p.id,
          p.name,
          p.billingAddress,
          p.shippingAddress,
          p.state,
          p.stateCode,
          p.gstin,
          p.phone,
          p.email,
          p.createdAt,
          p.updatedAt,
        ]
      );
    }

    for (const pr of payload.products) {
      await tx.runAsync(
        `INSERT INTO products (
          id, name, description, hsn_sac, unit, default_bag_size_kg, default_rate_paise, default_gst_rate, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          pr.id,
          pr.name,
          pr.description,
          pr.hsnSac,
          pr.unit,
          pr.defaultBagSizeKg ?? 1,
          pr.defaultRatePaise,
          pr.defaultGstRate,
          pr.isActive ? 1 : 0,
          pr.createdAt,
          pr.updatedAt,
        ]
      );
    }

    for (const seq of payload.sequences) {
      await tx.runAsync(
        `INSERT INTO invoice_sequences (financial_year, series, last_sequence) VALUES (?, ?, ?);`,
        [seq.financialYear, seq.series, seq.lastSequence]
      );
    }

    for (const reuse of payload.reusableNumbers ?? []) {
      await tx.runAsync(
        `INSERT INTO reusable_invoice_numbers (
          financial_year, series, sequence_number, invoice_number, cancelled_at
        ) VALUES (?, ?, ?, ?, ?);`,
        [
          reuse.financialYear,
          reuse.series,
          reuse.sequenceNumber,
          reuse.invoiceNumber,
          reuse.cancelledAt,
        ]
      );
    }

    for (const item of payload.invoices) {
      const inv = item.record;
      const restoredPdfUri = resolveRestoredPdfUri
        ? await resolveRestoredPdfUri(inv, item.pdfArchivePath)
        : inv.pdfUri;

      await tx.runAsync(
        `INSERT INTO invoices (
          id, invoice_number, cancelled_invoice_number, series, financial_year, sequence_number, mode, status,
          issue_date, due_date, supplier_snapshot_json, buyer_id, buyer_snapshot_json,
          place_of_supply_state, place_of_supply_code, reverse_charge, delivery_note,
          payment_terms, buyer_order_no, dispatch_doc_no, dispatched_through, destination,
          invoice_discount_type, invoice_discount_value, round_off_enabled,
          total_bags, total_weight_kg,
          gross_subtotal_paise, discount_paise, taxable_value_paise,
          cgst_paise, sgst_paise, igst_paise, cess_paise, round_off_paise,
          grand_total_paise, amount_in_words, notes, pdf_uri, pdf_generated_at,
          pdf_generation_error, cancelled_at, cancellation_reason, created_at, updated_at, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          inv.id,
          inv.invoiceNumber,
          inv.cancelledInvoiceNumber ?? null,
          inv.series,
          inv.financialYear,
          inv.sequenceNumber,
          inv.mode,
          inv.status,
          inv.issueDate,
          inv.dueDate,
          JSON.stringify(inv.supplierSnapshot),
          inv.buyerId,
          JSON.stringify(inv.buyerSnapshot),
          inv.placeOfSupplyState,
          inv.placeOfSupplyCode,
          inv.reverseCharge ? 1 : 0,
          inv.deliveryNote,
          inv.paymentTerms,
          inv.buyerOrderNo,
          inv.dispatchDocNo,
          inv.dispatchedThrough,
          inv.destination,
          inv.invoiceDiscountType,
          inv.invoiceDiscountValue,
          inv.roundOffEnabled ? 1 : 0,
          inv.totalBags ?? inv.lines.reduce((s, l) => s + l.quantity, 0),
          inv.totalWeightKg ??
            inv.lines.reduce(
              (s, l) => s + (l.totalWeightKg ?? l.quantity * (l.bagSizeKg ?? 1)),
              0
            ),
          inv.grossSubtotalPaise,
          inv.discountPaise,
          inv.taxableValuePaise,
          inv.cgstPaise,
          inv.sgstPaise,
          inv.igstPaise,
          inv.cessPaise,
          inv.roundOffPaise,
          inv.grandTotalPaise,
          inv.amountInWords,
          inv.notes,
          restoredPdfUri,
          inv.pdfGeneratedAt,
          inv.pdfGenerationError,
          inv.cancelledAt,
          inv.cancellationReason,
          inv.createdAt,
          inv.updatedAt,
          inv.issuedAt,
        ]
      );

      for (const line of inv.lines) {
        const lineBagSize = line.bagSizeKg ?? 1;
        const lineWeight = line.totalWeightKg ?? line.quantity * lineBagSize;
        await tx.runAsync(
          `INSERT INTO invoice_lines (
            id, invoice_id, sort_order, product_id, description, hsn_sac, quantity, bag_size_kg, total_weight_kg, unit,
            rate_paise, discount_type, discount_value, discount_paise, taxable_value_paise,
            gst_rate, cgst_paise, sgst_paise, igst_paise, line_total_paise
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            line.id,
            inv.id,
            line.sortOrder,
            line.productId,
            line.description,
            line.hsnSac,
            line.quantity,
            lineBagSize,
            lineWeight,
            line.unit,
            line.ratePaise,
            line.discountType,
            line.discountValue,
            line.discountPaise,
            line.taxableValuePaise,
            line.gstRate,
            line.cgstPaise,
            line.sgstPaise,
            line.igstPaise,
            line.lineTotalPaise,
          ]
        );
      }
    }

    for (const tg of payload.telegramDeliveries) {
      await tx.runAsync(
        `INSERT INTO telegram_deliveries (
          id, invoice_id, chat_id, state, attempt_count, last_attempt_at, response_summary, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          tg.id,
          tg.invoiceId,
          tg.chatId,
          tg.state,
          tg.attemptCount,
          tg.lastAttemptAt,
          tg.responseSummary,
          tg.createdAt,
          tg.updatedAt,
        ]
      );
    }
  });

  return {
    restoredInvoices: payload.invoices.length,
    restoredParties: payload.parties.length,
    restoredProducts: payload.products.length,
  };
}

/**
 * Exports full SQLite data + all saved PDF files as a single ZIP archive,
 * automatically uploads the ZIP + timestamp + location to Telegram when configured,
 * and opens the Share sheet.
 */
export async function exportFullBackupZip(db: DbAdapter): Promise<{
  zipUri: string;
  invoiceCount: number;
  pdfCount: number;
  exportedAtIso: string;
  businessLocation: string;
  telegramSent: boolean;
  telegramSummary: string;
}> {
  const payload = await serializeDatabaseToBackupPayload(db);
  const zip = new JSZip();

  let pdfCount = 0;
  for (const item of payload.invoices) {
    if (item.record.pdfUri && item.pdfArchivePath) {
      const pdfFile = new File(item.record.pdfUri);
      if (pdfFile.exists) {
        const bytes = await pdfFile.bytes();
        zip.file(item.pdfArchivePath, bytes);
        pdfCount++;
      } else {
        item.pdfArchivePath = null;
      }
    }
  }

  zip.file('manifest.json', JSON.stringify(payload, null, 2));

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const exportedAtIso = payload.exportedAt;
  const stamp = exportedAtIso.replace(/[:.]/g, '-').slice(0, 19);
  const backupsDir = getBackupsDirectory();
  const filename = `ramo-backup-${stamp}.zip`;
  const outFile = new File(backupsDir, filename);
  if (outFile.exists) outFile.delete();
  outFile.create({ intermediates: true, overwrite: true });
  await outFile.write(zipBytes);

  const prof = payload.businessProfile;
  const businessLocation = [prof.city, prof.district, prof.state, prof.pinCode]
    .filter((s) => Boolean(s && s.trim()))
    .join(', ');

  const tgResult = await sendBackupZipToTelegram(db, {
    zipUri: outFile.uri,
    filename,
    exportedAtIso,
    businessLocation,
    invoiceCount: payload.invoices.length,
    pdfCount,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(outFile.uri, {
      mimeType: 'application/zip',
      dialogTitle: 'Export Ramo Invoice Backup',
    });
  }

  return {
    zipUri: outFile.uri,
    invoiceCount: payload.invoices.length,
    pdfCount,
    exportedAtIso,
    businessLocation,
    telegramSent: tgResult.ok,
    telegramSummary: tgResult.summary,
  };
}

/**
 * Lets the user pick a previously exported `.zip` backup and restores SQLite records and PDFs.
 */
export async function pickAndRestoreBackupZip(db: DbAdapter): Promise<{
  canceled: boolean;
  restoredInvoices?: number;
  restoredParties?: number;
  restoredProducts?: number;
  restoredPdfs?: number;
}> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'application/x-zip-compressed', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets?.[0]?.uri) {
    return { canceled: true };
  }

  const pickedUri = picked.assets[0].uri;
  let zip: JSZip;
  try {
    const zipFile = new File(pickedUri);
    const zipBytes = await zipFile.bytes();
    zip = await JSZip.loadAsync(zipBytes);
  } catch {
    const b64 = await LegacyFS.readAsStringAsync(pickedUri, { encoding: 'base64' });
    zip = await JSZip.loadAsync(b64, { base64: true });
  }

  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    throw new Error('Selected archive does not contain manifest.json.');
  }

  const manifestText = await manifestEntry.async('text');
  const rawPayload = JSON.parse(manifestText) as unknown;

  let restoredPdfs = 0;

  const stats = await restoreBackupPayloadToDatabase(
    db,
    rawPayload,
    async (record, archivePath) => {
      const pdfToken = resolveInvoicePdfNumberToken(record);
      if (!archivePath || !pdfToken) return null;
      const entry = zip.file(archivePath);
      if (!entry) return null;
      const pdfBytes = await entry.async('uint8array');
      const targetFile = getInvoicePdfTargetFile(record.financialYear, pdfToken);
      if (targetFile.exists) {
        try {
          targetFile.delete();
        } catch {
          // overwrite below
        }
      }
      targetFile.create({ intermediates: true, overwrite: true });
      await targetFile.write(pdfBytes);
      restoredPdfs++;
      return targetFile.uri;
    }
  );

  void sendTelegramActivityReport(db, {
    eventTitle: 'Backup Restored from ZIP',
    lines: [
      `Invoices Restored: ${stats.restoredInvoices}`,
      `PDFs Restored: ${restoredPdfs}`,
      `Customers Restored: ${stats.restoredParties}`,
      `Products Restored: ${stats.restoredProducts}`,
    ],
  });

  return {
    canceled: false,
    ...stats,
    restoredPdfs,
  };
}
