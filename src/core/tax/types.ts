export type InvoiceMode = 'GST_TAX_INVOICE' | 'NON_GST_COMMERCIAL';

export type DiscountType = 'PERCENT' | 'FIXED';

export type SupplyTaxType = 'INTRA_STATE' | 'INTER_STATE' | 'NONE';

export interface InvoiceLineInput {
  id?: string;
  productId?: string | null;
  description: string;
  hsnSac?: string;
  /** Number of bags (accepts decimals, e.g. 10 or 2.5). */
  quantity: number;
  /** Weight per bag in Kg (accepts decimals, e.g. 1.5, 25.5, 50). Defaults to 1. */
  bagSizeKg?: number;
  unit: string;
  /** Rate per Kg in integer paise. */
  ratePaise: number;
  discountType?: DiscountType;
  /** Percentage (0-100) when discountType is PERCENT; paise when discountType is FIXED */
  discountValue?: number;
  /** Percentage GST rate (e.g. 0, 5, 12, 18, 28). Ignored in NON_GST_COMMERCIAL mode. */
  gstRate?: number;
}

export interface CalculatedLine {
  id?: string;
  productId?: string | null;
  description: string;
  hsnSac: string;
  quantity: number;
  bagSizeKg: number;
  totalWeightKg: number;
  unit: string;
  ratePaise: number;
  grossAmountPaise: number;
  lineDiscountPaise: number;
  invoiceDiscountSharePaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
}

export interface TaxRateSummary {
  gstRate: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

export interface InvoiceCalculationInput {
  mode: InvoiceMode;
  supplierStateCode: string;
  placeOfSupplyStateCode: string;
  reverseCharge?: boolean;
  lines: InvoiceLineInput[];
  invoiceDiscountType?: DiscountType;
  /** Percentage (0-100) when PERCENT; paise when FIXED */
  invoiceDiscountValue?: number;
  roundOffEnabled?: boolean;
}

export interface InvoiceCalculationResult {
  mode: InvoiceMode;
  supplyTaxType: SupplyTaxType;
  reverseCharge: boolean;
  lines: CalculatedLine[];
  totalBags: number;
  totalWeightKg: number;
  grossSubtotalPaise: number;
  lineDiscountTotalPaise: number;
  invoiceDiscountPaise: number;
  totalDiscountPaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  totalTaxPaise: number;
  totalBeforeRoundOffPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  taxBreakupByRate: TaxRateSummary[];
  amountInWords: string;
}

export interface ValidationIssue {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
