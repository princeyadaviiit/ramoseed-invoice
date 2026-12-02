import { amountToWordsINR } from './amountToWords';
import {
  applyBpsToPaise,
  computeRoundOffToRupee,
  computeWeightKg,
  multiplyBagsWeightAndRatePaise,
  percentToBps,
  roundHalfUpDiv,
} from './decimalMath';
import {
  CalculatedLine,
  InvoiceCalculationInput,
  InvoiceCalculationResult,
  InvoiceLineInput,
  InvoiceMode,
  SupplyTaxType,
  TaxRateSummary,
} from './types';

export function determineSupplyTaxType(params: {
  mode: InvoiceMode;
  supplierStateCode: string;
  placeOfSupplyStateCode: string;
}): SupplyTaxType {
  if (params.mode === 'NON_GST_COMMERCIAL') {
    return 'NONE';
  }
  const sup = params.supplierStateCode.trim().padStart(2, '0');
  const pos = params.placeOfSupplyStateCode.trim().padStart(2, '0');
  if (!sup || !pos) {
    return 'INTRA_STATE';
  }
  return sup === pos ? 'INTRA_STATE' : 'INTER_STATE';
}

function computeLineDiscountPaise(grossPaise: number, line: InvoiceLineInput): number {
  const value = line.discountValue ?? 0;
  if (!Number.isFinite(value) || value <= 0 || grossPaise <= 0) return 0;
  if (line.discountType === 'FIXED') {
    return Math.min(grossPaise, Math.max(0, Math.round(value)));
  }
  const clampedPct = Math.min(100, Math.max(0, value));
  return Math.min(grossPaise, applyBpsToPaise(grossPaise, percentToBps(clampedPct)));
}

function distributeInvoiceDiscount(
  netAfterLineDiscountPaiseList: number[],
  totalInvoiceDiscountPaise: number
): number[] {
  const n = netAfterLineDiscountPaiseList.length;
  if (n === 0 || totalInvoiceDiscountPaise <= 0) {
    return new Array(n).fill(0);
  }
  const baseTotal = netAfterLineDiscountPaiseList.reduce((acc, v) => acc + v, 0);
  if (baseTotal <= 0) {
    return new Array(n).fill(0);
  }
  const clampedTotalDiscount = Math.min(baseTotal, Math.round(totalInvoiceDiscountPaise));
  const shares = netAfterLineDiscountPaiseList.map((val) =>
    roundHalfUpDiv(val * clampedTotalDiscount, baseTotal)
  );

  // Reconcile rounding difference so sum(shares) === clampedTotalDiscount
  let diff = clampedTotalDiscount - shares.reduce((acc, v) => acc + v, 0);
  if (diff !== 0) {
    let targetIdx = 0;
    for (let i = 1; i < n; i++) {
      if (netAfterLineDiscountPaiseList[i] > netAfterLineDiscountPaiseList[targetIdx]) {
        targetIdx = i;
      }
    }
    shares[targetIdx] = Math.max(
      0,
      Math.min(netAfterLineDiscountPaiseList[targetIdx], shares[targetIdx] + diff)
    );
  }

  return shares;
}

/**
 * Pure financial & GST calculation engine for both GST Tax Invoice and Non-GST Commercial Invoice.
 * Computes line amounts using (Bags * Bag Size in Kg) * Rate per Kg with integer paise arithmetic.
 */
export function calculateInvoice(input: InvoiceCalculationInput): InvoiceCalculationResult {
  const supplyTaxType = determineSupplyTaxType({
    mode: input.mode,
    supplierStateCode: input.supplierStateCode,
    placeOfSupplyStateCode: input.placeOfSupplyStateCode,
  });

  const baseLines = input.lines.map((line) => {
    const bagSizeKg =
      line.bagSizeKg !== undefined && Number.isFinite(line.bagSizeKg) && line.bagSizeKg >= 0
        ? line.bagSizeKg
        : 1;
    const totalWeightKg = computeWeightKg(line.quantity, bagSizeKg);
    const grossAmountPaise = multiplyBagsWeightAndRatePaise(
      line.quantity,
      bagSizeKg,
      line.ratePaise
    );
    const lineDiscountPaise = computeLineDiscountPaise(grossAmountPaise, line);
    const netAfterLineDiscountPaise = Math.max(0, grossAmountPaise - lineDiscountPaise);
    return {
      line,
      bagSizeKg,
      totalWeightKg,
      grossAmountPaise,
      lineDiscountPaise,
      netAfterLineDiscountPaise,
    };
  });

  const totalAfterLineDiscountPaise = baseLines.reduce(
    (sum, item) => sum + item.netAfterLineDiscountPaise,
    0
  );

  let requestedInvoiceDiscountPaise = 0;
  const invDiscVal = input.invoiceDiscountValue ?? 0;
  if (Number.isFinite(invDiscVal) && invDiscVal > 0 && totalAfterLineDiscountPaise > 0) {
    if (input.invoiceDiscountType === 'FIXED') {
      requestedInvoiceDiscountPaise = Math.min(
        totalAfterLineDiscountPaise,
        Math.round(invDiscVal)
      );
    } else {
      const clampedPct = Math.min(100, Math.max(0, invDiscVal));
      requestedInvoiceDiscountPaise = Math.min(
        totalAfterLineDiscountPaise,
        applyBpsToPaise(totalAfterLineDiscountPaise, percentToBps(clampedPct))
      );
    }
  }

  const invoiceDiscountShares = distributeInvoiceDiscount(
    baseLines.map((b) => b.netAfterLineDiscountPaise),
    requestedInvoiceDiscountPaise
  );

  const rateMap = new Map<number, TaxRateSummary>();

  const calculatedLines: CalculatedLine[] = baseLines.map((item, idx) => {
    const invoiceDiscountSharePaise = invoiceDiscountShares[idx] ?? 0;
    const discountPaise = item.lineDiscountPaise + invoiceDiscountSharePaise;
    const taxableValuePaise = Math.max(
      0,
      item.netAfterLineDiscountPaise - invoiceDiscountSharePaise
    );

    const effectiveGstRate = supplyTaxType === 'NONE' ? 0 : Math.max(0, item.line.gstRate ?? 0);
    const gstBps = percentToBps(effectiveGstRate);

    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;
    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (supplyTaxType === 'INTRA_STATE' && gstBps > 0) {
      cgstRate = effectiveGstRate / 2;
      sgstRate = effectiveGstRate / 2;
      const totalLineGst = applyBpsToPaise(taxableValuePaise, gstBps);
      cgstPaise = Math.floor(totalLineGst / 2);
      sgstPaise = totalLineGst - cgstPaise;
    } else if (supplyTaxType === 'INTER_STATE' && gstBps > 0) {
      igstRate = effectiveGstRate;
      igstPaise = applyBpsToPaise(taxableValuePaise, gstBps);
    }

    const totalTaxPaise = cgstPaise + sgstPaise + igstPaise;
    const lineTotalPaise = taxableValuePaise + totalTaxPaise;

    if (supplyTaxType !== 'NONE') {
      const existing = rateMap.get(effectiveGstRate) ?? {
        gstRate: effectiveGstRate,
        taxableValuePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
      };
      existing.taxableValuePaise += taxableValuePaise;
      existing.cgstPaise += cgstPaise;
      existing.sgstPaise += sgstPaise;
      existing.igstPaise += igstPaise;
      existing.totalTaxPaise += totalTaxPaise;
      rateMap.set(effectiveGstRate, existing);
    }

    return {
      id: item.line.id,
      productId: item.line.productId ?? null,
      description: item.line.description,
      hsnSac: (item.line.hsnSac ?? '').trim(),
      quantity: item.line.quantity,
      bagSizeKg: item.bagSizeKg,
      totalWeightKg: item.totalWeightKg,
      unit: item.line.unit || 'Bags',
      ratePaise: Math.round(item.line.ratePaise),
      grossAmountPaise: item.grossAmountPaise,
      lineDiscountPaise: item.lineDiscountPaise,
      invoiceDiscountSharePaise,
      discountPaise,
      taxableValuePaise,
      gstRate: effectiveGstRate,
      cgstRate,
      sgstRate,
      igstRate,
      cgstPaise,
      sgstPaise,
      igstPaise,
      cessPaise: 0,
      totalTaxPaise,
      lineTotalPaise,
    };
  });

  const totalBags = Number(calculatedLines.reduce((s, l) => s + l.quantity, 0).toFixed(3));
  const totalWeightKg = Number(
    calculatedLines.reduce((s, l) => s + l.totalWeightKg, 0).toFixed(6)
  );
  const grossSubtotalPaise = calculatedLines.reduce((s, l) => s + l.grossAmountPaise, 0);
  const lineDiscountTotalPaise = calculatedLines.reduce((s, l) => s + l.lineDiscountPaise, 0);
  const invoiceDiscountPaise = calculatedLines.reduce(
    (s, l) => s + l.invoiceDiscountSharePaise,
    0
  );
  const totalDiscountPaise = lineDiscountTotalPaise + invoiceDiscountPaise;
  const taxableValuePaise = calculatedLines.reduce((s, l) => s + l.taxableValuePaise, 0);
  const cgstPaise = calculatedLines.reduce((s, l) => s + l.cgstPaise, 0);
  const sgstPaise = calculatedLines.reduce((s, l) => s + l.sgstPaise, 0);
  const igstPaise = calculatedLines.reduce((s, l) => s + l.igstPaise, 0);
  const totalTaxPaise = cgstPaise + sgstPaise + igstPaise;
  const totalBeforeRoundOffPaise = taxableValuePaise + totalTaxPaise;

  const { roundOffPaise, roundedTotalPaise } = input.roundOffEnabled
    ? computeRoundOffToRupee(totalBeforeRoundOffPaise)
    : { roundOffPaise: 0, roundedTotalPaise: totalBeforeRoundOffPaise };

  const taxBreakupByRate = Array.from(rateMap.values()).sort((a, b) => a.gstRate - b.gstRate);

  return {
    mode: input.mode,
    supplyTaxType,
    reverseCharge: input.mode === 'GST_TAX_INVOICE' ? Boolean(input.reverseCharge) : false,
    lines: calculatedLines,
    totalBags,
    totalWeightKg,
    grossSubtotalPaise,
    lineDiscountTotalPaise,
    invoiceDiscountPaise,
    totalDiscountPaise,
    taxableValuePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    cessPaise: 0,
    totalTaxPaise,
    totalBeforeRoundOffPaise,
    roundOffPaise,
    grandTotalPaise: roundedTotalPaise,
    taxBreakupByRate,
    amountInWords: amountToWordsINR(roundedTotalPaise),
  };
}
