import { Directory, File } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  buildInvoicePdfFilename,
  DbAdapter,
  getFinancialYearInvoiceDirectory,
  getInvoicePdfTargetFile,
  InvoiceRecord,
  invoicesRepo,
  resolveInvoicePdfNumberToken,
} from '@/core/storage';

import { resolveLogoDataUri } from './logoLoader';
import { renderInvoiceHtml } from './templates';

export interface PdfGenerationResult {
  pdfUri: string;
  fileSize: number;
}

export async function buildInvoicePreviewHtml(invoice: InvoiceRecord): Promise<string> {
  const logoDataUri = await resolveLogoDataUri(invoice.supplierSnapshot.logoUri);
  return renderInvoiceHtml(invoice, {
    logoDataUri,
    isDraftPreview: invoice.status === 'DRAFT',
  });
}

async function persistPrintedPdf(
  printResult: Print.FilePrintResult,
  targetFile: File
): Promise<void> {
  if (targetFile.exists) {
    try {
      targetFile.delete();
    } catch {
      // Overwrite below if delete is not needed
    }
  }

  if (printResult.base64 && printResult.base64.length > 0) {
    targetFile.create({ intermediates: true, overwrite: true });
    await targetFile.write(printResult.base64, { encoding: 'base64' });
    return;
  }

  if (printResult.uri) {
    // Fallback 1: Legacy copyAsync handles cache-to-document copies cleanly on Android
    try {
      await LegacyFS.copyAsync({
        from: printResult.uri,
        to: targetFile.uri,
      });
      if (targetFile.exists) return;
    } catch {
      // Fallback 2: read bytes & write directly
    }

    const tempFile = new File(printResult.uri);
    const bytes = await tempFile.bytes();
    targetFile.create({ intermediates: true, overwrite: true });
    await targetFile.write(bytes);
    return;
  }

  throw new Error('PDF printer returned neither base64 data nor a file URI.');
}

/**
 * Generates an A4 PDF for an issued (or cancelled) invoice, persists it to the
 * app-private financial-year directory, and updates the invoice's `pdfUri`.
 * If PDF generation or file persistence fails, the issued invoice number is preserved
 * and the error is recorded for one-tap regeneration.
 */
export async function generateAndPersistInvoicePdf(
  db: DbAdapter,
  invoice: InvoiceRecord
): Promise<PdfGenerationResult> {
  const numberToken = resolveInvoicePdfNumberToken(invoice);
  if (!numberToken) {
    throw new Error('Cannot persist permanent PDF without an issued invoice number.');
  }

  try {
    const html = await buildInvoicePreviewHtml(invoice);
    const printResult = await Print.printToFileAsync({
      html,
      base64: true,
      width: 595,
      height: 842,
    });

    if (!printResult?.uri && !printResult?.base64) {
      throw new Error('PDF printer returned an empty result.');
    }

    getFinancialYearInvoiceDirectory(invoice.financialYear);
    const targetFile = getInvoicePdfTargetFile(invoice.financialYear, numberToken);

    await persistPrintedPdf(printResult, targetFile);

    if (printResult.uri) {
      try {
        const tempFile = new File(printResult.uri);
        if (tempFile.exists && tempFile.uri !== targetFile.uri) {
          tempFile.delete();
        }
      } catch {
        // Ignore temp cache cleanup failure
      }
    }

    if (!targetFile.exists) {
      throw new Error('PDF file could not be verified on local storage after writing.');
    }

    await invoicesRepo.attachPdf(db, invoice.id, targetFile.uri);

    return {
      pdfUri: targetFile.uri,
      fileSize: targetFile.size,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PDF generation failed';
    await invoicesRepo.markPdfFailed(db, invoice.id, message);
    throw err;
  }
}

export function doesPdfFileExist(pdfUri: string | null | undefined): boolean {
  if (!pdfUri) return false;
  try {
    return new File(pdfUri).exists;
  } catch {
    return false;
  }
}

export async function shareInvoicePdf(
  pdfUri: string,
  invoiceNumber?: string | null
): Promise<void> {
  const file = new File(pdfUri);
  if (!file.exists) {
    throw new Error('Saved PDF file not found on device. Tap Regenerate PDF first.');
  }
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this platform.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: invoiceNumber ? `Share Invoice ${invoiceNumber}` : 'Share Invoice PDF',
  });
}

export async function openInvoicePdf(
  pdfUri: string,
  invoiceNumber?: string | null
): Promise<void> {
  const file = new File(pdfUri);
  if (!file.exists) {
    throw new Error('Saved PDF file not found on device. Tap Regenerate PDF first.');
  }
  if (Platform.OS === 'android' || Platform.OS === 'ios') {
    try {
      const canPreview = await file.canPreview();
      if (canPreview) {
        await file.preview({
          mimeType: 'application/pdf',
          title: invoiceNumber ?? 'Invoice PDF',
        });
        return;
      }
    } catch {
      // Fall back to Share sheet if native viewer intent fails
    }
  }
  await shareInvoicePdf(pdfUri, invoiceNumber);
}

/**
 * Exports a copy of the saved PDF to a user-selected Android Documents/Downloads directory
 * using Android's Storage Access Framework (`Directory.pickDirectoryAsync`).
 */
export async function exportPdfCopyToPickedFolder(
  pdfUri: string,
  invoiceNumber: string
): Promise<string> {
  const sourceFile = new File(pdfUri);
  if (!sourceFile.exists) {
    throw new Error('Saved PDF file not found on device.');
  }
  const pickedDir = await Directory.pickDirectoryAsync();
  const filename = buildInvoicePdfFilename(invoiceNumber);
  const destFile = pickedDir.createFile(filename, 'application/pdf');
  const b64 = await sourceFile.base64();
  await destFile.write(b64, { encoding: 'base64' });
  return destFile.uri;
}
