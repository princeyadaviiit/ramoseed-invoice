export interface IndiaState {
  code: string;
  name: string;
  isUnionTerritory?: boolean;
}

/**
 * Official Indian GST State & Union Territory codes.
 */
export const INDIA_STATES: readonly IndiaState[] = [
  { code: '01', name: 'Jammu and Kashmir', isUnionTerritory: true },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh', isUnionTerritory: true },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi', isUnionTerritory: true },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', isUnionTerritory: true },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep', isUnionTerritory: true },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry', isUnionTerritory: true },
  { code: '35', name: 'Andaman and Nicobar Islands', isUnionTerritory: true },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh', isUnionTerritory: true },
  { code: '97', name: 'Other Territory' },
] as const;

export function getStateByCode(code: string | undefined | null): IndiaState | undefined {
  if (!code) return undefined;
  const normalized = code.trim().padStart(2, '0');
  return INDIA_STATES.find((s) => s.code === normalized);
}

export function findStateByName(name: string | undefined | null): IndiaState | undefined {
  if (!name) return undefined;
  const q = name.trim().toLowerCase();
  return INDIA_STATES.find((s) => s.name.toLowerCase() === q);
}

const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface GstinCheckResult {
  valid: boolean;
  normalized: string;
  stateCode?: string;
  error?: string;
}

/**
 * Validates format and Mod-36 check digit of a 15-character Indian GSTIN locally.
 * Does not claim live GST portal verification.
 */
export function validateGSTIN(gstin: string): GstinCheckResult {
  const normalized = gstin.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'GSTIN is empty' };
  }
  if (normalized.length !== 15) {
    return { valid: false, normalized, error: 'GSTIN must be 15 characters' };
  }
  if (!GSTIN_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'GSTIN format is invalid' };
  }

  const stateCode = normalized.slice(0, 2);
  if (!getStateByCode(stateCode)) {
    return {
      valid: false,
      normalized,
      stateCode,
      error: `Unknown GST state code: ${stateCode}`,
    };
  }

  // Mod-36 checksum calculation for the first 14 characters
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_ALPHABET.indexOf(normalized[i]);
    if (codePoint === -1) {
      return { valid: false, normalized, stateCode, error: 'Invalid character in GSTIN' };
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedCheckChar = GSTIN_ALPHABET[checkCodePoint];
  if (normalized[14] !== expectedCheckChar) {
    return {
      valid: false,
      normalized,
      stateCode,
      error: `GSTIN checksum mismatch (expected ${expectedCheckChar})`,
    };
  }

  return { valid: true, normalized, stateCode };
}
