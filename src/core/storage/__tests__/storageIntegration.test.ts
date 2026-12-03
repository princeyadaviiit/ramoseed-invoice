import {
  appSettingsRepo,
  businessProfileRepo,
  invoicesRepo,
  partiesRepo,
  productsRepo,
  runMigrations,
} from '@/core/storage';
import {
  restoreBackupPayloadToDatabase,
  serializeDatabaseToBackupPayload,
} from '@/features/settings/backupService';

import { createTestSqliteDb } from './nodeSqliteAdapter';

function makeValidGstin(stateCode = '06'): string {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const base14 = `${stateCode}AABCU9603R1Z`;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const cp = alphabet.indexOf(base14[i]);
    const p = cp * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  const check = alphabet[(36 - (sum % 36)) % 36];
  return `${base14}${check}`;
}

describe('SQLite Storage & Transaction Integration Tests', () => {
  it('runs migrations idempotently through v3', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      const v1 = await runMigrations(db);
      const v2 = await runMigrations(db);
      expect(v1).toBe(3);
      expect(v2).toBe(3);
      const rows = await db.getAllAsync<{ version: number }>(
        'SELECT version FROM schema_migrations;'
      );
      expect(rows).toHaveLength(3);
    } finally {
      close();
    }
  });

  it('issues GST and Non-GST invoices in separate sequential FY series and freezes snapshots', async () => {
    const { db, close } = await createTestSqliteDb();
    try {
      const gstin = makeValidGstin('06');
      await businessProfileRepo.save(db, {
        legalName: 'Ramo Agro Enterprises',
        tradeName: 'Ramo',
        addressLine1: 'Rewari Road, Ateli Mandi',
        addressLine2: '',
        city: 'Ateli Mandi',
        district: 'Mahendragarh',
        state: 'Haryana',
        stateCode: '06',
        pinCode: '123021',
        phone: '9876543210',
        email: 'owner@example.com',
        isGstRegistered: true,
        gstConfirmedByOwner: true,
        gstin,
        logoUri: null,
        bankAccountHolder: 'Ramo Agro Enterprises',
        bankName: 'Canara Bank',
        accountNumber: '1234567890',
        ifsc: 'CNRB0001234',
        branch: 'Ateli',
        declaration: 'Declared true and correct.',
        invoiceFooter: 'Computer Generated Invoice',
        nonGstFooterNote: 'GST not charged',
        signatureLabel: 'Authorised Signatory',
        profileConfirmedByOwner: true,
      });

      const party = await partiesRepo.upsert(db, {
        name: 'Kisan Beej Kendra',
        billingAddress: 'Main Market, Narnaul',
        shippingAddress: 'Main Market, Narnaul',
        state: 'Haryana',
        stateCode: '06',
        gstin: '',
        phone: '9998887776',
        email: '',
      });

      const product = await productsRepo.upsert(db, {
        name: 'Mustard Seed 1Kg',
        description: 'Mustard Seed Pack 1Kg',
        hsnSac: '1205',
        unit: 'Bags',
        defaultBagSizeKg: 1.5,
        defaultRatePaise: 45000,
        defaultGstRate: 5,
        isActive: true,
      });

      const gstInv1 = await invoicesRepo.issueInvoice(db, {
        mode: 'GST_TAX_INVOICE',
        issueDate: '2026-05-10',
        dueDate: '2026-05-10',
        buyerId: party.id,
        buyer: {
          name: party.name,
          billingAddress: party.billingAddress,
          shippingAddress: party.shippingAddress,
          state: party.state,
          stateCode: party.stateCode,
          gstin: party.gstin,
          phone: party.phone,
          email: party.email,
        },
        placeOfSupplyState: 'Haryana',
        placeOfSupplyCode: '06',
        reverseCharge: false,
        deliveryNote: '',
        paymentTerms: 'Cash',
        buyerOrderNo: 'HR-35-AB-1234',
        dispatchDocNo: '',
        dispatchedThrough: 'Tempo',
        destination: 'Narnaul',
        invoiceDiscountType: 'FIXED',
        invoiceDiscountValue: 0,
        roundOffEnabled: true,
        notes: '',
        lines: [
          {
            productId: product.id,
            description: product.description,
            hsnSac: product.hsnSac,
            quantity: 2,
            bagSizeKg: product.defaultBagSizeKg,
            unit: product.unit,
            ratePaise: product.defaultRatePaise,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: product.defaultGstRate,
          },
        ],
      });

      expect(gstInv1.invoiceNumber).toBe('RMG/26-27/0001');
      expect(gstInv1.totalBags).toBe(2);
      expect(gstInv1.totalWeightKg).toBe(3);
      expect(gstInv1.taxableValuePaise).toBe(135000); // 2 * 1.5 * 450 = 1350
      expect(gstInv1.cgstPaise).toBe(3375);
      expect(gstInv1.sgstPaise).toBe(3375);

      const nonGstInv1 = await invoicesRepo.issueInvoice(db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-05-11',
        dueDate: '2026-05-11',
        buyerId: party.id,
        buyer: {
          name: party.name,
          billingAddress: party.billingAddress,
          shippingAddress: party.shippingAddress,
          state: party.state,
          stateCode: party.stateCode,
          gstin: '',
          phone: party.phone,
          email: party.email,
        },
        placeOfSupplyState: 'Haryana',
        placeOfSupplyCode: '06',
        reverseCharge: false,
        deliveryNote: '',
        paymentTerms: 'Cash',
        buyerOrderNo: '',
        dispatchDocNo: '',
        dispatchedThrough: '',
        destination: 'Narnaul',
        invoiceDiscountType: 'FIXED',
        invoiceDiscountValue: 0,
        roundOffEnabled: true,
        notes: '',
        lines: [
          {
            productId: product.id,
            description: product.description,
            hsnSac: product.hsnSac,
            quantity: 2,
            unit: product.unit,
            ratePaise: 45000,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: 18, // Ignored in Non-GST mode
          },
        ],
      });

      expect(nonGstInv1.invoiceNumber).toBe('RMN/26-27/0001');
      expect(nonGstInv1.cgstPaise).toBe(0);
      expect(nonGstInv1.sgstPaise).toBe(0);
      expect(nonGstInv1.igstPaise).toBe(0);

      // Mutating business profile later must NOT mutate issued invoice snapshots
      await businessProfileRepo.save(db, {
        ...(await businessProfileRepo.get(db)),
        legalName: 'Changed Later Entity',
      });
      const reloadedGst1 = await invoicesRepo.getById(db, gstInv1.id);
      expect(reloadedGst1?.supplierSnapshot.legalName).toBe('Ramo Agro Enterprises');

      // Default setting frees cancelled invoice numbers for reuse on next issue
      const cancelRes = await invoicesRepo.cancelInvoice(
        db,
        gstInv1.id,
        'Data entry correction'
      );
      expect(cancelRes.cancelledInvoiceNumber).toBe('RMG/26-27/0001');
      expect(cancelRes.numberReleasedForReuse).toBe(true);

      const cancelled = await invoicesRepo.getById(db, gstInv1.id);
      expect(cancelled?.status).toBe('CANCELLED');
      expect(cancelled?.invoiceNumber).toBeNull();
      expect(cancelled?.cancelledInvoiceNumber).toBe('RMG/26-27/0001');

      const previewReused = await invoicesRepo.previewNextInvoiceNumber(
        db,
        'GST_TAX_INVOICE',
        '2026-05-12'
      );
      expect(previewReused.invoiceNumber).toBe('RMG/26-27/0001');
      expect(previewReused.isReusedCancelledNumber).toBe(true);

      const dupDraft = await invoicesRepo.duplicateAsDraft(db, gstInv1.id);
      expect(dupDraft.status).toBe('DRAFT');
      expect(dupDraft.invoiceNumber).toBeNull();
      const gstInv2 = await invoicesRepo.issueInvoice(db, {
        id: dupDraft.id,
        mode: dupDraft.mode,
        issueDate: '2026-05-12',
        dueDate: '2026-05-12',
        buyerId: dupDraft.buyerId,
        buyer: dupDraft.buyerSnapshot,
        placeOfSupplyState: dupDraft.placeOfSupplyState,
        placeOfSupplyCode: dupDraft.placeOfSupplyCode,
        reverseCharge: dupDraft.reverseCharge,
        deliveryNote: dupDraft.deliveryNote,
        paymentTerms: dupDraft.paymentTerms,
        buyerOrderNo: dupDraft.buyerOrderNo,
        dispatchDocNo: dupDraft.dispatchDocNo,
        dispatchedThrough: dupDraft.dispatchedThrough,
        destination: dupDraft.destination,
        invoiceDiscountType: dupDraft.invoiceDiscountType,
        invoiceDiscountValue: dupDraft.invoiceDiscountValue,
        roundOffEnabled: dupDraft.roundOffEnabled,
        notes: dupDraft.notes,
        lines: dupDraft.lines,
      });
      // Reused #0001 from cancelled invoice; next new invoice advances to #0002
      expect(gstInv2.invoiceNumber).toBe('RMG/26-27/0001');
      expect(gstInv2.totalBags).toBe(2);
      expect(gstInv2.totalWeightKg).toBe(3);
      expect(await invoicesRepo.getReusableNumbers(db)).toHaveLength(0);

      const freshLines = dupDraft.lines.map(({ id: _omit, ...rest }) => rest);

      const gstInv3 = await invoicesRepo.issueInvoice(db, {
        mode: 'GST_TAX_INVOICE',
        issueDate: '2026-05-13',
        dueDate: '2026-05-13',
        buyerId: dupDraft.buyerId,
        buyer: dupDraft.buyerSnapshot,
        placeOfSupplyState: dupDraft.placeOfSupplyState,
        placeOfSupplyCode: dupDraft.placeOfSupplyCode,
        reverseCharge: dupDraft.reverseCharge,
        deliveryNote: dupDraft.deliveryNote,
        paymentTerms: dupDraft.paymentTerms,
        buyerOrderNo: dupDraft.buyerOrderNo,
        dispatchDocNo: dupDraft.dispatchDocNo,
        dispatchedThrough: dupDraft.dispatchedThrough,
        destination: dupDraft.destination,
        invoiceDiscountType: dupDraft.invoiceDiscountType,
        invoiceDiscountValue: dupDraft.invoiceDiscountValue,
        roundOffEnabled: dupDraft.roundOffEnabled,
        notes: dupDraft.notes,
        lines: freshLines,
      });
      expect(gstInv3.invoiceNumber).toBe('RMG/26-27/0002');

      // Disabling reuseCancelledNumbers keeps cancelled invoice number retired permanently
      await appSettingsRepo.save(db, { reuseCancelledNumbers: false });
      const retiredRes = await invoicesRepo.cancelInvoice(
        db,
        gstInv3.id,
        'Strict GST audit test'
      );
      expect(retiredRes.numberReleasedForReuse).toBe(false);
      const retiredInv = await invoicesRepo.getById(db, gstInv3.id);
      expect(retiredInv?.invoiceNumber).toBe('RMG/26-27/0002');
      expect(await invoicesRepo.getReusableNumbers(db)).toHaveLength(0);

      const gstInv4 = await invoicesRepo.issueInvoice(db, {
        mode: 'GST_TAX_INVOICE',
        issueDate: '2026-05-14',
        dueDate: '2026-05-14',
        buyerId: dupDraft.buyerId,
        buyer: dupDraft.buyerSnapshot,
        placeOfSupplyState: dupDraft.placeOfSupplyState,
        placeOfSupplyCode: dupDraft.placeOfSupplyCode,
        reverseCharge: dupDraft.reverseCharge,
        deliveryNote: dupDraft.deliveryNote,
        paymentTerms: dupDraft.paymentTerms,
        buyerOrderNo: dupDraft.buyerOrderNo,
        dispatchDocNo: dupDraft.dispatchDocNo,
        dispatchedThrough: dupDraft.dispatchedThrough,
        destination: dupDraft.destination,
        invoiceDiscountType: dupDraft.invoiceDiscountType,
        invoiceDiscountValue: dupDraft.invoiceDiscountValue,
        roundOffEnabled: dupDraft.roundOffEnabled,
        notes: dupDraft.notes,
        lines: freshLines,
      });
      expect(gstInv4.invoiceNumber).toBe('RMG/26-27/0003');
    } finally {
      close();
    }
  });

  it('rolls back on invalid issue without consuming sequence number, and restores backup cleanly', async () => {
    const { db, close } = await createTestSqliteDb();
    const targetDbEnv = await createTestSqliteDb();
    try {
      await businessProfileRepo.save(db, {
        legalName: 'Ramo Agro',
        tradeName: 'Ramo',
        addressLine1: 'Rewari Road',
        addressLine2: '',
        city: 'Ateli',
        district: 'Mahendragarh',
        state: 'Haryana',
        stateCode: '06',
        pinCode: '123021',
        phone: '9876543210',
        email: '',
        isGstRegistered: false,
        gstConfirmedByOwner: false,
        gstin: '',
        logoUri: null,
        bankAccountHolder: 'Ramo Agro',
        bankName: 'Canara Bank',
        accountNumber: '1111222233',
        ifsc: 'CNRB0001234',
        branch: 'Ateli',
        declaration: 'Declared true.',
        invoiceFooter: 'Computer Generated Invoice',
        nonGstFooterNote: 'GST not charged',
        signatureLabel: 'Authorised Signatory',
        profileConfirmedByOwner: true,
      });

      // Invalid GST issue (not GST registered) must fail without touching sequence
      await expect(
        invoicesRepo.issueInvoice(db, {
          mode: 'GST_TAX_INVOICE',
          issueDate: '2026-06-01',
          dueDate: '2026-06-01',
          buyer: {
            name: 'Buyer 1',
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
              description: 'Item',
              hsnSac: '1209',
              quantity: 1,
              unit: 'Bags',
              ratePaise: 50000,
              discountType: 'FIXED',
              discountValue: 0,
              gstRate: 5,
            },
          ],
        })
      ).rejects.toThrow();
      expect(await invoicesRepo.getSequences(db)).toHaveLength(0);

      // Valid Non-GST issue
      await appSettingsRepo.save(db, { nonGstSeriesPrefix: 'RMN' });
      const issued = await invoicesRepo.issueInvoice(db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-06-01',
        dueDate: '2026-06-01',
        buyer: {
          name: 'Buyer 1',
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
            description: 'Seed Bag',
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
      await invoicesRepo.attachPdf(
        db,
        issued.id,
        'file:///doc/invoices/2026-27/Ramo-RMN-26-27-0001.pdf'
      );

      // Issue a second Non-GST invoice then cancel #1 so backup captures reusable pool
      const issued2 = await invoicesRepo.issueInvoice(db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-06-01',
        dueDate: '2026-06-01',
        buyer: {
          name: 'Buyer 1B',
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
            description: 'Seed Bag',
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
      expect(issued2.invoiceNumber).toBe('RMN/26-27/0002');
      await invoicesRepo.cancelInvoice(db, issued.id, 'Backup reuse test');

      // Backup & restore into fresh database
      const backupPayload = await serializeDatabaseToBackupPayload(db);
      expect(backupPayload.reusableNumbers).toHaveLength(1);
      const restoredStats = await restoreBackupPayloadToDatabase(
        targetDbEnv.db,
        backupPayload,
        (rec, archivePath) => (archivePath ? `file:///restored/${rec.id}.pdf` : null)
      );
      expect(restoredStats.restoredInvoices).toBe(2);

      // First issue after restore reuses queued cancelled #0001
      const reusedAfterRestore = await invoicesRepo.issueInvoice(targetDbEnv.db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-06-02',
        dueDate: '2026-06-02',
        buyer: {
          name: 'Buyer 2',
          billingAddress: 'Addr 2',
          shippingAddress: 'Addr 2',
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
            description: 'Seed Bag 2',
            hsnSac: '',
            quantity: 2,
            unit: 'Bags',
            ratePaise: 50000,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: 0,
          },
        ],
      });
      expect(reusedAfterRestore.invoiceNumber).toBe('RMN/26-27/0001');

      // Subsequent issue after draining pool advances sequence to #0003 (not duplicating #0002)
      const nextAfterRestore = await invoicesRepo.issueInvoice(targetDbEnv.db, {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-06-02',
        dueDate: '2026-06-02',
        buyer: {
          name: 'Buyer 3',
          billingAddress: 'Addr 3',
          shippingAddress: 'Addr 3',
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
            description: 'Seed Bag 3',
            hsnSac: '',
            quantity: 2,
            unit: 'Bags',
            ratePaise: 50000,
            discountType: 'FIXED',
            discountValue: 0,
            gstRate: 0,
          },
        ],
      });
      expect(nextAfterRestore.invoiceNumber).toBe('RMN/26-27/0003');
    } finally {
      close();
      targetDbEnv.close();
    }
  });
});
