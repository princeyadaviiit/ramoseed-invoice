import { InvoiceRecord } from '@/core/storage';
import { formatINR } from '@/core/tax';
import { formatDisplayDate, formatTimeOnly } from '@/shared/format';

export interface RenderInvoiceHtmlOptions {
  logoDataUri?: string | null;
  isDraftPreview?: boolean;
}

function escapeHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatQty(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return qty.toFixed(3).replace(/\.?0+$/, '');
}

function formatWeight(weight: number): string {
  if (Number.isInteger(weight)) return String(weight);
  return weight.toFixed(6).replace(/\.?0+$/, '');
}

interface RateSummaryRow {
  gstRate: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

function aggregateRates(invoice: InvoiceRecord): RateSummaryRow[] {
  const map = new Map<number, RateSummaryRow>();
  for (const line of invoice.lines) {
    const rate = line.gstRate;
    const row = map.get(rate) ?? {
      gstRate: rate,
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
    };
    row.taxableValuePaise += line.taxableValuePaise;
    row.cgstPaise += line.cgstPaise;
    row.sgstPaise += line.sgstPaise;
    row.igstPaise += line.igstPaise;
    row.totalTaxPaise += line.cgstPaise + line.sgstPaise + line.igstPaise;
    map.set(rate, row);
  }
  return Array.from(map.values()).sort((a, b) => a.gstRate - b.gstRate);
}

export function renderInvoiceHtml(
  invoice: InvoiceRecord,
  options: RenderInvoiceHtmlOptions = {}
): string {
  const isGst = invoice.mode === 'GST_TAX_INVOICE';
  const supplier = invoice.supplierSnapshot;
  const buyer = invoice.buyerSnapshot;
  const isIntraState =
    isGst &&
    supplier.stateCode.trim().padStart(2, '0') ===
      invoice.placeOfSupplyCode.trim().padStart(2, '0');

  const docTitle = isGst ? 'TAX INVOICE' : 'COMMERCIAL INVOICE (NON-GST)';
  const displayNumber =
    invoice.invoiceNumber ||
    (invoice.status === 'CANCELLED' && invoice.cancelledInvoiceNumber
      ? `${invoice.cancelledInvoiceNumber} (CANCELLED)`
      : options.isDraftPreview
        ? 'DRAFT (NOT ISSUED)'
        : 'DRAFT');
  const supplierName = supplier.legalName || supplier.tradeName || 'Business Name Not Set';

  const supplierAddressParts = [
    supplier.addressLine1,
    supplier.addressLine2,
    [supplier.city, supplier.district].filter(Boolean).join(', '),
    [supplier.state, supplier.pinCode].filter(Boolean).join(' - '),
  ].filter((part) => part && part.trim().length > 0);

  const shipAddress = buyer.shippingAddress?.trim() || buyer.billingAddress?.trim() || '—';
  const billAddress = buyer.billingAddress?.trim() || '—';

  const logoHtml = options.logoDataUri
    ? `<img src="${escapeHtml(options.logoDataUri)}" alt="Ramo Logo" class="logo-img" />`
    : `<div class="logo-fallback">${escapeHtml(supplier.tradeName || 'RAMO')}</div>`;

  const rateSummary = isGst ? aggregateRates(invoice) : [];
  const totalBags =
    invoice.totalBags > 0
      ? invoice.totalBags
      : invoice.lines.reduce((s, l) => s + l.quantity, 0);
  const totalWeightKg =
    invoice.totalWeightKg > 0
      ? invoice.totalWeightKg
      : invoice.lines.reduce(
          (s, l) => s + (l.totalWeightKg ?? l.quantity * (l.bagSizeKg ?? 1)),
          0
        );

  const itemRowsHtml = invoice.lines
    .map((line, index) => {
      const bagSizeKg = line.bagSizeKg ?? 1;
      if (isGst) {
        return `
          <tr>
            <td class="c-center">${index + 1}</td>
            <td class="c-desc">${escapeHtml(line.description)}</td>
            <td class="c-center">${escapeHtml(line.hsnSac || '—')}</td>
            <td class="c-right">${line.gstRate}%</td>
            <td class="c-right">${escapeHtml(formatQty(line.quantity))} Bags</td>
            <td class="c-right">${escapeHtml(formatWeight(bagSizeKg))} Kg</td>
            <td class="c-right">${formatINR(line.ratePaise, false)}</td>
            <td class="c-right bold">${formatINR(line.taxableValuePaise, false)}</td>
          </tr>
        `;
      }
      return `
        <tr>
          <td class="c-center">${index + 1}</td>
          <td class="c-desc">${escapeHtml(line.description)}</td>
          <td class="c-center">${escapeHtml(line.hsnSac || '—')}</td>
          <td class="c-right">${escapeHtml(formatQty(line.quantity))} Bags</td>
          <td class="c-right">${escapeHtml(formatWeight(bagSizeKg))} Kg</td>
          <td class="c-right">${formatINR(line.ratePaise, false)}</td>
          <td class="c-right bold">${formatINR(line.taxableValuePaise, false)}</td>
        </tr>
      `;
    })
    .join('');

  const itemsTotalRowHtml = isGst
    ? `
      <tr class="items-total-row">
        <td colspan="4" class="c-right bold">Total</td>
        <td class="c-right bold">${escapeHtml(formatQty(totalBags))} Bags</td>
        <td class="c-right bold">${escapeHtml(formatWeight(totalWeightKg))} Kg</td>
        <td class="c-center muted">—</td>
        <td class="c-right bold">${formatINR(invoice.taxableValuePaise)}</td>
      </tr>
    `
    : `
      <tr class="items-total-row">
        <td colspan="3" class="c-right bold">Total</td>
        <td class="c-right bold">${escapeHtml(formatQty(totalBags))} Bags</td>
        <td class="c-right bold">${escapeHtml(formatWeight(totalWeightKg))} Kg</td>
        <td class="c-center muted">—</td>
        <td class="c-right bold">${formatINR(invoice.taxableValuePaise)}</td>
      </tr>
    `;

  const gstSummaryRowsHtml = isGst
    ? `
      <div class="tax-summary-wrap no-break">
        <div class="section-caption">Tax Summary (Rate-wise)</div>
        <table class="summary-table">
          <thead>
            <tr>
              <th>GST Rate</th>
              <th class="c-right">Taxable Value</th>
              ${
                isIntraState
                  ? `<th class="c-right">CGST</th><th class="c-right">SGST</th>`
                  : `<th class="c-right">IGST</th>`
              }
              <th class="c-right">Total Tax</th>
            </tr>
          </thead>
          <tbody>
            ${rateSummary
              .map(
                (r) => `
              <tr>
                <td>${r.gstRate}%</td>
                <td class="c-right">${formatINR(r.taxableValuePaise)}</td>
                ${
                  isIntraState
                    ? `<td class="c-right">${formatINR(r.cgstPaise)} (${r.gstRate / 2}%)</td>
                       <td class="c-right">${formatINR(r.sgstPaise)} (${r.gstRate / 2}%)</td>`
                    : `<td class="c-right">${formatINR(r.igstPaise)} (${r.gstRate}%)</td>`
                }
                <td class="c-right bold">${formatINR(r.totalTaxPaise)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    : '';

  const totalsRowsHtml = isGst
    ? `
      <tr>
        <td class="t-label">Taxable Value</td>
        <td class="t-val">${formatINR(invoice.taxableValuePaise)}</td>
      </tr>
      ${
        isIntraState
          ? `
        <tr>
          <td class="t-label">CGST</td>
          <td class="t-val">${formatINR(invoice.cgstPaise)}</td>
        </tr>
        <tr>
          <td class="t-label">SGST</td>
          <td class="t-val">${formatINR(invoice.sgstPaise)}</td>
        </tr>`
          : `
        <tr>
          <td class="t-label">IGST</td>
          <td class="t-val">${formatINR(invoice.igstPaise)}</td>
        </tr>`
      }
      ${
        invoice.roundOffPaise !== 0
          ? `<tr><td class="t-label">Round Off</td><td class="t-val">${invoice.roundOffPaise > 0 ? '+' : ''}${formatINR(invoice.roundOffPaise)}</td></tr>`
          : ''
      }
      <tr class="grand-total-row">
        <td class="t-label">Grand Total</td>
        <td class="t-val">${formatINR(invoice.grandTotalPaise)}</td>
      </tr>
    `
    : `
      <tr>
        <td class="t-label">Subtotal</td>
        <td class="t-val">${formatINR(invoice.taxableValuePaise)}</td>
      </tr>
      ${
        invoice.roundOffPaise !== 0
          ? `<tr><td class="t-label">Round Off</td><td class="t-val">${invoice.roundOffPaise > 0 ? '+' : ''}${formatINR(invoice.roundOffPaise)}</td></tr>`
          : ''
      }
      <tr class="grand-total-row">
        <td class="t-label">Grand Total</td>
        <td class="t-val">${formatINR(invoice.grandTotalPaise)}</td>
      </tr>
    `;

  const statusBadge =
    invoice.status === 'CANCELLED'
      ? `<div class="cancelled-stamp">CANCELLED${invoice.cancellationReason ? ` — ${escapeHtml(invoice.cancellationReason)}` : ''}</div>`
      : options.isDraftPreview
        ? `<div class="draft-stamp">DRAFT PREVIEW — NOT AN ISSUED INVOICE</div>`
        : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(docTitle)} - ${escapeHtml(displayNumber)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Noto Sans Devanagari', 'Mangal', 'Kohinoor Devanagari', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.38;
      color: #1A1F1C;
      background: #FFFFFF;
    }
    .page-frame {
      border: 1.5px solid #2C332F;
      width: 100%;
      background: #FFFFFF;
    }
    .doc-title-bar {
      text-align: center;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.8px;
      padding: 7px 10px;
      border-bottom: 1.5px solid #2C332F;
      background: #F8F9F7;
    }
    .cancelled-stamp {
      text-align: center;
      padding: 5px 10px;
      background: #FEF2F2;
      color: #B42318;
      font-weight: 700;
      font-size: 11px;
      border-bottom: 1px solid #F2B8B5;
    }
    .draft-stamp {
      text-align: center;
      padding: 5px 10px;
      background: #FBF5E8;
      color: #8A5F12;
      font-weight: 700;
      font-size: 11px;
      border-bottom: 1px solid #E5C67E;
    }
    .split-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-bottom: 1px solid #68716B;
    }
    .split-col {
      display: table-cell;
      width: 50%;
      vertical-align: top;
      padding: 8px 10px;
    }
    .split-col + .split-col {
      border-left: 1px solid #68716B;
    }
    .supplier-header {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .logo-wrap {
      flex-shrink: 0;
      width: 96px;
      background: #FFFFFF;
      padding: 2px;
    }
    .logo-img {
      width: 92px;
      height: auto;
      max-height: 62px;
      object-fit: contain;
      display: block;
    }
    .logo-fallback {
      font-weight: 800;
      font-size: 18px;
      color: #D92732;
      border: 1px solid #D9DED9;
      padding: 8px 10px;
      text-align: center;
    }
    .supplier-name {
      font-size: 14px;
      font-weight: 700;
      color: #111613;
      margin-bottom: 2px;
    }
    .supplier-trade {
      font-size: 11px;
      color: #49524D;
      margin-bottom: 3px;
    }
    .muted {
      color: #4B554F;
    }
    .bold {
      font-weight: 700;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
    }
    .meta-table td {
      padding: 3px 5px;
      border: 1px solid #C6CCC7;
      font-size: 10.5px;
      vertical-align: top;
    }
    .meta-label {
      color: #555E58;
      font-size: 9.5px;
      display: block;
    }
    .meta-val {
      font-weight: 600;
      color: #1A1F1C;
    }
    .party-title {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #555E58;
      font-weight: 700;
      margin-bottom: 3px;
    }
    .party-name {
      font-size: 12.5px;
      font-weight: 700;
      margin-bottom: 2px;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    .items-table thead {
      display: table-header-group;
    }
    .items-table th {
      background: #F3F5F2;
      color: #1A1F1C;
      font-weight: 700;
      font-size: 10px;
      text-transform: uppercase;
      padding: 6px 5px;
      border-bottom: 1px solid #2C332F;
      border-right: 1px solid #C6CCC7;
      text-align: left;
    }
    .items-table th:last-child,
    .items-table td:last-child {
      border-right: none;
    }
    .items-table td {
      padding: 6px 5px;
      border-bottom: 1px solid #D9DED9;
      border-right: 1px solid #E2E6E2;
      vertical-align: top;
      font-size: 10.5px;
    }
    .items-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .items-total-row td {
      background: #F3F5F2;
      border-top: 1px solid #2C332F;
      border-bottom: none;
      padding: 6px 5px;
      font-size: 10.5px;
    }
    .c-center { text-align: center !important; }
    .c-right { text-align: right !important; font-variant-numeric: tabular-nums; }
    .c-desc { word-break: break-word; }

    .no-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .totals-band {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-top: 1px solid #2C332F;
      border-bottom: 1px solid #68716B;
    }
    .totals-left {
      display: table-cell;
      width: 55%;
      vertical-align: top;
      padding: 8px 10px;
      border-right: 1px solid #68716B;
    }
    .totals-right {
      display: table-cell;
      width: 45%;
      vertical-align: top;
      padding: 0;
    }
    .totals-table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    .totals-table td {
      padding: 5px 8px;
      border-bottom: 1px solid #D9DED9;
      font-size: 11px;
    }
    .totals-table tr:last-child td {
      border-bottom: none;
    }
    .t-label {
      color: #49524D;
    }
    .t-val {
      text-align: right;
      font-weight: 600;
    }
    .grand-total-row td {
      background: #F3F5F2;
      font-size: 12.5px;
      font-weight: 700;
      border-top: 1px solid #2C332F;
      padding: 7px 8px;
    }
    .words-bar {
      padding: 7px 10px;
      border-bottom: 1px solid #68716B;
      background: #FAFBFA;
    }
    .section-caption {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      color: #555E58;
      margin-bottom: 4px;
    }
    .tax-summary-wrap {
      margin-top: 4px;
    }
    .summary-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
      font-variant-numeric: tabular-nums;
    }
    .summary-table th, .summary-table td {
      border: 1px solid #C6CCC7;
      padding: 3px 4px;
      text-align: left;
    }
    .summary-table th {
      background: #F3F5F2;
    }
    .bottom-band {
      display: table;
      width: 100%;
      table-layout: fixed;
    }
    .bottom-left {
      display: table-cell;
      width: 55%;
      vertical-align: top;
      padding: 8px 10px;
      border-right: 1px solid #68716B;
    }
    .bottom-right {
      display: table-cell;
      width: 45%;
      vertical-align: top;
      padding: 8px 10px;
    }
    .bank-line {
      font-size: 10.5px;
      margin-bottom: 2px;
    }
    .declaration-box {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed #C6CCC7;
      font-size: 10px;
      color: #3E4742;
    }
    .sig-grid {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 118px;
    }
    .sig-box {
      border-top: 1px solid #C6CCC7;
      padding-top: 6px;
      margin-top: 26px;
      text-align: right;
      font-size: 10.5px;
    }
    .customer-sig {
      font-size: 10px;
      color: #555E58;
      margin-bottom: 18px;
    }
    .footer-note {
      text-align: center;
      font-size: 9.5px;
      color: #555E58;
      padding: 5px 10px;
      border-top: 1px solid #D9DED9;
      background: #FFFFFF;
    }
  </style>
</head>
<body>
  <div class="page-frame">
    <div class="doc-title-bar">${escapeHtml(docTitle)}</div>
    ${statusBadge}

    <div class="split-grid">
      <div class="split-col">
        <div class="supplier-header">
          <div class="logo-wrap">${logoHtml}</div>
          <div>
            <div class="supplier-name">${escapeHtml(supplierName)}</div>
            ${
              supplier.tradeName && supplier.tradeName !== supplierName
                ? `<div class="supplier-trade">${escapeHtml(supplier.tradeName)}</div>`
                : ''
            }
            ${supplierAddressParts.map((p) => `<div>${escapeHtml(p)}</div>`).join('')}
            ${
              isGst && supplier.gstin
                ? `<div style="margin-top:3px;"><span class="bold">GSTIN/UIN:</span> ${escapeHtml(supplier.gstin)}</div>`
                : ''
            }
            ${
              supplier.state
                ? `<div><span class="bold">State:</span> ${escapeHtml(supplier.state)}${supplier.stateCode ? ` (Code: ${escapeHtml(supplier.stateCode)})` : ''}</div>`
                : ''
            }
            ${supplier.phone ? `<div><span class="bold">Phone:</span> ${escapeHtml(supplier.phone)}</div>` : ''}
            ${supplier.email ? `<div><span class="bold">Email:</span> ${escapeHtml(supplier.email)}</div>` : ''}
          </div>
        </div>
      </div>

      <div class="split-col" style="padding: 6px;">
        <table class="meta-table">
          <tr>
            <td>
              <span class="meta-label">Invoice No. (FY ${escapeHtml(invoice.financialYear)})</span>
              <span class="meta-val">${escapeHtml(displayNumber)}</span>
            </td>
            <td>
              <span class="meta-label">Dated &amp; Time</span>
              <span class="meta-val">${escapeHtml(formatDisplayDate(invoice.issueDate))}${
                formatTimeOnly(invoice.issuedAt ?? invoice.createdAt)
                  ? ` · ${escapeHtml(formatTimeOnly(invoice.issuedAt ?? invoice.createdAt))}`
                  : ''
              }</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="meta-label">Delivery Note</span>
              <span class="meta-val">${escapeHtml(invoice.deliveryNote || '—')}</span>
            </td>
            <td>
              <span class="meta-label">Mode / Terms of Payment</span>
              <span class="meta-val">${escapeHtml(invoice.paymentTerms || '—')}</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="meta-label">Vehicle Number</span>
              <span class="meta-val">${escapeHtml(invoice.buyerOrderNo || '—')}</span>
            </td>
            <td>
              <span class="meta-label">Dispatch Doc No.</span>
              <span class="meta-val">${escapeHtml(invoice.dispatchDocNo || '—')}</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="meta-label">Transport Mode</span>
              <span class="meta-val">${escapeHtml(invoice.dispatchedThrough || '—')}</span>
            </td>
            <td>
              <span class="meta-label">Destination</span>
              <span class="meta-val">${escapeHtml(invoice.destination || '—')}</span>
            </td>
          </tr>
          ${
            isGst
              ? `
          <tr>
            <td>
              <span class="meta-label">Place of Supply</span>
              <span class="meta-val">${escapeHtml(invoice.placeOfSupplyState || '—')}${invoice.placeOfSupplyCode ? ` (${escapeHtml(invoice.placeOfSupplyCode)})` : ''}</span>
            </td>
            <td>
              <span class="meta-label">Reverse Charge</span>
              <span class="meta-val">${invoice.reverseCharge ? 'Yes' : 'No'}</span>
            </td>
          </tr>`
              : ''
          }
        </table>
      </div>
    </div>

    <div class="split-grid">
      <div class="split-col">
        <div class="party-title">Consignee (Ship To)</div>
        <div class="party-name">${escapeHtml(buyer.name || '—')}</div>
        <div>${escapeHtml(shipAddress)}</div>
        ${
          buyer.state
            ? `<div><span class="bold">State:</span> ${escapeHtml(buyer.state)}${buyer.stateCode ? ` (Code: ${escapeHtml(buyer.stateCode)})` : ''}</div>`
            : ''
        }
        ${buyer.phone ? `<div><span class="bold">Phone:</span> ${escapeHtml(buyer.phone)}</div>` : ''}
      </div>
      <div class="split-col">
        <div class="party-title">Buyer (Bill To)</div>
        <div class="party-name">${escapeHtml(buyer.name || '—')}</div>
        <div>${escapeHtml(billAddress)}</div>
        ${
          isGst && buyer.gstin
            ? `<div><span class="bold">GSTIN/UIN:</span> ${escapeHtml(buyer.gstin)}</div>`
            : ''
        }
        ${
          buyer.state
            ? `<div><span class="bold">State:</span> ${escapeHtml(buyer.state)}${buyer.stateCode ? ` (Code: ${escapeHtml(buyer.stateCode)})` : ''}</div>`
            : ''
        }
        ${buyer.phone ? `<div><span class="bold">Phone:</span> ${escapeHtml(buyer.phone)}</div>` : ''}
        ${buyer.email ? `<div><span class="bold">Email:</span> ${escapeHtml(buyer.email)}</div>` : ''}
      </div>
    </div>

    <table class="items-table">
      <thead>
        ${
          isGst
            ? `
          <tr>
            <th class="c-center" style="width: 30px;">Sr.</th>
            <th>Description of Goods / Services</th>
            <th class="c-center" style="width: 64px;">HSN/SAC</th>
            <th class="c-right" style="width: 44px;">GST</th>
            <th class="c-right" style="width: 78px;">Qty (Bags)</th>
            <th class="c-right" style="width: 78px;">Bag Size (Kg)</th>
            <th class="c-right" style="width: 72px;">Rate / Kg</th>
            <th class="c-right" style="width: 86px;">Amount</th>
          </tr>`
            : `
          <tr>
            <th class="c-center" style="width: 32px;">Sr.</th>
            <th>Description of Goods / Services</th>
            <th class="c-center" style="width: 68px;">HSN/SAC</th>
            <th class="c-right" style="width: 84px;">Qty (Bags)</th>
            <th class="c-right" style="width: 84px;">Bag Size (Kg)</th>
            <th class="c-right" style="width: 78px;">Rate / Kg</th>
            <th class="c-right" style="width: 92px;">Amount</th>
          </tr>`
        }
      </thead>
      <tbody>
        ${itemRowsHtml}
        ${itemsTotalRowHtml}
      </tbody>
    </table>

    <div class="totals-band no-break">
      <div class="totals-left">
        ${
          isGst
            ? gstSummaryRowsHtml
            : `<div class="section-caption">Commercial Terms</div>
               <div class="muted">${escapeHtml(supplier.nonGstFooterNote || 'GST not charged')}</div>`
        }
        ${
          invoice.notes
            ? `<div style="margin-top:8px;"><span class="section-caption">Notes:</span> <span>${escapeHtml(invoice.notes)}</span></div>`
            : ''
        }
      </div>
      <div class="totals-right">
        <table class="totals-table">
          ${totalsRowsHtml}
        </table>
      </div>
    </div>

    <div class="words-bar no-break">
      <span class="muted">Amount Chargeable (in words): </span>
      <span class="bold">INR ${escapeHtml(invoice.amountInWords)}</span>
    </div>

    <div class="bottom-band no-break">
      <div class="bottom-left">
        <div class="section-caption">Company's Bank Details</div>
        <div class="bank-line"><span class="muted">A/c Holder:</span> <span class="bold">${escapeHtml(supplier.bankAccountHolder || '—')}</span></div>
        <div class="bank-line"><span class="muted">Bank Name:</span> <span class="bold">${escapeHtml(supplier.bankName || '—')}</span></div>
        <div class="bank-line"><span class="muted">A/c No.:</span> <span class="bold">${escapeHtml(supplier.accountNumber || '—')}</span></div>
        <div class="bank-line"><span class="muted">Branch &amp; IFSC:</span> <span class="bold">${escapeHtml([supplier.branch, supplier.ifsc].filter(Boolean).join(' / ') || '—')}</span></div>
        ${
          supplier.declaration
            ? `<div class="declaration-box"><span class="bold">Declaration:</span> ${escapeHtml(supplier.declaration)}</div>`
            : ''
        }
      </div>
      <div class="bottom-right">
        <div class="sig-grid">
          <div class="customer-sig">Customer's Seal and Signature</div>
          <div class="sig-box">
            <div class="bold">for ${escapeHtml(supplierName)}</div>
            <div style="margin-top: 28px;" class="muted">${escapeHtml(supplier.signatureLabel || 'Authorised Signatory')}</div>
          </div>
        </div>
      </div>
    </div>

    <div class="footer-note">
      ${escapeHtml(supplier.invoiceFooter || 'Computer Generated Invoice')}
    </div>
  </div>
</body>
</html>`;
}
