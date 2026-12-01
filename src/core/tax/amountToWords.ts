const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';

  const parts: string[] = [];
  const crores = Math.floor(num / 10000000);
  const remAfterCrores = num % 10000000;

  if (crores > 0) {
    parts.push(
      `${crores >= 100 ? integerToIndianWords(crores) : twoDigitsToWords(crores)} Crore`
    );
  }

  const lakhs = Math.floor(remAfterCrores / 100000);
  const remAfterLakhs = remAfterCrores % 100000;
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
  }

  const thousands = Math.floor(remAfterLakhs / 1000);
  const remAfterThousands = remAfterLakhs % 1000;
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
  }

  if (remAfterThousands > 0) {
    parts.push(threeDigitsToWords(remAfterThousands));
  }

  return parts.join(' ').trim();
}

/**
 * Converts an amount in integer paise into Indian Rupee words.
 * Example: 125050 -> "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only"
 */
export function amountToWordsINR(amountPaise: number): string {
  if (!Number.isFinite(amountPaise)) {
    return 'Rupees Zero Only';
  }
  const safePaise = Math.round(amountPaise);
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);

  const rupees = Math.floor(absPaise / 100);
  const paise = absPaise % 100;

  const rupeeWords = integerToIndianWords(rupees);
  let result = `Rupees ${rupeeWords}`;

  if (paise > 0) {
    const paiseWords = twoDigitsToWords(paise);
    result += ` and ${paiseWords} Paise`;
  }

  result += ' Only';
  return isNegative ? `Minus ${result}` : result;
}
