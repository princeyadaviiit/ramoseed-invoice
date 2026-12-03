import { Directory, File, Paths } from 'expo-file-system';

import { sanitizeFileNameSegment } from '@/shared/format';

export function getInvoicesRootDirectory(): Directory {
  const dir = new Directory(Paths.document, 'invoices');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function getFinancialYearInvoiceDirectory(financialYear: string): Directory {
  const safeFy = sanitizeFileNameSegment(financialYear);
  const dir = new Directory(Paths.document, 'invoices', safeFy);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function buildInvoicePdfFilename(invoiceNumber: string): string {
  const safeNum = sanitizeFileNameSegment(invoiceNumber);
  return `Ramo-${safeNum}.pdf`;
}

export function resolveInvoicePdfNumberToken(inv: {
  id: string;
  status: string;
  invoiceNumber: string | null;
  cancelledInvoiceNumber?: string | null;
}): string | null {
  if (inv.invoiceNumber) return inv.invoiceNumber;
  if (inv.status === 'CANCELLED' && inv.cancelledInvoiceNumber) {
    return `CANCELLED-${inv.cancelledInvoiceNumber}-${inv.id.slice(-6)}`;
  }
  return null;
}

export function getInvoicePdfTargetFile(financialYear: string, invoiceNumber: string): File {
  const dir = getFinancialYearInvoiceDirectory(financialYear);
  return new File(dir, buildInvoicePdfFilename(invoiceNumber));
}

export function getBackupsDirectory(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}
