import { DiscountType, InvoiceMode } from '@/core/tax';

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'CANCELLED';
export type TelegramDeliveryState = 'PENDING' | 'SENT' | 'FAILED';

export interface BusinessProfile {
  id: number;
  legalName: string;
  tradeName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  pinCode: string;
  phone: string;
  email: string;
  isGstRegistered: boolean;
  gstConfirmedByOwner: boolean;
  gstin: string;
  logoUri: string | null;
  bankAccountHolder: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  declaration: string;
  invoiceFooter: string;
  nonGstFooterNote: string;
  signatureLabel: string;
  profileConfirmedByOwner: boolean;
  updatedAt: string;
}

export interface Party {
  id: string;
  name: string;
  billingAddress: string;
  shippingAddress: string;
  state: string;
  stateCode: string;
  gstin: string;
  phone: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  hsnSac: string;
  unit: string;
  defaultBagSizeKg: number;
  defaultRatePaise: number;
  defaultGstRate: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BuyerSnapshot {
  name: string;
  billingAddress: string;
  shippingAddress: string;
  state: string;
  stateCode: string;
  gstin: string;
  phone: string;
  email: string;
}

export interface InvoiceLineRecord {
  id: string;
  invoiceId: string;
  sortOrder: number;
  productId: string | null;
  description: string;
  hsnSac: string;
  quantity: number;
  bagSizeKg: number;
  totalWeightKg: number;
  unit: string;
  ratePaise: number;
  discountType: DiscountType;
  discountValue: number;
  discountPaise: number;
  taxableValuePaise: number;
  gstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string | null;
  cancelledInvoiceNumber?: string | null;
  series: 'GST' | 'NON_GST';
  financialYear: string;
  sequenceNumber: number | null;
  mode: InvoiceMode;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  supplierSnapshot: BusinessProfile;
  buyerId: string | null;
  buyerSnapshot: BuyerSnapshot;
  placeOfSupplyState: string;
  placeOfSupplyCode: string;
  reverseCharge: boolean;
  deliveryNote: string;
  paymentTerms: string;
  buyerOrderNo: string;
  dispatchDocNo: string;
  dispatchedThrough: string;
  destination: string;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  roundOffEnabled: boolean;
  totalBags: number;
  totalWeightKg: number;
  grossSubtotalPaise: number;
  discountPaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  amountInWords: string;
  notes: string;
  pdfUri: string | null;
  pdfGeneratedAt: string | null;
  pdfGenerationError: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  lines: InvoiceLineRecord[];
}

export interface TelegramDeliveryRecord {
  id: string;
  invoiceId: string;
  chatId: string;
  state: TelegramDeliveryState;
  attemptCount: number;
  lastAttemptAt: string | null;
  responseSummary: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReusableInvoiceNumber {
  financialYear: string;
  series: 'GST' | 'NON_GST';
  sequenceNumber: number;
  invoiceNumber: string;
  cancelledAt: string;
}

export interface AppSettings {
  financialYearStartMonth: number;
  gstSeriesPrefix: string;
  nonGstSeriesPrefix: string;
  defaultTaxMode: InvoiceMode;
  defaultRoundOffEnabled: boolean;
  reuseCancelledNumbers: boolean;
  telegramEnabled: boolean;
  telegramAutoSendOnIssue: boolean;
  telegramChatId: string;
  requireAuthOnLaunch: boolean;
  googleClientIdAndroid: string;
  googleClientIdWeb: string;
  googleClientIdExpo: string;
}
