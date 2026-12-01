# India Invoice & GST Rules — Implementation Reference

> This is an implementation checklist, not legal or tax advice. GST applicability, classification, rates, registration status, place of supply, e-invoicing and e-way bill obligations depend on the actual business and transaction. Have a practising CA/GST professional verify the business configuration before issuing live invoices. Rules and notifications can change; re-check official CBIC/GST sources at release.

## 1. Choose the correct document type
### A. GST Tax Invoice
Use only where the supplier is registered under GST and the supply is taxable in a way that requires a tax invoice under the CGST/SGST/IGST law. A GST-registered person should not use a generic “Non-GST” invoice to avoid charging tax on a taxable supply.

### B. Bill of Supply
Under CGST Act section 31(3)(c), a registered person supplying exempt goods/services or a person paying tax under the composition scheme generally issues a Bill of Supply instead of a tax invoice. This is distinct from a normal unregistered seller's commercial invoice.

### C. Non-GST Commercial Invoice / Cash Memo
For an unregistered person, create a normal commercial invoice/cash memo with no GST charged and no GST tax breakup. Do not call it a GST Tax Invoice or Bill of Supply unless the statutory conditions apply. Do not collect GST from customers if not legally entitled to do so. Do not show GST rates or GST amounts as tax charged. The app should label this mode “Commercial Invoice (Non-GST)” and include a configurable neutral note such as “GST not charged” only where accurate.

The sample reference says “Invoice-cum-Bill of Supply” and contains some 18% GST lines plus 0% seed lines. That exact combined title should not be copied blindly: CGST Rule 46A permits an invoice-cum-bill of supply in specified circumstances where a registered person makes taxable and exempt supplies to an unregistered person in one transaction. The app's normal two-mode choice should remain separate unless the owner/CA confirms Rule 46A applicability and a dedicated mode is implemented.

## 2. GST Tax Invoice — Rule 46 checklist
The official CGST Rules Rule 46 requires prescribed particulars, including:
- Supplier name, address and GSTIN.
- Consecutive serial number, no more than 16 characters, in one or more series; unique for each financial year; permitted characters include letters, numerals, hyphen and slash.
- Date of issue.
- Recipient name, address and GSTIN/UIN if registered.
- For an unregistered recipient, name/address and delivery address with State and State code where taxable supply value is ₹50,000 or more; below that, where recipient requests those details. Specific notified/e-commerce cases may have additional address requirements.
- HSN code for goods / Accounting Code for services as applicable.
- Description of goods/services.
- Quantity and unit/Unique Quantity Code for goods.
- Total value and taxable value after eligible discount/abatement.
- Applicable tax rate and amount for CGST, SGST/UTGST, IGST and cess, as applicable.
- Place of supply with State name in inter-State cases.
- Delivery address if different from place of supply.
- Whether tax is payable on reverse charge basis.
- Supplier/authorised representative signature or digital signature, subject to applicable electronic-invoice exceptions.

Rule 46 and notifications determine the HSN digit requirements and exceptions for classes of taxpayers/supplies. Do not hardcode a universal HSN digit count. Make HSN/SAC configurable and warn if missing where required.

## 3. Bill of Supply — Rule 49 checklist
A Bill of Supply should contain:
- Supplier name, address and GSTIN.
- Consecutive serial number unique for the financial year.
- Issue date.
- Recipient name, address and GSTIN/UIN if registered.
- HSN code / Accounting Code as applicable.
- Description of goods/services.
- Value of supply after discount/abatement.
- Supplier/authorised representative signature, subject to applicable electronic-document rules.
Do not charge GST as a tax line on a Bill of Supply. Clearly label the document “BILL OF SUPPLY”.

## 4. Tax calculation behavior
- Determine whether supply is intra-State or inter-State using legally relevant place-of-supply rules, not merely a simplistic state comparison in every case.
- In ordinary intra-State supplies, apply CGST and SGST/UTGST components as applicable.
- In ordinary inter-State supplies, apply IGST.
- Do not apply IGST and CGST+SGST simultaneously to the same taxable value.
- Apply the rate applicable to the specific goods/services and date of supply. Rates are not universal; maintain an editable catalogue and require confirmation.
- Discounts, abatements, cess, exemptions and mixed supplies need appropriate tax treatment.
- Keep tax calculations auditable by line item and rate.
- Use decimal-safe arithmetic (paise integer or decimal library) and document rounding policy.
- Display taxable value, each tax component, total tax, round-off and invoice total separately.

## 5. Invoice dates, numbering and records
- Use a consecutive, unique series for each financial year; support more than one series if business policy requires it.
- Do not reuse an issued number after cancellation or PDF failure.
- Financial year in India ordinarily runs 1 April to 31 March; verify dates around 31 March/1 April.
- Preserve issued invoices and corrections/audit history. Do not silently edit/delete issued documents.
- The statutory time for issuing invoices differs by supply type and applicable provisions. For goods, section 31 generally requires invoice before or at removal/delivery as applicable; for services, within prescribed period (commonly 30 days, with specified exceptions). The app should not attempt to decide all special cases automatically.

## 6. Place of supply and customer fields
- Capture supplier State, recipient State, ship-to State, place of supply and delivery address separately.
- For registered buyers, capture GSTIN and validate its format/check digit locally where feasible; do not claim live GST portal verification unless implemented.
- State code in GSTIN should be consistent with registration details, but allow special cases and require review.
- For unregistered buyers, capture required name/address/state/delivery information when applicable.
- Keep Bill To and Ship To distinct.

## 7. E-invoice, IRN and e-way bill
- A PDF generated by this app is not automatically an e-invoice with IRN/QR code.
- E-invoicing applicability depends on notified turnover thresholds, exclusions and current notifications. If applicable, the prescribed IRP process and IRN/QR code must be completed; a locally generated PDF alone is insufficient.
- E-way bill requirements depend on movement, consignment value, exemptions and current rules/notifications. This MVP does not generate e-way bills.
- Show a warning in settings that the app does not generate IRN or e-way bills.

## 8. Invoice-cum-Bill of Supply
CGST Rule 46A allows a registered person making taxable as well as exempt supplies to an unregistered person in one transaction to issue an invoice-cum-bill of supply. Treat it as an optional future mode, only after professional confirmation. Do not use this combined heading for all mixed-rate invoices by default.

## 9. Non-GST mode safeguards
- No GSTIN field displayed as a tax-invoice claim unless owner chooses to show business registration information for another lawful purpose.
- No GST rate, CGST, SGST, IGST, cess or GST amount columns.
- Do not state “GST included” or “GST charged”.
- Do not imply input tax credit eligibility.
- Add a configurable footer note only after the owner confirms its wording.
- If the business profile says GST registered, show a confirmation warning before using Non-GST mode and explain that document type depends on supply and registration status.

## 10. Source links (official / primary)
- CBIC GST Invoice Rules (Rule 46, Rule 49, Rule 46A and related rules): https://cbic-gst.gov.in/gst-invoice-rules.html
- CBIC CGST Rules PDF: https://cbic-gst.gov.in/pdf/cgst-rules-18042018.pdf
- CBIC / Government of India, CGST Act Section 31: https://taxinformation.cbic.gov.in/content-page/explore-act/1000300/1000001/invoice/ACTS
- GST portal: https://www.gst.gov.in/

Always verify latest amendments, notifications and applicable State GST provisions before production release.
