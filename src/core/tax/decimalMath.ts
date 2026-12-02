/**
 * Exact decimal-safe integer arithmetic helpers for monetary values in paise
 * and decimal material quantities/weights.
 * Avoids IEEE-754 binary floating-point rounding drift.
 */

const SCALE_QUANTITY = 1000; // Up to 3 decimal places for bags or bag size in kg
const SCALE_WEIGHT = 1000000; // 1000 * 1000 micro-kg for exact bags * bagSizeKg
const BPS_DENOMINATOR = 10000; // 100% = 10000 basis points (0.01% precision)

/**
 * Divide numerator by denominator with standard commercial half-up rounding.
 */
export function roundHalfUpDiv(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    throw new Error(`Invalid division inputs: ${numerator} / ${denominator}`);
  }
  const bigNum = BigInt(Math.round(numerator));
  const bigDen = BigInt(Math.round(denominator));
  return roundHalfUpBigInt(bigNum, bigDen);
}

function roundHalfUpBigInt(bigNum: bigint, bigDen: bigint): number {
  if (bigDen === 0n) {
    throw new Error('Division by zero');
  }
  const sign = bigNum < 0n !== bigDen < 0n ? -1n : 1n;
  const absNum = bigNum < 0n ? -bigNum : bigNum;
  const absDen = bigDen < 0n ? -bigDen : bigDen;
  const quotient = absNum / absDen;
  const remainder = absNum % absDen;
  const rounded = remainder * 2n >= absDen ? quotient + 1n : quotient;
  return Number(sign * rounded);
}

/**
 * Convert a rupee number or numeric string (e.g. "125.50" or 125.5) into integer paise.
 */
export function rupeesToPaise(rupees: number | string): number {
  if (typeof rupees === 'number') {
    if (!Number.isFinite(rupees)) return 0;
    const str = rupees.toFixed(4);
    return rupeesToPaise(str);
  }
  const trimmed = rupees.trim().replace(/,/g, '');
  if (!trimmed) return 0;
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  if (!/^\d*(\.\d*)?$/.test(unsigned) || unsigned === '.') {
    return 0;
  }
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = Number(intPartRaw || '0');
  const paddedFrac = (fracPartRaw + '000').slice(0, 3);
  const twoDigits = Number(paddedFrac.slice(0, 2));
  const thirdDigit = Number(paddedFrac[2]);
  const paise = intPart * 100 + twoDigits + (thirdDigit >= 5 ? 1 : 0);
  return negative ? -paise : paise;
}

/**
 * Convert integer paise to a fixed 2-decimal rupee string (without currency symbol).
 */
export function paiseToRupeesFixed(paise: number): string {
  const safe = Math.round(paise);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  return `${sign}${rupees}.${remPaise.toString().padStart(2, '0')}`;
}

/**
 * Format integer paise using Indian numbering system (en-IN), e.g. "₹1,25,000.50".
 */
export function formatINR(paise: number, includeSymbol = true): string {
  const safe = Math.round(paise);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const rupees = abs / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${sign}${includeSymbol ? '₹' : ''}${formatted}`;
}

/**
 * Scale a decimal quantity (e.g. 2.5) safely to milli-units (2500).
 */
export function quantityToMilliUnits(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity < 0) return 0;
  return Math.round(Number(quantity.toFixed(3)) * SCALE_QUANTITY);
}

/**
 * Compute exact total material weight in Kg from decimal bags and decimal bagSizeKg.
 */
export function computeWeightKg(bags: number, bagSizeKg: number): number {
  const milliBags = quantityToMilliUnits(bags);
  const milliSize = quantityToMilliUnits(bagSizeKg);
  const microKg = milliBags * milliSize;
  return Number((microKg / SCALE_WEIGHT).toFixed(6));
}

/**
 * Multiply decimal quantity by integer ratePaise with half-up rounding to integer paise.
 */
export function multiplyQuantityAndPaise(quantity: number, ratePaise: number): number {
  const milliQty = quantityToMilliUnits(quantity);
  const safeRate = Math.round(ratePaise);
  return roundHalfUpDiv(milliQty * safeRate, SCALE_QUANTITY);
}

/**
 * Multiply (bags * bagSizeKg) by ratePerKgPaise with BigInt half-up rounding to integer paise.
 */
export function multiplyBagsWeightAndRatePaise(
  bags: number,
  bagSizeKg: number,
  ratePerKgPaise: number
): number {
  const milliBags = BigInt(quantityToMilliUnits(bags));
  const milliSize = BigInt(quantityToMilliUnits(bagSizeKg));
  const safeRate = BigInt(Math.round(ratePerKgPaise));
  return roundHalfUpBigInt(milliBags * milliSize * safeRate, BigInt(SCALE_WEIGHT));
}

/**
 * Convert percentage rate (e.g. 18 for 18%, 2.5 for 2.5%) to integer basis points (1800, 250).
 */
export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0) return 0;
  return Math.round(Number(percent.toFixed(2)) * 100);
}

/**
 * Apply basis points to integer paise with half-up rounding.
 */
export function applyBpsToPaise(amountPaise: number, bps: number): number {
  return roundHalfUpDiv(Math.round(amountPaise) * Math.round(bps), BPS_DENOMINATOR);
}

/**
 * Round integer paise to nearest whole rupee (multiple of 100 paise) and return delta.
 */
export function computeRoundOffToRupee(totalPaise: number): {
  roundOffPaise: number;
  roundedTotalPaise: number;
} {
  const safe = Math.round(totalPaise);
  const roundedTotalPaise = roundHalfUpDiv(safe, 100) * 100;
  const roundOffPaise = roundedTotalPaise - safe;
  return { roundOffPaise, roundedTotalPaise };
}
