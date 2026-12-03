import { format, isValid, parseISO } from 'date-fns';

export function todayIsoDate(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function formatDisplayDate(isoOrDate: string | undefined | null): string {
  if (!isoOrDate) return '—';
  const parsed = parseISO(isoOrDate);
  if (!isValid(parsed)) return isoOrDate;
  return format(parsed, 'dd MMM yyyy');
}

export function formatTimestampDisplay(iso: string | undefined | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return format(parsed, 'dd MMM yyyy, hh:mm a');
}

export function formatTimeOnly(iso: string | undefined | null): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return format(parsed, 'hh:mm a');
}

export function formatLiveDateTime(date: Date = new Date()): string {
  return format(date, 'dd MMM yyyy, hh:mm a');
}

export function getFinancialYearRangeLabel(financialYear: string, startMonth = 4): string {
  const match = /^(\d{4})-(\d{2})$/.exec(financialYear.trim());
  if (!match) return financialYear;
  const startYear = Number(match[1]);
  const startDate = new Date(startYear, startMonth - 1, 1);
  const endDate = new Date(startYear + 1, startMonth - 1, 0);
  return `${format(startDate, 'dd MMM yyyy')} – ${format(endDate, 'dd MMM yyyy')}`;
}

export function sanitizeFileNameSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'invoice';
}

export function formatInvoiceDisplayNumber(inv: {
  status: string;
  invoiceNumber: string | null;
  cancelledInvoiceNumber?: string | null;
}): string {
  if (inv.invoiceNumber) return inv.invoiceNumber;
  if (inv.status === 'CANCELLED' && inv.cancelledInvoiceNumber) {
    return `${inv.cancelledInvoiceNumber} (Cancelled)`;
  }
  return 'Draft Invoice';
}
