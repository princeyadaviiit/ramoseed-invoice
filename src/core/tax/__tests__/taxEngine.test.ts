import {
  amountToWordsINR,
  calculateInvoice,
  computeRoundOffToRupee,
  computeWeightKg,
  formatINR,
  getFinancialYear,
  multiplyBagsWeightAndRatePaise,
  multiplyQuantityAndPaise,
  nextInvoiceNumber,
  rupeesToPaise,
  validateGSTIN,
  validateGSTInvoice,
  validateNonGSTInvoice,
} from '@/core/tax';

describe('Decimal-safe arithmetic & INR formatting', () => {
  it('converts rupee strings and numbers to exact integer paise', () => {
    expect(rupeesToPaise('125.50')).toBe(12550);
    expect(rupeesToPaise('1,23,456.78')).toBe(12345678);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise('0.1')).toBe(10);
    expect(rupeesToPaise('10.005')).toBe(1001);
  });

  it('multiplies decimal quantities and integer paise without float drift', () => {
    expect(multiplyQuantityAndPaise(0.1, 300)).toBe(30);
    expect(multiplyQuantityAndPaise(2.5, 12550)).toBe(31375);
    expect(multiplyQuantityAndPaise(1.333, 10000)).toBe(13330);
  });

  it('computes decimal bags * decimal bagSizeKg * ratePerKgPaise without float drift', () => {
    expect(computeWeightKg(2.5, 1.5)).toBe(3.75);
    expect(multiplyBagsWeightAndRatePaise(2.5, 1.5, 12000)).toBe(45000); // 3.75 kg * Rs 120/kg = Rs 450
    expect(multiplyBagsWeightAndRatePaise(10, 25.5, 4000)).toBe(1020000); // 255 kg * Rs 40/kg = Rs 10,200
  });

  it('computes round-off to nearest whole rupee', () => {
    expect(computeRoundOffToRupee(12540)).toEqual({
      roundOffPaise: -40,
      roundedTotalPaise: 12500,
    });
    expect(computeRoundOffToRupee(12550)).toEqual({
      roundOffPaise: 50,
      roundedTotalPaise: 12600,
    });
    expect(computeRoundOffToRupee(12500)).toEqual({
      roundOffPaise: 0,
      roundedTotalPaise: 12500,
    });
  });

  it('formats paise in Indian numbering system', () => {
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
    expect(formatINR(500, false)).toBe('5.00');
  });
});

describe('Financial Year & Invoice Numbering', () => {
  it('rolls over Financial Year cleanly on April 1', () => {
    expect(getFinancialYear('2026-03-31')).toBe('2025-26');
    expect(getFinancialYear('2026-04-01')).toBe('2026-27');
    expect(getFinancialYear('2027-01-15')).toBe('2026-27');
    expect(getFinancialYear('2027-03-31')).toBe('2026-27');
    expect(getFinancialYear('2027-04-01')).toBe('2027-28');
  });

  it('generates sequential invoice numbers within CGST Rule 46 16-char limit', () => {
    const gst1 = nextInvoiceNumber({
      seriesPrefix: 'RMG',
      financialYear: '2026-27',
      currentCounter: 0,
    });
    expect(gst1.sequence).toBe(1);
    expect(gst1.invoiceNumber).toBe('RMG/26-27/0001');
    expect(gst1.exceedsRule46Length).toBe(false);

    const nonGst42 = nextInvoiceNumber({
      seriesPrefix: 'RMN',
      financialYear: '2026-27',
      currentCounter: 41,
    });
    expect(nonGst42.sequence).toBe(42);
    expect(nonGst42.invoiceNumber).toBe('RMN/26-27/0042');
    expect(nonGst42.exceedsRule46Length).toBe(false);

    const tooLong = nextInvoiceNumber({
      seriesPrefix: 'RAMO-SUPPLIES',
      financialYear: '2026-27',
      currentCounter: 0,
    });
    expect(tooLong.exceedsRule46Length).toBe(true);
  });
});

describe('INR Amount in Words', () => {
  it('formats zero, paise, thousands, lakhs, and crores in Indian style', () => {
    expect(amountToWordsINR(0)).toBe('Rupees Zero Only');
    expect(amountToWordsINR(75)).toBe('Rupees Zero and Seventy Five Paise Only');
    expect(amountToWordsINR(125050)).toBe(
      'Rupees One Thousand Two Hundred Fifty and Fifty Paise Only'
    );
    expect(amountToWordsINR(10000000)).toBe('Rupees One Lakh Only');
    expect(amountToWordsINR(123456789)).toBe(
      'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Eighty Nine Paise Only'
    );
    expect(amountToWordsINR(2500000000)).toBe('Rupees Two Crore Fifty Lakh Only');
  });
});

describe('GST Tax Calculator', () => {
  it('applies CGST + SGST for intra-state GST supply and never adds IGST', () => {
    const result = calculateInvoice({
      mode: 'GST_TAX_INVOICE',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '06',
      roundOffEnabled: true,
      lines: [
        {
          description: 'Hybrid Pesticide 1L',
          hsnSac: '3808',
          quantity: 2,
          unit: 'Ltr',
          ratePaise: 50000, // ₹500.00 each -> ₹1000.00
          gstRate: 18,
        },
        {
          description: 'Certified Wheat Seed 40Kg',
          hsnSac: '1209',
          quantity: 5,
          unit: 'Bags',
          ratePaise: 120000, // ₹1200.00 each -> ₹6000.00
          gstRate: 0,
        },
      ],
    });

    expect(result.supplyTaxType).toBe('INTRA_STATE');
    expect(result.taxableValuePaise).toBe(700000);
    expect(result.cgstPaise).toBe(9000); // 9% of ₹1000 = ₹90
    expect(result.sgstPaise).toBe(9000); // 9% of ₹1000 = ₹90
    expect(result.igstPaise).toBe(0);
    expect(result.totalTaxPaise).toBe(18000);
    expect(result.grandTotalPaise).toBe(718000);
    expect(result.taxBreakupByRate).toHaveLength(2);
  });

  it('applies IGST for inter-state GST supply and never adds CGST/SGST', () => {
    const result = calculateInvoice({
      mode: 'GST_TAX_INVOICE',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '08',
      roundOffEnabled: false,
      lines: [
        {
          description: 'Sprayer Pump',
          hsnSac: '8424',
          quantity: 1,
          unit: 'Pcs',
          ratePaise: 250000,
          gstRate: 12,
        },
      ],
    });

    expect(result.supplyTaxType).toBe('INTER_STATE');
    expect(result.cgstPaise).toBe(0);
    expect(result.sgstPaise).toBe(0);
    expect(result.igstPaise).toBe(30000);
    expect(result.grandTotalPaise).toBe(280000);
  });

  it('handles line-level and invoice-level discounts + round-off accurately', () => {
    const result = calculateInvoice({
      mode: 'GST_TAX_INVOICE',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '06',
      invoiceDiscountType: 'FIXED',
      invoiceDiscountValue: 10000, // ₹100 invoice discount
      roundOffEnabled: true,
      lines: [
        {
          description: 'Item A',
          quantity: 1,
          unit: 'Nos',
          ratePaise: 100000, // ₹1000
          discountType: 'PERCENT',
          discountValue: 10, // ₹100 -> net ₹900
          gstRate: 18,
        },
        {
          description: 'Item B',
          quantity: 1,
          unit: 'Nos',
          ratePaise: 10000, // ₹100
          gstRate: 5,
        },
      ],
    });

    expect(result.grossSubtotalPaise).toBe(110000);
    expect(result.lineDiscountTotalPaise).toBe(10000);
    expect(result.invoiceDiscountPaise).toBe(10000);
    expect(result.taxableValuePaise).toBe(90000); // ₹900 after both discounts
    expect(result.cgstPaise + result.sgstPaise).toBe(result.totalTaxPaise);
    expect(result.grandTotalPaise % 100).toBe(0);
  });

  it('calculates totalBags, totalWeightKg, and per-kg GST amounts accurately', () => {
    const result = calculateInvoice({
      mode: 'GST_TAX_INVOICE',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '06',
      roundOffEnabled: true,
      lines: [
        {
          description: 'Seed Lot A',
          hsnSac: '1209',
          quantity: 2.5,
          bagSizeKg: 1.5,
          unit: 'Bags',
          ratePaise: 20000, // 3.75 kg * Rs 200/kg = Rs 750
          gstRate: 18,
        },
        {
          description: 'Seed Lot B',
          hsnSac: '1209',
          quantity: 4,
          bagSizeKg: 25,
          unit: 'Bags',
          ratePaise: 5000, // 100 kg * Rs 50/kg = Rs 5000
          gstRate: 5,
        },
      ],
    });

    expect(result.totalBags).toBe(6.5);
    expect(result.totalWeightKg).toBe(103.75);
    expect(result.taxableValuePaise).toBe(575000);
    expect(result.cgstPaise + result.sgstPaise).toBe(result.totalTaxPaise);
    expect(result.grandTotalPaise % 100).toBe(0);
  });

  it('never adds GST in Non-GST Commercial mode even if line has default gstRate', () => {
    const result = calculateInvoice({
      mode: 'NON_GST_COMMERCIAL',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '08',
      roundOffEnabled: true,
      lines: [
        {
          description: 'Seeds Bag',
          quantity: 3,
          unit: 'Bags',
          ratePaise: 45000,
          gstRate: 18,
        },
      ],
    });

    expect(result.supplyTaxType).toBe('NONE');
    expect(result.cgstPaise).toBe(0);
    expect(result.sgstPaise).toBe(0);
    expect(result.igstPaise).toBe(0);
    expect(result.totalTaxPaise).toBe(0);
    expect(result.grandTotalPaise).toBe(135000);
  });
});

describe('GSTIN & Invoice Validators', () => {
  it('validates GSTIN format and check digit', () => {
    // Construct a valid synthetic GSTIN and verify its check digit
    const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const base14 = '06AABCU9603R1Z';
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      const cp = alphabet.indexOf(base14[i]);
      const p = cp * (i % 2 === 0 ? 1 : 2);
      sum += Math.floor(p / 36) + (p % 36);
    }
    const checkChar = alphabet[(36 - (sum % 36)) % 36];
    const validGstin = `${base14}${checkChar}`;

    expect(validateGSTIN(validGstin).valid).toBe(true);
    expect(validateGSTIN(`${base14}${checkChar === 'A' ? 'B' : 'A'}`).valid).toBe(false);
    expect(validateGSTIN('SHORT').valid).toBe(false);
  });

  it('enforces Rule 46 unregistered >= ₹50,000 recipient address/state requirement', () => {
    const calc = calculateInvoice({
      mode: 'GST_TAX_INVOICE',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '06',
      lines: [
        {
          description: 'Bulk Seed Lot',
          hsnSac: '1209',
          quantity: 100,
          unit: 'Bags',
          ratePaise: 60000, // ₹60,000
          gstRate: 5,
        },
      ],
    });

    const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const base14 = '06AABCU9603R1Z';
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      const cp = alphabet.indexOf(base14[i]);
      const p = cp * (i % 2 === 0 ? 1 : 2);
      sum += Math.floor(p / 36) + (p % 36);
    }
    const validGstin = `${base14}${alphabet[(36 - (sum % 36)) % 36]}`;

    const res = validateGSTInvoice(
      {
        mode: 'GST_TAX_INVOICE',
        issueDate: '2026-05-01',
        placeOfSupplyStateCode: '06',
        calculation: calc,
        buyer: {
          name: 'Cash Buyer',
          billingAddress: '',
          stateCode: '',
        },
      },
      {
        legalName: 'Ramo Seeds',
        addressLine1: 'Rewari Road',
        stateCode: '06',
        isGstRegistered: true,
        gstConfirmedByOwner: true,
        gstin: validGstin,
      }
    );

    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.field === 'buyer.billingAddress')).toBe(true);
    expect(res.errors.some((e) => e.field === 'buyer.stateCode')).toBe(true);
  });

  it('warns when a GST-registered profile creates a Non-GST Commercial Invoice', () => {
    const calc = calculateInvoice({
      mode: 'NON_GST_COMMERCIAL',
      supplierStateCode: '06',
      placeOfSupplyStateCode: '06',
      lines: [
        {
          description: 'Seeds',
          quantity: 1,
          unit: 'Bags',
          ratePaise: 10000,
          gstRate: 0,
        },
      ],
    });
    const res = validateNonGSTInvoice(
      {
        mode: 'NON_GST_COMMERCIAL',
        issueDate: '2026-05-01',
        placeOfSupplyStateCode: '06',
        calculation: calc,
        buyer: {
          name: 'Farmer A',
          billingAddress: 'Village X',
          stateCode: '06',
        },
      },
      {
        legalName: 'Ramo Seeds',
        addressLine1: 'Rewari Road',
        stateCode: '06',
        isGstRegistered: true,
        gstConfirmedByOwner: true,
      }
    );

    expect(res.valid).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
  });
});
