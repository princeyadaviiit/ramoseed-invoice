import {
  calculateInvoice,
  DiscountType,
  getFinancialYear,
  getSeriesKey,
  InvoiceCalculationInput,
  InvoiceMode,
  nextInvoiceNumber,
  validateGSTInvoice,
  validateNonGSTInvoice,
} from '@/core/tax';
import { createId } from '@/shared/ids';

import { DbAdapter } from './dbDriver';
import {
  AppSettings,
  BusinessProfile,
  BuyerSnapshot,
  InvoiceLineRecord,
  InvoiceRecord,
  InvoiceStatus,
  Party,
  Product,
  ReusableInvoiceNumber,
  TelegramDeliveryRecord,
  TelegramDeliveryState,
} from './types';

export const DEFAULT_DECLARATION =
  'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';

export function createEmptyBusinessProfile(): BusinessProfile {
  return {
    id: 1,
    legalName: '',
    tradeName: 'Ramo',
    addressLine1: '',
    addressLine2: '',
    city: '',
    district: '',
    state: '',
    stateCode: '',
    pinCode: '',
    phone: '',
    email: '',
    isGstRegistered: false,
    gstConfirmedByOwner: false,
    gstin: '',
    logoUri: null,
    bankAccountHolder: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branch: '',
    declaration: DEFAULT_DECLARATION,
    invoiceFooter: 'Computer Generated Invoice',
    nonGstFooterNote: 'GST not charged',
    signatureLabel: 'Authorised Signatory',
    profileConfirmedByOwner: false,
    updatedAt: new Date().toISOString(),
  };
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  financialYearStartMonth: 4,
  gstSeriesPrefix: 'RMG',
  nonGstSeriesPrefix: 'RMN',
  defaultTaxMode: 'NON_GST_COMMERCIAL',
  defaultRoundOffEnabled: true,
  reuseCancelledNumbers: true,
  telegramEnabled: false,
  telegramAutoSendOnIssue: true,
  telegramChatId: '',
  requireAuthOnLaunch: false,
  googleClientIdAndroid: '',
  googleClientIdWeb: '',
  googleClientIdExpo: '',
};

interface BusinessProfileRow {
  id: number;
  legal_name: string;
  trade_name: string;
  address_line1: string;
  address_line2: string;
  city: string;
  district: string;
  state: string;
  state_code: string;
  pin_code: string;
  phone: string;
  email: string;
  is_gst_registered: number;
  gst_confirmed_by_owner: number;
  gstin: string;
  logo_uri: string | null;
  bank_account_holder: string;
  bank_name: string;
  account_number: string;
  ifsc: string;
  branch: string;
  declaration: string;
  invoice_footer: string;
  non_gst_footer_note: string;
  signature_label: string;
  profile_confirmed_by_owner: number;
  updated_at: string;
}

function mapProfileRow(row: BusinessProfileRow): BusinessProfile {
  return {
    id: row.id,
    legalName: row.legal_name,
    tradeName: row.trade_name,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    district: row.district,
    state: row.state,
    stateCode: row.state_code,
    pinCode: row.pin_code,
    phone: row.phone,
    email: row.email,
    isGstRegistered: row.is_gst_registered === 1,
    gstConfirmedByOwner: row.gst_confirmed_by_owner === 1,
    gstin: row.gstin,
    logoUri: row.logo_uri,
    bankAccountHolder: row.bank_account_holder,
    bankName: row.bank_name,
    accountNumber: row.account_number,
    ifsc: row.ifsc,
    branch: row.branch,
    declaration: row.declaration,
    invoiceFooter: row.invoice_footer,
    nonGstFooterNote: row.non_gst_footer_note,
    signatureLabel: row.signature_label,
    profileConfirmedByOwner: row.profile_confirmed_by_owner === 1,
    updatedAt: row.updated_at,
  };
}

export const businessProfileRepo = {
  async get(db: DbAdapter): Promise<BusinessProfile> {
    const row = await db.getFirstAsync<BusinessProfileRow>(
      'SELECT * FROM business_profile WHERE id = 1;'
    );
    if (row) return mapProfileRow(row);
    const seed = createEmptyBusinessProfile();
    await this.save(db, seed);
    return seed;
  },

  async save(
    db: DbAdapter,
    profile: Omit<BusinessProfile, 'id' | 'updatedAt'> | BusinessProfile
  ): Promise<BusinessProfile> {
    const now = new Date().toISOString();
    const record: BusinessProfile = {
      ...profile,
      id: 1,
      updatedAt: now,
    };
    await db.runAsync(
      `INSERT INTO business_profile (
        id, legal_name, trade_name, address_line1, address_line2, city, district,
        state, state_code, pin_code, phone, email, is_gst_registered,
        gst_confirmed_by_owner, gstin, logo_uri, bank_account_holder, bank_name,
        account_number, ifsc, branch, declaration, invoice_footer,
        non_gst_footer_note, signature_label, profile_confirmed_by_owner, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        legal_name = excluded.legal_name,
        trade_name = excluded.trade_name,
        address_line1 = excluded.address_line1,
        address_line2 = excluded.address_line2,
        city = excluded.city,
        district = excluded.district,
        state = excluded.state,
        state_code = excluded.state_code,
        pin_code = excluded.pin_code,
        phone = excluded.phone,
        email = excluded.email,
        is_gst_registered = excluded.is_gst_registered,
        gst_confirmed_by_owner = excluded.gst_confirmed_by_owner,
        gstin = excluded.gstin,
        logo_uri = excluded.logo_uri,
        bank_account_holder = excluded.bank_account_holder,
        bank_name = excluded.bank_name,
        account_number = excluded.account_number,
        ifsc = excluded.ifsc,
        branch = excluded.branch,
        declaration = excluded.declaration,
        invoice_footer = excluded.invoice_footer,
        non_gst_footer_note = excluded.non_gst_footer_note,
        signature_label = excluded.signature_label,
        profile_confirmed_by_owner = excluded.profile_confirmed_by_owner,
        updated_at = excluded.updated_at;`,
      [
        1,
        record.legalName,
        record.tradeName,
        record.addressLine1,
        record.addressLine2,
        record.city,
        record.district,
        record.state,
        record.stateCode,
        record.pinCode,
        record.phone,
        record.email,
        record.isGstRegistered ? 1 : 0,
        record.gstConfirmedByOwner ? 1 : 0,
        record.gstin,
        record.logoUri,
        record.bankAccountHolder,
        record.bankName,
        record.accountNumber,
        record.ifsc,
        record.branch,
        record.declaration,
        record.invoiceFooter,
        record.nonGstFooterNote,
        record.signatureLabel,
        record.profileConfirmedByOwner ? 1 : 0,
        record.updatedAt,
      ]
    );
    return record;
  },
};

export const appSettingsRepo = {
  async get(db: DbAdapter): Promise<AppSettings> {
    const rows = await db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM app_settings;'
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      financialYearStartMonth: Number(
        map.get('financialYearStartMonth') ?? DEFAULT_APP_SETTINGS.financialYearStartMonth
      ),
      gstSeriesPrefix: map.get('gstSeriesPrefix') ?? DEFAULT_APP_SETTINGS.gstSeriesPrefix,
      nonGstSeriesPrefix:
        map.get('nonGstSeriesPrefix') ?? DEFAULT_APP_SETTINGS.nonGstSeriesPrefix,
      defaultTaxMode:
        (map.get('defaultTaxMode') as InvoiceMode) ?? DEFAULT_APP_SETTINGS.defaultTaxMode,
      defaultRoundOffEnabled: (map.get('defaultRoundOffEnabled') ?? 'true') === 'true',
      reuseCancelledNumbers: (map.get('reuseCancelledNumbers') ?? 'true') === 'true',
      telegramEnabled: (map.get('telegramEnabled') ?? 'false') === 'true',
      telegramAutoSendOnIssue: (map.get('telegramAutoSendOnIssue') ?? 'true') === 'true',
      telegramChatId: map.get('telegramChatId') ?? '',
      requireAuthOnLaunch: (map.get('requireAuthOnLaunch') ?? 'false') === 'true',
      googleClientIdAndroid: map.get('googleClientIdAndroid') ?? '',
      googleClientIdWeb: map.get('googleClientIdWeb') ?? '',
      googleClientIdExpo: map.get('googleClientIdExpo') ?? '',
    };
  },

  async save(db: DbAdapter, patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.get(db);
    const next: AppSettings = { ...current, ...patch };
    await db.withTransactionAsync(async (tx) => {
      const entries = Object.entries(next) as [
        keyof AppSettings,
        AppSettings[keyof AppSettings],
      ][];
      for (const [key, val] of entries) {
        await tx.runAsync(
          `INSERT INTO app_settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
          [key, String(val)]
        );
      }
    });
    return next;
  },
};

interface PartyRow {
  id: string;
  name: string;
  billing_address: string;
  shipping_address: string;
  state: string;
  state_code: string;
  gstin: string;
  phone: string;
  email: string;
  created_at: string;
  updated_at: string;
}

function mapPartyRow(r: PartyRow): Party {
  return {
    id: r.id,
    name: r.name,
    billingAddress: r.billing_address,
    shippingAddress: r.shipping_address,
    state: r.state,
    stateCode: r.state_code,
    gstin: r.gstin,
    phone: r.phone,
    email: r.email,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const partiesRepo = {
  async list(db: DbAdapter, search?: string): Promise<Party[]> {
    const q = search?.trim();
    const rows = q
      ? await db.getAllAsync<PartyRow>(
          `SELECT * FROM parties
           WHERE name LIKE ? OR gstin LIKE ? OR phone LIKE ?
           ORDER BY name COLLATE NOCASE ASC;`,
          [`%${q}%`, `%${q}%`, `%${q}%`]
        )
      : await db.getAllAsync<PartyRow>(
          'SELECT * FROM parties ORDER BY name COLLATE NOCASE ASC;'
        );
    return rows.map(mapPartyRow);
  },

  async getById(db: DbAdapter, id: string): Promise<Party | null> {
    const row = await db.getFirstAsync<PartyRow>('SELECT * FROM parties WHERE id = ?;', [id]);
    return row ? mapPartyRow(row) : null;
  },

  async upsert(
    db: DbAdapter,
    input: Omit<Party, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Party> {
    const now = new Date().toISOString();
    const id = input.id || createId('pty');
    const existing = input.id ? await this.getById(db, input.id) : null;
    const createdAt = existing?.createdAt ?? now;
    await db.runAsync(
      `INSERT INTO parties (
        id, name, billing_address, shipping_address, state, state_code, gstin, phone, email, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        billing_address = excluded.billing_address,
        shipping_address = excluded.shipping_address,
        state = excluded.state,
        state_code = excluded.state_code,
        gstin = excluded.gstin,
        phone = excluded.phone,
        email = excluded.email,
        updated_at = excluded.updated_at;`,
      [
        id,
        input.name.trim(),
        input.billingAddress.trim(),
        input.shippingAddress.trim(),
        input.state.trim(),
        input.stateCode.trim(),
        input.gstin.trim().toUpperCase(),
        input.phone.trim(),
        input.email.trim(),
        createdAt,
        now,
      ]
    );
    return {
      ...input,
      id,
      gstin: input.gstin.trim().toUpperCase(),
      createdAt,
      updatedAt: now,
    };
  },

  async remove(db: DbAdapter, id: string): Promise<void> {
    await db.runAsync('DELETE FROM parties WHERE id = ?;', [id]);
  },
};

interface ProductRow {
  id: string;
  name: string;
  description: string;
  hsn_sac: string;
  unit: string;
  default_bag_size_kg: number;
  default_rate_paise: number;
  default_gst_rate: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapProductRow(r: ProductRow): Product {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    hsnSac: r.hsn_sac,
    unit: r.unit,
    defaultBagSizeKg: r.default_bag_size_kg ?? 1,
    defaultRatePaise: r.default_rate_paise,
    defaultGstRate: r.default_gst_rate,
    isActive: r.is_active === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const productsRepo = {
  async list(
    db: DbAdapter,
    options?: { search?: string; activeOnly?: boolean }
  ): Promise<Product[]> {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (options?.activeOnly) {
      clauses.push('is_active = 1');
    }
    if (options?.search?.trim()) {
      const q = `%${options.search.trim()}%`;
      clauses.push('(name LIKE ? OR description LIKE ? OR hsn_sac LIKE ?)');
      params.push(q, q, q);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await db.getAllAsync<ProductRow>(
      `SELECT * FROM products ${where} ORDER BY name COLLATE NOCASE ASC;`,
      params
    );
    return rows.map(mapProductRow);
  },

  async getById(db: DbAdapter, id: string): Promise<Product | null> {
    const row = await db.getFirstAsync<ProductRow>('SELECT * FROM products WHERE id = ?;', [
      id,
    ]);
    return row ? mapProductRow(row) : null;
  },

  async upsert(
    db: DbAdapter,
    input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Product> {
    const now = new Date().toISOString();
    const id = input.id || createId('prd');
    const existing = input.id ? await this.getById(db, input.id) : null;
    const createdAt = existing?.createdAt ?? now;
    const bagSize =
      input.defaultBagSizeKg > 0 && Number.isFinite(input.defaultBagSizeKg)
        ? input.defaultBagSizeKg
        : 1;
    await db.runAsync(
      `INSERT INTO products (
        id, name, description, hsn_sac, unit, default_bag_size_kg, default_rate_paise, default_gst_rate, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        hsn_sac = excluded.hsn_sac,
        unit = excluded.unit,
        default_bag_size_kg = excluded.default_bag_size_kg,
        default_rate_paise = excluded.default_rate_paise,
        default_gst_rate = excluded.default_gst_rate,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at;`,
      [
        id,
        input.name.trim(),
        input.description.trim(),
        input.hsnSac.trim(),
        input.unit.trim() || 'Bags',
        bagSize,
        Math.round(input.defaultRatePaise),
        input.defaultGstRate,
        input.isActive ? 1 : 0,
        createdAt,
        now,
      ]
    );
    return {
      ...input,
      defaultBagSizeKg: bagSize,
      id,
      createdAt,
      updatedAt: now,
    };
  },

  async remove(db: DbAdapter, id: string): Promise<void> {
    await db.runAsync('DELETE FROM products WHERE id = ?;', [id]);
  },
};

export interface InvoiceDraftInput {
  id?: string;
  mode: InvoiceMode;
  issueDate: string;
  dueDate: string;
  buyerId?: string | null;
  buyer: BuyerSnapshot;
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
  notes: string;
  lines: {
    id?: string;
    productId?: string | null;
    description: string;
    hsnSac: string;
    quantity: number;
    bagSizeKg?: number;
    unit: string;
    ratePaise: number;
    discountType: DiscountType;
    discountValue: number;
    gstRate: number;
  }[];
}

interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  cancelled_invoice_number?: string | null;
  series: 'GST' | 'NON_GST';
  financial_year: string;
  sequence_number: number | null;
  mode: InvoiceMode;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string;
  supplier_snapshot_json: string;
  buyer_id: string | null;
  buyer_snapshot_json: string;
  place_of_supply_state: string;
  place_of_supply_code: string;
  reverse_charge: number;
  delivery_note: string;
  payment_terms: string;
  buyer_order_no: string;
  dispatch_doc_no: string;
  dispatched_through: string;
  destination: string;
  invoice_discount_type: DiscountType;
  invoice_discount_value: number;
  round_off_enabled: number;
  total_bags: number;
  total_weight_kg: number;
  gross_subtotal_paise: number;
  discount_paise: number;
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  cess_paise: number;
  round_off_paise: number;
  grand_total_paise: number;
  amount_in_words: string;
  notes: string;
  pdf_uri: string | null;
  pdf_generated_at: string | null;
  pdf_generation_error: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  issued_at: string | null;
}

interface InvoiceLineRow {
  id: string;
  invoice_id: string;
  sort_order: number;
  product_id: string | null;
  description: string;
  hsn_sac: string;
  quantity: number;
  bag_size_kg: number;
  total_weight_kg: number;
  unit: string;
  rate_paise: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_paise: number;
  taxable_value_paise: number;
  gst_rate: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  line_total_paise: number;
}

function mapInvoiceLineRow(r: InvoiceLineRow): InvoiceLineRecord {
  const bagSizeKg = r.bag_size_kg ?? 1;
  return {
    id: r.id,
    invoiceId: r.invoice_id,
    sortOrder: r.sort_order,
    productId: r.product_id,
    description: r.description,
    hsnSac: r.hsn_sac,
    quantity: r.quantity,
    bagSizeKg,
    totalWeightKg: r.total_weight_kg ?? r.quantity * bagSizeKg,
    unit: r.unit,
    ratePaise: r.rate_paise,
    discountType: r.discount_type,
    discountValue: r.discount_value,
    discountPaise: r.discount_paise,
    taxableValuePaise: r.taxable_value_paise,
    gstRate: r.gst_rate,
    cgstPaise: r.cgst_paise,
    sgstPaise: r.sgst_paise,
    igstPaise: r.igst_paise,
    lineTotalPaise: r.line_total_paise,
  };
}

function mapInvoiceRow(row: InvoiceRow, lines: InvoiceLineRecord[]): InvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    cancelledInvoiceNumber: row.cancelled_invoice_number ?? null,
    series: row.series,
    financialYear: row.financial_year,
    sequenceNumber: row.sequence_number,
    mode: row.mode,
    status: row.status,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    supplierSnapshot: JSON.parse(row.supplier_snapshot_json) as BusinessProfile,
    buyerId: row.buyer_id,
    buyerSnapshot: JSON.parse(row.buyer_snapshot_json) as BuyerSnapshot,
    placeOfSupplyState: row.place_of_supply_state,
    placeOfSupplyCode: row.place_of_supply_code,
    reverseCharge: row.reverse_charge === 1,
    deliveryNote: row.delivery_note,
    paymentTerms: row.payment_terms,
    buyerOrderNo: row.buyer_order_no,
    dispatchDocNo: row.dispatch_doc_no,
    dispatchedThrough: row.dispatched_through,
    destination: row.destination,
    invoiceDiscountType: row.invoice_discount_type,
    invoiceDiscountValue: row.invoice_discount_value,
    roundOffEnabled: row.round_off_enabled === 1,
    totalBags: row.total_bags ?? lines.reduce((s, l) => s + l.quantity, 0),
    totalWeightKg: row.total_weight_kg ?? lines.reduce((s, l) => s + l.totalWeightKg, 0),
    grossSubtotalPaise: row.gross_subtotal_paise,
    discountPaise: row.discount_paise,
    taxableValuePaise: row.taxable_value_paise,
    cgstPaise: row.cgst_paise,
    sgstPaise: row.sgst_paise,
    igstPaise: row.igst_paise,
    cessPaise: row.cess_paise,
    roundOffPaise: row.round_off_paise,
    grandTotalPaise: row.grand_total_paise,
    amountInWords: row.amount_in_words,
    notes: row.notes,
    pdfUri: row.pdf_uri,
    pdfGeneratedAt: row.pdf_generated_at,
    pdfGenerationError: row.pdf_generation_error,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    issuedAt: row.issued_at,
    lines,
  };
}

function buildCalculationInput(
  draft: InvoiceDraftInput,
  supplierStateCode: string
): InvoiceCalculationInput {
  return {
    mode: draft.mode,
    supplierStateCode,
    placeOfSupplyStateCode:
      draft.placeOfSupplyCode || draft.buyer.stateCode || supplierStateCode,
    reverseCharge: draft.reverseCharge,
    invoiceDiscountType: draft.invoiceDiscountType,
    invoiceDiscountValue: draft.invoiceDiscountValue,
    roundOffEnabled: draft.roundOffEnabled,
    lines: draft.lines.map((l) => ({
      id: l.id,
      productId: l.productId ?? null,
      description: l.description,
      hsnSac: l.hsnSac,
      quantity: l.quantity,
      bagSizeKg: l.bagSizeKg ?? 1,
      unit: l.unit,
      ratePaise: l.ratePaise,
      discountType: l.discountType,
      discountValue: l.discountValue,
      gstRate: draft.mode === 'GST_TAX_INVOICE' ? l.gstRate : 0,
    })),
  };
}

export interface InvoiceListFilter {
  search?: string;
  status?: InvoiceStatus | 'ALL';
  mode?: InvoiceMode | 'ALL';
  fromDate?: string;
  toDate?: string;
}

async function findReusableCandidate(
  db: DbAdapter,
  params: { financialYear: string; series: 'GST' | 'NON_GST'; prefix: string }
): Promise<{ sequence: number; invoiceNumber: string; exceedsRule46Length: boolean } | null> {
  const reusableRows = await db.getAllAsync<{ sequence_number: number }>(
    `SELECT sequence_number
     FROM reusable_invoice_numbers
     WHERE financial_year = ? AND series = ?
     ORDER BY sequence_number ASC;`,
    [params.financialYear, params.series]
  );

  for (const candidate of reusableRows) {
    const formatted = nextInvoiceNumber({
      seriesPrefix: params.prefix,
      financialYear: params.financialYear,
      currentCounter: candidate.sequence_number - 1,
    });
    const clash = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM invoices WHERE invoice_number = ?;',
      [formatted.invoiceNumber]
    );
    if (!clash) {
      return formatted;
    }
  }
  return null;
}

export const invoicesRepo = {
  async list(db: DbAdapter, filter?: InvoiceListFilter): Promise<InvoiceRecord[]> {
    const clauses: string[] = [];
    const params: (string | number)[] = [];

    if (filter?.status && filter.status !== 'ALL') {
      clauses.push('status = ?');
      params.push(filter.status);
    }
    if (filter?.mode && filter.mode !== 'ALL') {
      clauses.push('mode = ?');
      params.push(filter.mode);
    }
    if (filter?.fromDate?.trim()) {
      clauses.push('issue_date >= ?');
      params.push(filter.fromDate.trim());
    }
    if (filter?.toDate?.trim()) {
      clauses.push('issue_date <= ?');
      params.push(filter.toDate.trim());
    }
    if (filter?.search?.trim()) {
      const q = `%${filter.search.trim()}%`;
      clauses.push(
        "(COALESCE(invoice_number, '') LIKE ? OR COALESCE(cancelled_invoice_number, '') LIKE ? OR buyer_snapshot_json LIKE ?)"
      );
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await db.getAllAsync<InvoiceRow>(
      `SELECT * FROM invoices ${where} ORDER BY issue_date DESC, created_at DESC;`,
      params
    );
    const result: InvoiceRecord[] = [];
    for (const row of rows) {
      const lineRows = await db.getAllAsync<InvoiceLineRow>(
        'SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY sort_order ASC;',
        [row.id]
      );
      result.push(mapInvoiceRow(row, lineRows.map(mapInvoiceLineRow)));
    }
    return result;
  },

  async getById(db: DbAdapter, id: string): Promise<InvoiceRecord | null> {
    const row = await db.getFirstAsync<InvoiceRow>('SELECT * FROM invoices WHERE id = ?;', [
      id,
    ]);
    if (!row) return null;
    const lineRows = await db.getAllAsync<InvoiceLineRow>(
      'SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY sort_order ASC;',
      [id]
    );
    return mapInvoiceRow(row, lineRows.map(mapInvoiceLineRow));
  },

  async saveDraft(db: DbAdapter, draft: InvoiceDraftInput): Promise<InvoiceRecord> {
    const profile = await businessProfileRepo.get(db);
    const settings = await appSettingsRepo.get(db);
    const financialYear = getFinancialYear(draft.issueDate, settings.financialYearStartMonth);
    const series = getSeriesKey(draft.mode);
    const calc = calculateInvoice(buildCalculationInput(draft, profile.stateCode));
    const now = new Date().toISOString();
    const invoiceId = draft.id || createId('inv');

    await db.withTransactionAsync(async (tx) => {
      const existing = await tx.getFirstAsync<{ status: InvoiceStatus }>(
        'SELECT status FROM invoices WHERE id = ?;',
        [invoiceId]
      );
      if (existing && existing.status !== 'DRAFT') {
        throw new Error(
          `Cannot edit invoice ${invoiceId} because its status is ${existing.status}. Issued invoices are immutable.`
        );
      }

      const createdAtRow = await tx.getFirstAsync<{ created_at: string }>(
        'SELECT created_at FROM invoices WHERE id = ?;',
        [invoiceId]
      );
      const createdAt = createdAtRow?.created_at ?? now;

      await tx.runAsync(
        `INSERT INTO invoices (
          id, invoice_number, series, financial_year, sequence_number, mode, status,
          issue_date, due_date, supplier_snapshot_json, buyer_id, buyer_snapshot_json,
          place_of_supply_state, place_of_supply_code, reverse_charge, delivery_note,
          payment_terms, buyer_order_no, dispatch_doc_no, dispatched_through, destination,
          invoice_discount_type, invoice_discount_value, round_off_enabled,
          total_bags, total_weight_kg,
          gross_subtotal_paise, discount_paise, taxable_value_paise,
          cgst_paise, sgst_paise, igst_paise, cess_paise, round_off_paise,
          grand_total_paise, amount_in_words, notes, pdf_uri, pdf_generated_at,
          pdf_generation_error, cancelled_at, cancellation_reason, created_at, updated_at, issued_at
        ) VALUES (?, NULL, ?, ?, NULL, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, NULL)
        ON CONFLICT(id) DO UPDATE SET
          series = excluded.series,
          financial_year = excluded.financial_year,
          mode = excluded.mode,
          issue_date = excluded.issue_date,
          due_date = excluded.due_date,
          supplier_snapshot_json = excluded.supplier_snapshot_json,
          buyer_id = excluded.buyer_id,
          buyer_snapshot_json = excluded.buyer_snapshot_json,
          place_of_supply_state = excluded.place_of_supply_state,
          place_of_supply_code = excluded.place_of_supply_code,
          reverse_charge = excluded.reverse_charge,
          delivery_note = excluded.delivery_note,
          payment_terms = excluded.payment_terms,
          buyer_order_no = excluded.buyer_order_no,
          dispatch_doc_no = excluded.dispatch_doc_no,
          dispatched_through = excluded.dispatched_through,
          destination = excluded.destination,
          invoice_discount_type = excluded.invoice_discount_type,
          invoice_discount_value = excluded.invoice_discount_value,
          round_off_enabled = excluded.round_off_enabled,
          total_bags = excluded.total_bags,
          total_weight_kg = excluded.total_weight_kg,
          gross_subtotal_paise = excluded.gross_subtotal_paise,
          discount_paise = excluded.discount_paise,
          taxable_value_paise = excluded.taxable_value_paise,
          cgst_paise = excluded.cgst_paise,
          sgst_paise = excluded.sgst_paise,
          igst_paise = excluded.igst_paise,
          cess_paise = excluded.cess_paise,
          round_off_paise = excluded.round_off_paise,
          grand_total_paise = excluded.grand_total_paise,
          amount_in_words = excluded.amount_in_words,
          notes = excluded.notes,
          updated_at = excluded.updated_at;`,
        [
          invoiceId,
          series,
          financialYear,
          draft.mode,
          draft.issueDate,
          draft.dueDate,
          JSON.stringify(profile),
          draft.buyerId ?? null,
          JSON.stringify(draft.buyer),
          draft.placeOfSupplyState,
          draft.placeOfSupplyCode,
          calc.reverseCharge ? 1 : 0,
          draft.deliveryNote,
          draft.paymentTerms,
          draft.buyerOrderNo,
          draft.dispatchDocNo,
          draft.dispatchedThrough,
          draft.destination,
          draft.invoiceDiscountType,
          draft.invoiceDiscountValue,
          draft.roundOffEnabled ? 1 : 0,
          calc.totalBags,
          calc.totalWeightKg,
          calc.grossSubtotalPaise,
          calc.totalDiscountPaise,
          calc.taxableValuePaise,
          calc.cgstPaise,
          calc.sgstPaise,
          calc.igstPaise,
          calc.cessPaise,
          calc.roundOffPaise,
          calc.grandTotalPaise,
          calc.amountInWords,
          draft.notes,
          createdAt,
          now,
        ]
      );

      await tx.runAsync('DELETE FROM invoice_lines WHERE invoice_id = ?;', [invoiceId]);
      for (let i = 0; i < calc.lines.length; i++) {
        const line = calc.lines[i];
        const raw = draft.lines[i];
        const lineId = line.id || createId('lin');
        await tx.runAsync(
          `INSERT INTO invoice_lines (
            id, invoice_id, sort_order, product_id, description, hsn_sac, quantity, bag_size_kg, total_weight_kg, unit,
            rate_paise, discount_type, discount_value, discount_paise, taxable_value_paise,
            gst_rate, cgst_paise, sgst_paise, igst_paise, line_total_paise
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            lineId,
            invoiceId,
            i,
            line.productId ?? null,
            line.description,
            line.hsnSac,
            line.quantity,
            line.bagSizeKg,
            line.totalWeightKg,
            line.unit,
            line.ratePaise,
            raw.discountType,
            raw.discountValue,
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
    });

    const saved = await this.getById(db, invoiceId);
    if (!saved) throw new Error('Failed to load saved draft invoice');
    return saved;
  },

  /**
   * Atomically validates, reserves the next sequential FY invoice number, freezes supplier/buyer/line
   * snapshots, and transitions the invoice to ISSUED inside a single SQLite transaction.
   */
  async issueInvoice(db: DbAdapter, draft: InvoiceDraftInput): Promise<InvoiceRecord> {
    const profile = await businessProfileRepo.get(db);
    const settings = await appSettingsRepo.get(db);
    const calc = calculateInvoice(buildCalculationInput(draft, profile.stateCode));

    const validation =
      draft.mode === 'GST_TAX_INVOICE'
        ? validateGSTInvoice(
            {
              mode: draft.mode,
              issueDate: draft.issueDate,
              placeOfSupplyStateCode: draft.placeOfSupplyCode,
              shippingAddress: draft.buyer.shippingAddress,
              shippingStateCode: draft.buyer.stateCode,
              calculation: calc,
              buyer: draft.buyer,
            },
            profile
          )
        : validateNonGSTInvoice(
            {
              mode: draft.mode,
              issueDate: draft.issueDate,
              placeOfSupplyStateCode: draft.placeOfSupplyCode,
              calculation: calc,
              buyer: draft.buyer,
            },
            profile
          );

    if (!validation.valid) {
      throw new Error(validation.errors.map((e) => e.message).join('\n'));
    }

    const financialYear = getFinancialYear(draft.issueDate, settings.financialYearStartMonth);
    const series = getSeriesKey(draft.mode);
    const prefix =
      draft.mode === 'GST_TAX_INVOICE' ? settings.gstSeriesPrefix : settings.nonGstSeriesPrefix;

    const now = new Date().toISOString();
    const invoiceId = draft.id || createId('inv');

    await db.withTransactionAsync(async (tx) => {
      const existing = await tx.getFirstAsync<{ status: InvoiceStatus; created_at: string }>(
        'SELECT status, created_at FROM invoices WHERE id = ?;',
        [invoiceId]
      );
      if (existing && existing.status !== 'DRAFT') {
        throw new Error(`Invoice ${invoiceId} is already ${existing.status}.`);
      }

      let allocatedSeq = 0;
      let allocatedInvoiceNumber = '';
      let reusedSequence: number | null = null;

      if (settings.reuseCancelledNumbers) {
        const candidate = await findReusableCandidate(tx, { financialYear, series, prefix });
        if (candidate) {
          if (draft.mode === 'GST_TAX_INVOICE' && candidate.exceedsRule46Length) {
            throw new Error(
              `Generated invoice number "${candidate.invoiceNumber}" exceeds CGST Rule 46 16-character limit. Shorten the series prefix in Settings.`
            );
          }
          allocatedSeq = candidate.sequence;
          allocatedInvoiceNumber = candidate.invoiceNumber;
          reusedSequence = candidate.sequence;
        }
      }

      if (reusedSequence !== null) {
        await tx.runAsync(
          `DELETE FROM reusable_invoice_numbers
           WHERE financial_year = ? AND series = ? AND sequence_number = ?;`,
          [financialYear, series, reusedSequence]
        );
      } else {
        await tx.runAsync(
          `INSERT INTO invoice_sequences (financial_year, series, last_sequence)
           VALUES (?, ?, 0)
           ON CONFLICT(financial_year, series) DO NOTHING;`,
          [financialYear, series]
        );

        const seqRow = await tx.getFirstAsync<{ last_sequence: number }>(
          'SELECT last_sequence FROM invoice_sequences WHERE financial_year = ? AND series = ?;',
          [financialYear, series]
        );
        const currentCounter = seqRow?.last_sequence ?? 0;
        const nextNum = nextInvoiceNumber({
          seriesPrefix: prefix,
          financialYear,
          currentCounter,
        });

        if (draft.mode === 'GST_TAX_INVOICE' && nextNum.exceedsRule46Length) {
          throw new Error(
            `Generated invoice number "${nextNum.invoiceNumber}" exceeds CGST Rule 46 16-character limit. Shorten the series prefix in Settings.`
          );
        }

        await tx.runAsync(
          `UPDATE invoice_sequences SET last_sequence = ?
           WHERE financial_year = ? AND series = ?;`,
          [nextNum.sequence, financialYear, series]
        );

        allocatedSeq = nextNum.sequence;
        allocatedInvoiceNumber = nextNum.invoiceNumber;
      }

      const createdAt = existing?.created_at ?? now;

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
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          invoice_number = excluded.invoice_number,
          cancelled_invoice_number = NULL,
          series = excluded.series,
          financial_year = excluded.financial_year,
          sequence_number = excluded.sequence_number,
          mode = excluded.mode,
          status = 'ISSUED',
          issue_date = excluded.issue_date,
          due_date = excluded.due_date,
          supplier_snapshot_json = excluded.supplier_snapshot_json,
          buyer_id = excluded.buyer_id,
          buyer_snapshot_json = excluded.buyer_snapshot_json,
          place_of_supply_state = excluded.place_of_supply_state,
          place_of_supply_code = excluded.place_of_supply_code,
          reverse_charge = excluded.reverse_charge,
          delivery_note = excluded.delivery_note,
          payment_terms = excluded.payment_terms,
          buyer_order_no = excluded.buyer_order_no,
          dispatch_doc_no = excluded.dispatch_doc_no,
          dispatched_through = excluded.dispatched_through,
          destination = excluded.destination,
          invoice_discount_type = excluded.invoice_discount_type,
          invoice_discount_value = excluded.invoice_discount_value,
          round_off_enabled = excluded.round_off_enabled,
          total_bags = excluded.total_bags,
          total_weight_kg = excluded.total_weight_kg,
          gross_subtotal_paise = excluded.gross_subtotal_paise,
          discount_paise = excluded.discount_paise,
          taxable_value_paise = excluded.taxable_value_paise,
          cgst_paise = excluded.cgst_paise,
          sgst_paise = excluded.sgst_paise,
          igst_paise = excluded.igst_paise,
          cess_paise = excluded.cess_paise,
          round_off_paise = excluded.round_off_paise,
          grand_total_paise = excluded.grand_total_paise,
          amount_in_words = excluded.amount_in_words,
          notes = excluded.notes,
          updated_at = excluded.updated_at,
          issued_at = excluded.issued_at;`,
        [
          invoiceId,
          allocatedInvoiceNumber,
          series,
          financialYear,
          allocatedSeq,
          draft.mode,
          draft.issueDate,
          draft.dueDate,
          JSON.stringify(profile),
          draft.buyerId ?? null,
          JSON.stringify(draft.buyer),
          draft.placeOfSupplyState,
          draft.placeOfSupplyCode,
          calc.reverseCharge ? 1 : 0,
          draft.deliveryNote,
          draft.paymentTerms,
          draft.buyerOrderNo,
          draft.dispatchDocNo,
          draft.dispatchedThrough,
          draft.destination,
          draft.invoiceDiscountType,
          draft.invoiceDiscountValue,
          draft.roundOffEnabled ? 1 : 0,
          calc.totalBags,
          calc.totalWeightKg,
          calc.grossSubtotalPaise,
          calc.totalDiscountPaise,
          calc.taxableValuePaise,
          calc.cgstPaise,
          calc.sgstPaise,
          calc.igstPaise,
          calc.cessPaise,
          calc.roundOffPaise,
          calc.grandTotalPaise,
          calc.amountInWords,
          draft.notes,
          createdAt,
          now,
          now,
        ]
      );

      await tx.runAsync('DELETE FROM invoice_lines WHERE invoice_id = ?;', [invoiceId]);
      for (let i = 0; i < calc.lines.length; i++) {
        const line = calc.lines[i];
        const raw = draft.lines[i];
        const lineId = line.id || createId('lin');
        await tx.runAsync(
          `INSERT INTO invoice_lines (
            id, invoice_id, sort_order, product_id, description, hsn_sac, quantity, bag_size_kg, total_weight_kg, unit,
            rate_paise, discount_type, discount_value, discount_paise, taxable_value_paise,
            gst_rate, cgst_paise, sgst_paise, igst_paise, line_total_paise
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            lineId,
            invoiceId,
            i,
            line.productId ?? null,
            line.description,
            line.hsnSac,
            line.quantity,
            line.bagSizeKg,
            line.totalWeightKg,
            line.unit,
            line.ratePaise,
            raw.discountType,
            raw.discountValue,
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
    });

    const issued = await this.getById(db, invoiceId);
    if (!issued) throw new Error('Failed to load issued invoice');
    return issued;
  },

  async attachPdf(db: DbAdapter, invoiceId: string, pdfUri: string): Promise<void> {
    const now = new Date().toISOString();
    await db.runAsync(
      `UPDATE invoices
       SET pdf_uri = ?, pdf_generated_at = ?, pdf_generation_error = NULL, updated_at = ?
       WHERE id = ?;`,
      [pdfUri, now, now, invoiceId]
    );
  },

  async markPdfFailed(db: DbAdapter, invoiceId: string, errorMessage: string): Promise<void> {
    const now = new Date().toISOString();
    await db.runAsync(
      `UPDATE invoices
       SET pdf_generation_error = ?, updated_at = ?
       WHERE id = ?;`,
      [errorMessage.slice(0, 500), now, invoiceId]
    );
  },

  async cancelInvoice(
    db: DbAdapter,
    invoiceId: string,
    reason: string
  ): Promise<{ cancelledInvoiceNumber: string | null; numberReleasedForReuse: boolean }> {
    const now = new Date().toISOString();
    const cleanReason = reason.trim() || 'Cancelled by owner';

    return db.withTransactionAsync(async (tx) => {
      const existing = await tx.getFirstAsync<{
        status: InvoiceStatus;
        invoice_number: string | null;
        financial_year: string;
        series: 'GST' | 'NON_GST';
        sequence_number: number | null;
      }>(
        `SELECT status, invoice_number, financial_year, series, sequence_number
         FROM invoices WHERE id = ?;`,
        [invoiceId]
      );
      if (!existing || existing.status !== 'ISSUED') {
        throw new Error('Only issued invoices can be cancelled.');
      }

      const settings = await appSettingsRepo.get(tx);
      const releaseNumber = Boolean(
        settings.reuseCancelledNumbers &&
        existing.invoice_number &&
        existing.sequence_number !== null
      );

      if (releaseNumber && existing.invoice_number && existing.sequence_number !== null) {
        await tx.runAsync(
          `UPDATE invoices
           SET status = 'CANCELLED',
               cancelled_invoice_number = ?,
               invoice_number = NULL,
               cancelled_at = ?,
               cancellation_reason = ?,
               updated_at = ?
           WHERE id = ? AND status = 'ISSUED';`,
          [existing.invoice_number, now, cleanReason, now, invoiceId]
        );

        await tx.runAsync(
          `INSERT INTO reusable_invoice_numbers (
             financial_year, series, sequence_number, invoice_number, cancelled_at
           ) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(financial_year, series, sequence_number) DO UPDATE SET
             invoice_number = excluded.invoice_number,
             cancelled_at = excluded.cancelled_at;`,
          [
            existing.financial_year,
            existing.series,
            existing.sequence_number,
            existing.invoice_number,
            now,
          ]
        );

        return {
          cancelledInvoiceNumber: existing.invoice_number,
          numberReleasedForReuse: true,
        };
      }

      await tx.runAsync(
        `UPDATE invoices
         SET status = 'CANCELLED',
             cancelled_invoice_number = COALESCE(cancelled_invoice_number, invoice_number),
             cancelled_at = ?,
             cancellation_reason = ?,
             updated_at = ?
         WHERE id = ? AND status = 'ISSUED';`,
        [now, cleanReason, now, invoiceId]
      );

      return {
        cancelledInvoiceNumber: existing.invoice_number,
        numberReleasedForReuse: false,
      };
    });
  },

  async deleteDraft(db: DbAdapter, invoiceId: string): Promise<void> {
    await db.runAsync(`DELETE FROM invoices WHERE id = ? AND status = 'DRAFT';`, [invoiceId]);
  },

  async duplicateAsDraft(db: DbAdapter, sourceInvoiceId: string): Promise<InvoiceRecord> {
    const src = await this.getById(db, sourceInvoiceId);
    if (!src) throw new Error('Source invoice not found');
    const today = new Date().toISOString().slice(0, 10);
    return this.saveDraft(db, {
      mode: src.mode,
      issueDate: today,
      dueDate: today,
      buyerId: src.buyerId,
      buyer: { ...src.buyerSnapshot },
      placeOfSupplyState: src.placeOfSupplyState,
      placeOfSupplyCode: src.placeOfSupplyCode,
      reverseCharge: src.reverseCharge,
      deliveryNote: src.deliveryNote,
      paymentTerms: src.paymentTerms,
      buyerOrderNo: src.buyerOrderNo,
      dispatchDocNo: '',
      dispatchedThrough: src.dispatchedThrough,
      destination: src.destination,
      invoiceDiscountType: src.invoiceDiscountType,
      invoiceDiscountValue: src.invoiceDiscountValue,
      roundOffEnabled: src.roundOffEnabled,
      notes: src.notes,
      lines: src.lines.map((l) => ({
        productId: l.productId,
        description: l.description,
        hsnSac: l.hsnSac,
        quantity: l.quantity,
        bagSizeKg: l.bagSizeKg,
        unit: l.unit,
        ratePaise: l.ratePaise,
        discountType: l.discountType,
        discountValue: l.discountValue,
        gstRate: l.gstRate,
      })),
    });
  },

  async getSequences(
    db: DbAdapter
  ): Promise<{ financialYear: string; series: string; lastSequence: number }[]> {
    const rows = await db.getAllAsync<{
      financial_year: string;
      series: string;
      last_sequence: number;
    }>(
      'SELECT financial_year, series, last_sequence FROM invoice_sequences ORDER BY financial_year DESC, series ASC;'
    );
    return rows.map((r) => ({
      financialYear: r.financial_year,
      series: r.series,
      lastSequence: r.last_sequence,
    }));
  },

  async getReusableNumbers(db: DbAdapter): Promise<ReusableInvoiceNumber[]> {
    const rows = await db.getAllAsync<{
      financial_year: string;
      series: 'GST' | 'NON_GST';
      sequence_number: number;
      invoice_number: string;
      cancelled_at: string;
    }>(
      `SELECT financial_year, series, sequence_number, invoice_number, cancelled_at
       FROM reusable_invoice_numbers
       ORDER BY financial_year DESC, series ASC, sequence_number ASC;`
    );
    return rows.map((r) => ({
      financialYear: r.financial_year,
      series: r.series,
      sequenceNumber: r.sequence_number,
      invoiceNumber: r.invoice_number,
      cancelledAt: r.cancelled_at,
    }));
  },

  async previewNextInvoiceNumber(
    db: DbAdapter,
    mode: InvoiceMode,
    issueDate: string
  ): Promise<{ invoiceNumber: string; isReusedCancelledNumber: boolean }> {
    const settings = await appSettingsRepo.get(db);
    const financialYear = getFinancialYear(issueDate, settings.financialYearStartMonth);
    const series = getSeriesKey(mode);
    const prefix =
      mode === 'GST_TAX_INVOICE' ? settings.gstSeriesPrefix : settings.nonGstSeriesPrefix;

    if (settings.reuseCancelledNumbers) {
      const candidate = await findReusableCandidate(db, { financialYear, series, prefix });
      if (candidate) {
        return {
          invoiceNumber: candidate.invoiceNumber,
          isReusedCancelledNumber: true,
        };
      }
    }

    const seqRow = await db.getFirstAsync<{ last_sequence: number }>(
      'SELECT last_sequence FROM invoice_sequences WHERE financial_year = ? AND series = ?;',
      [financialYear, series]
    );
    const nextNum = nextInvoiceNumber({
      seriesPrefix: prefix,
      financialYear,
      currentCounter: seqRow?.last_sequence ?? 0,
    });
    return {
      invoiceNumber: nextNum.invoiceNumber,
      isReusedCancelledNumber: false,
    };
  },
};

interface TelegramRow {
  id: string;
  invoice_id: string;
  chat_id: string;
  state: TelegramDeliveryState;
  attempt_count: number;
  last_attempt_at: string | null;
  response_summary: string;
  created_at: string;
  updated_at: string;
}

function mapTelegramRow(r: TelegramRow): TelegramDeliveryRecord {
  return {
    id: r.id,
    invoiceId: r.invoice_id,
    chatId: r.chat_id,
    state: r.state,
    attemptCount: r.attempt_count,
    lastAttemptAt: r.last_attempt_at,
    responseSummary: r.response_summary,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const telegramRepo = {
  async getLatestForInvoice(
    db: DbAdapter,
    invoiceId: string
  ): Promise<TelegramDeliveryRecord | null> {
    const row = await db.getFirstAsync<TelegramRow>(
      'SELECT * FROM telegram_deliveries WHERE invoice_id = ? ORDER BY created_at DESC LIMIT 1;',
      [invoiceId]
    );
    return row ? mapTelegramRow(row) : null;
  },

  async listAll(db: DbAdapter, limit = 50): Promise<TelegramDeliveryRecord[]> {
    const rows = await db.getAllAsync<TelegramRow>(
      'SELECT * FROM telegram_deliveries ORDER BY updated_at DESC LIMIT ?;',
      [limit]
    );
    return rows.map(mapTelegramRow);
  },

  async upsertForInvoice(
    db: DbAdapter,
    input: {
      invoiceId: string;
      chatId: string;
      state: TelegramDeliveryState;
      attemptCount: number;
      lastAttemptAt: string | null;
      responseSummary: string;
    }
  ): Promise<TelegramDeliveryRecord> {
    const existing = await this.getLatestForInvoice(db, input.invoiceId);
    const now = new Date().toISOString();
    const id = existing?.id ?? createId('tg');
    const createdAt = existing?.createdAt ?? now;
    await db.runAsync(
      `INSERT INTO telegram_deliveries (
        id, invoice_id, chat_id, state, attempt_count, last_attempt_at, response_summary, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        chat_id = excluded.chat_id,
        state = excluded.state,
        attempt_count = excluded.attempt_count,
        last_attempt_at = excluded.last_attempt_at,
        response_summary = excluded.response_summary,
        updated_at = excluded.updated_at;`,
      [
        id,
        input.invoiceId,
        input.chatId,
        input.state,
        input.attemptCount,
        input.lastAttemptAt,
        input.responseSummary,
        createdAt,
        now,
      ]
    );
    return {
      id,
      invoiceId: input.invoiceId,
      chatId: input.chatId,
      state: input.state,
      attemptCount: input.attemptCount,
      lastAttemptAt: input.lastAttemptAt,
      responseSummary: input.responseSummary,
      createdAt,
      updatedAt: now,
    };
  },
};
