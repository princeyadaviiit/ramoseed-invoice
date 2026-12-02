import * as Print from 'expo-print';

import { InvoiceRecord } from '@/core/storage';
import { createEmptyBusinessProfile, invoicesRepo } from '@/core/storage/repositories';
import { createTestSqliteDb } from '@/core/storage/__tests__/nodeSqliteAdapter';
import { generateAndPersistInvoicePdf } from '@/features/pdf/pdfService';
import { renderInvoiceHtml } from '@/features/pdf/templates';

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(),
  printAsync: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: jest.fn(() => ({
      downloadAsync: jest.fn(async () => {}),
      localUri: null,
      uri: null,
    })),
  },
}));

const mockFileRegistry = new Map<string, Uint8Array>();

jest.mock('expo-file-system', () => {
  class MockDirectory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    create() {}
  }
  class MockFile {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return mockFileRegistry.has(this.uri);
    }
    get size() {
      return mockFileRegistry.get(this.uri)?.byteLength ?? 0;
    }
    create() {
      mockFileRegistry.set(this.uri, new Uint8Array());
    }
    async write(content: string | Uint8Array) {
      const bytes = typeof content === 'string' ? Buffer.from(content, 'base64') : content;
      mockFileRegistry.set(this.uri, new Uint8Array(bytes));
    }
    async copy() {
      throw new Error('FilesystemFile.copy has been rejected: missing read permission');
    }
    async bytes() {
      return mockFileRegistry.get(this.uri) ?? new Uint8Array();
    }
    delete() {
      mockFileRegistry.delete(this.uri);
    }
    async base64() {
      return '';
    }
  }
  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: {
      document: 'file:///mock-document',
      cache: 'file:///mock-cache',
    },
  };
});

function buildSampleInvoice(
  mode: 'GST_TAX_INVOICE' | 'NON_GST_COMMERCIAL',
  lineCount = 2
): InvoiceRecord {
  const supplier = {
    ...createEmptyBusinessProfile(),
    legalName: 'Ramo Agro Supplies (Draft Verified)',
    tradeName: 'Ramo · कृषि कृषकः विकासश्च',
    addressLine1: 'Plot 12, Grain Market Road',
    city: 'Ateli Mandi',
    district: 'Mahendragarh',
    state: 'Haryana',
    stateCode: '06',
    pinCode: '123021',
    phone: '9876543210',
    email: 'sales@ramo.example',
    isGstRegistered: mode === 'GST_TAX_INVOICE',
    gstConfirmedByOwner: mode === 'GST_TAX_INVOICE',
    gstin: mode === 'GST_TAX_INVOICE' ? '06AABCU9603R1Z5' : '',
    bankAccountHolder: 'Ramo Agro Supplies',
    bankName: 'Canara Bank',
    accountNumber: '123456789012',
    ifsc: 'CNRB0001234',
    branch: 'Ateli Mandi',
    profileConfirmedByOwner: true,
  };

  const lines = Array.from({ length: lineCount }, (_, idx) => ({
    id: `line_${idx + 1}`,
    invoiceId: 'inv_sample',
    sortOrder: idx,
    productId: null,
    description: `Hybrid Seed Variety #${idx + 1} (5 Kg Pack) <Special & Tested>`,
    hsnSac: idx % 2 === 0 ? '1209' : '3808',
    quantity: idx + 1,
    bagSizeKg: 1.5,
    totalWeightKg: (idx + 1) * 1.5,
    unit: 'Bags',
    ratePaise: 50000,
    discountType: 'FIXED' as const,
    discountValue: 0,
    discountPaise: 0,
    taxableValuePaise: Math.round((idx + 1) * 1.5 * 50000),
    gstRate: mode === 'GST_TAX_INVOICE' ? (idx % 2 === 0 ? 0 : 18) : 0,
    cgstPaise:
      mode === 'GST_TAX_INVOICE' && idx % 2 === 1
        ? Math.round((idx + 1) * 1.5 * 50000 * 0.09)
        : 0,
    sgstPaise:
      mode === 'GST_TAX_INVOICE' && idx % 2 === 1
        ? Math.round((idx + 1) * 1.5 * 50000 * 0.09)
        : 0,
    igstPaise: 0,
    lineTotalPaise: Math.round((idx + 1) * 1.5 * 50000),
  }));

  const totalBags = lines.reduce((s, l) => s + l.quantity, 0);
  const totalWeightKg = lines.reduce((s, l) => s + l.totalWeightKg, 0);

  return {
    id: 'inv_sample',
    invoiceNumber: mode === 'GST_TAX_INVOICE' ? 'RMG/26-27/0001' : 'RMN/26-27/0001',
    series: mode === 'GST_TAX_INVOICE' ? 'GST' : 'NON_GST',
    financialYear: '2026-27',
    sequenceNumber: 1,
    mode,
    status: 'ISSUED',
    issueDate: '2026-05-15',
    dueDate: '2026-05-15',
    supplierSnapshot: supplier,
    buyerId: null,
    buyerSnapshot: {
      name: 'Kisan Agro Store & Co.',
      billingAddress: 'Shop 4, Main Anaj Mandi, Rewari, Haryana - 123401',
      shippingAddress: 'Warehouse 2, Industrial Area, Rewari, Haryana - 123401',
      state: 'Haryana',
      stateCode: '06',
      gstin: mode === 'GST_TAX_INVOICE' ? '06AAAAA0000A1Z5' : '',
      phone: '9988776655',
      email: 'buyer@example.com',
    },
    placeOfSupplyState: 'Haryana',
    placeOfSupplyCode: '06',
    reverseCharge: false,
    deliveryNote: 'DN-101',
    paymentTerms: 'Immediate',
    buyerOrderNo: 'HR-35-AB-1234',
    dispatchDocNo: 'LR-882',
    dispatchedThrough: 'Truck',
    destination: 'Rewari',
    invoiceDiscountType: 'FIXED',
    invoiceDiscountValue: 0,
    roundOffEnabled: true,
    totalBags,
    totalWeightKg,
    grossSubtotalPaise: 150000,
    discountPaise: 0,
    taxableValuePaise: 150000,
    cgstPaise: mode === 'GST_TAX_INVOICE' ? 9000 : 0,
    sgstPaise: mode === 'GST_TAX_INVOICE' ? 9000 : 0,
    igstPaise: 0,
    cessPaise: 0,
    roundOffPaise: 0,
    grandTotalPaise: mode === 'GST_TAX_INVOICE' ? 168000 : 150000,
    amountInWords:
      mode === 'GST_TAX_INVOICE'
        ? 'Rupees One Thousand Six Hundred Eighty Only'
        : 'Rupees One Thousand Five Hundred Only',
    notes: 'Deliver before 5 PM.',
    pdfUri: null,
    pdfGeneratedAt: null,
    pdfGenerationError: null,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: '2026-05-15T10:00:00.000Z',
    updatedAt: '2026-05-15T10:00:00.000Z',
    issuedAt: '2026-05-15T10:00:00.000Z',
    lines,
  };
}

describe('PDF HTML templates & persistence integration', () => {
  it('renders GST Tax Invoice with GSTIN, GST column, CGST/SGST rows, and escapes HTML', () => {
    const html = renderInvoiceHtml(buildSampleInvoice('GST_TAX_INVOICE', 4), {
      logoDataUri: 'data:image/png;base64,AAAA',
    });
    expect(html).toContain('TAX INVOICE');
    expect(html).toContain('Vehicle Number');
    expect(html).toContain('HR-35-AB-1234');
    expect(html).toContain('Transport Mode');
    expect(html).toContain('Truck');
    expect(html).toContain('Qty (Bags)');
    expect(html).toContain('Bag Size (Kg)');
    expect(html).toContain('Rate / Kg');
    expect(html).toContain('10 Bags');
    expect(html).toContain('15 Kg');
    expect(html).not.toContain('Disc.');
    expect(html).not.toContain('Less: Discount');
    expect(html).not.toContain('Dispatched Through');
    expect(html).not.toContain("Buyer's Order No.");
    expect(html).toContain('06AABCU9603R1Z5');
    expect(html).toContain('CGST');
    expect(html).toContain('SGST');
    expect(html).toContain('Tax Summary (Rate-wise)');
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).toContain('&lt;Special &amp; Tested&gt;');
  });

  it('renders Non-GST Commercial Invoice without ANY GST columns, GSTIN, or GST tax rows', () => {
    const html = renderInvoiceHtml(buildSampleInvoice('NON_GST_COMMERCIAL', 3));
    expect(html).toContain('COMMERCIAL INVOICE (NON-GST)');
    expect(html).toContain('GST not charged');
    expect(html).not.toContain('GSTIN/UIN');
    expect(html).not.toContain('>CGST<');
    expect(html).not.toContain('>SGST<');
    expect(html).not.toContain('>IGST<');
    expect(html).not.toContain('Tax Summary');
  });

  it('handles 100-line multi-page invoice HTML with repeated thead and break-inside rules', () => {
    const html = renderInvoiceHtml(buildSampleInvoice('GST_TAX_INVOICE', 100));
    expect(html).toContain('display: table-header-group');
    expect(html).toContain('break-inside: avoid');
    expect(html).toContain('Hybrid Seed Variety #100');
  });

  it('persists PDF path on success and preserves issued number on print failure for recovery', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      await db.runAsync(
        `INSERT INTO business_profile (
          id, legal_name, trade_name, address_line1, address_line2, city, district,
          state, state_code, pin_code, phone, email, is_gst_registered, gst_confirmed_by_owner,
          gstin, logo_uri, bank_account_holder, bank_name, account_number, ifsc, branch,
          declaration, invoice_footer, non_gst_footer_note, signature_label, profile_confirmed_by_owner, updated_at
        ) VALUES (1, 'Ramo Agro', 'Ramo', 'Road 1', '', 'Ateli', 'Mgarh', 'Haryana', '06', '123021', '999', '', 0, 0, '', NULL, 'Ramo', 'Canara', '123', 'CNRB0001234', 'Ateli', 'Decl', 'Footer', 'GST not charged', 'Auth', 1, '2026-05-15');`
      );

      const issued = await invoicesRepo.issueInvoice(db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-05-15',
        dueDate: '2026-05-15',
        buyer: {
          name: 'Buyer X',
          billingAddress: 'Addr',
          shippingAddress: 'Addr',
          state: 'Haryana',
          stateCode: '06',
          gstin: '',
          phone: '',
          email: '',
        },
        placeOfSupplyState: 'Haryana',
        placeOfSupplyCode: '06',
        reverseCharge: false,
        deliveryNote: '',
        paymentTerms: '',
        buyerOrderNo: '',
        dispatchDocNo: '',
        dispatchedThrough: '',
        destination: '',
        invoiceDiscountType: 'FIXED',
        invoiceDiscountValue: 0,
        roundOffEnabled: true,
        notes: '',
        lines: [
          {
            description: 'Seed',
            hsnSac: '',
            quantity: 1,
            unit: 'Bags',
            ratePaise: 50000,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: 0,
          },
        ],
      });

      // 1. Simulate print failure
      (Print.printToFileAsync as jest.Mock).mockRejectedValueOnce(new Error('Printer offline'));
      await expect(generateAndPersistInvoicePdf(db, issued)).rejects.toThrow('Printer offline');

      const afterFail = await invoicesRepo.getById(db, issued.id);
      expect(afterFail?.invoiceNumber).toBe('RMN/26-27/0001');
      expect(afterFail?.pdfUri).toBeNull();
      expect(afterFail?.pdfGenerationError).toContain('Printer offline');

      // 2. Retry succeeds via base64 direct write without calling File.copy()
      const tempPath = 'file:///mock-cache/print-123.pdf';
      const pdfBase64 = Buffer.from('%PDF-1.4 sample').toString('base64');
      (Print.printToFileAsync as jest.Mock).mockResolvedValueOnce({
        uri: tempPath,
        base64: pdfBase64,
        numberOfPages: 1,
      });

      const pdfRes = await generateAndPersistInvoicePdf(db, afterFail!);
      expect(pdfRes.pdfUri).toContain('Ramo-RMN-26-27-0001.pdf');
      expect(pdfRes.fileSize).toBeGreaterThan(0);

      const afterSuccess = await invoicesRepo.getById(db, issued.id);
      expect(afterSuccess?.pdfUri).toBe(pdfRes.pdfUri);
      expect(afterSuccess?.pdfGenerationError).toBeNull();
    } finally {
      close();
    }
  });
});
