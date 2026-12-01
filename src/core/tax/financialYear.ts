import { InvoiceMode } from './types';

export const MAX_GST_INVOICE_NUMBER_LENGTH = 16;

/**
 * Computes Indian Financial Year string ("YYYY-YY") for a given date.
 * By default startMonth = 4 (April 1 to March 31).
 */
export function getFinancialYear(dateInput: Date | string, startMonth = 4): string {
  const date = typeof dateInput === 'string' ? parseIsoDateSafe(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date for financial year calculation: ${String(dateInput)}`);
  }

  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  const fyStartYear = month >= startMonth ? year : year - 1;
  const fyEndShort = ((fyStartYear + 1) % 100).toString().padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
}

/**
 * Compact financial year token ("YY-YY", e.g., "26-27") so invoice numbers fit comfortably
 * within CGST Rule 46's 16-character limit.
 */
export function getCompactFinancialYear(financialYear: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(financialYear.trim());
  if (!match) return financialYear;
  return `${match[1].slice(2)}-${match[2]}`;
}

function parseIsoDateSafe(value: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  return new Date(value);
}

export interface NextInvoiceNumberOptions {
  seriesPrefix: string;
  financialYear: string;
  currentCounter: number;
  padLength?: number;
}

export interface NextInvoiceNumberResult {
  sequence: number;
  invoiceNumber: string;
  exceedsRule46Length: boolean;
}

/**
 * Generates the next sequential invoice number for a given series and financial year.
 * Default format: "<PREFIX>/<YY-YY>/<0001>" (e.g. "RMG/26-27/0001", 14 chars <= 16 chars).
 */
export function nextInvoiceNumber({
  seriesPrefix,
  financialYear,
  currentCounter,
  padLength = 4,
}: NextInvoiceNumberOptions): NextInvoiceNumberResult {
  const cleanPrefix = sanitizePrefix(seriesPrefix);
  const sequence = Math.max(0, Math.floor(currentCounter)) + 1;
  const paddedSeq = sequence.toString().padStart(padLength, '0');
  const compactFy = getCompactFinancialYear(financialYear);
  const invoiceNumber = `${cleanPrefix}/${compactFy}/${paddedSeq}`;
  return {
    sequence,
    invoiceNumber,
    exceedsRule46Length: invoiceNumber.length > MAX_GST_INVOICE_NUMBER_LENGTH,
  };
}

/**
 * Sanitize prefix to CGST Rule 46 safe characters (letters, numerals, hyphen, slash).
 */
export function sanitizePrefix(prefix: string): string {
  const cleaned = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9/-]/g, '');
  return cleaned || 'INV';
}

export function getDefaultSeriesPrefix(mode: InvoiceMode): string {
  return mode === 'GST_TAX_INVOICE' ? 'RMG' : 'RMN';
}

export function getSeriesKey(mode: InvoiceMode): 'GST' | 'NON_GST' {
  return mode === 'GST_TAX_INVOICE' ? 'GST' : 'NON_GST';
}
