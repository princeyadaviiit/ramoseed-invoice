# Product Requirements Document (PRD) — Ramo Invoice Manager

## 1. Objective
Create a polished Android invoice application for an Indian small business. It must reproduce the information hierarchy of the supplied invoice reference while using the supplied Ramo logo and a cleaner, modern print layout.

## 2. Users and primary jobs
- Business owner: configure business details once, create invoices quickly, store PDFs locally, share them and optionally forward them to Telegram.
- Staff member (future): create invoices using saved products and customers, subject to device-level access.

## 3. Scope — MVP
### Must have
- Google OAuth sign-in screen; no remote user database.
- Business profile setup with persistent supplier address, GSTIN, logo and bank details.
- Two issue modes:
  1. GST Tax Invoice — only available when the business profile is configured as GST-registered and the user confirms applicable tax settings.
  2. Non-GST Commercial Invoice — no GST columns/tax charged; show a clear non-GST document title and avoid representing it as a GST tax invoice.
- Buyer and consignee/ship-to details, with bill-to and ship-to independently editable.
- Product catalogue with description, HSN/SAC, unit, rate and default tax rate.
- Multiple invoice line items, quantity, rate, discount, tax rate, automatic line totals and invoice totals.
- Intra-state CGST + SGST and inter-state IGST handling based on place of supply and applicable GST rules.
- Invoice numbering unique and sequential within each financial year; separate series for GST and non-GST.
- PDF preview, local save, history, search, share and resend.
- Amount in words in Indian numbering style (Rupees / Paise).
- Bank details, declaration and authorised-signature area in PDF.
- Telegram Bot API document forwarding after PDF persistence, with explicit opt-in and delivery status.
- Manual backup/export and restore.
- Offline invoice creation and PDF generation after first setup (Telegram and Google login naturally need network).

### Should have
- Saved customer/product autocomplete.
- Duplicate invoice as a new draft with a new number only when issued.
- Discount as percentage or fixed amount.
- Round-off configurable and visible.
- Invoice status filters and date range.
- PDF file name and invoice preview before issue.
- Hindi/English business tagline/logo supported without clipping.

### Out of scope for MVP
- GST return filing, e-invoice IRN generation, e-way bill generation, accounting ledger, inventory, payment gateway, cloud sync, multi-device sync, staff roles, automatic GST rate lookup.
- The app must not claim that a generated PDF is an IRN/e-invoice or e-way bill.

## 4. Core user stories
- As owner, I can enter supplier details once and reuse them in every PDF.
- As owner, I can choose GST or Non-GST before entering items.
- As user, I can enter buyer and delivery details separately.
- As user, I can add/remove/reorder items and see totals update immediately.
- As user, I can preview the exact PDF before issuing.
- As user, I can find an old invoice and share its existing PDF without regenerating it.
- As owner, I can see whether Telegram forwarding succeeded and retry failures.
- As owner, I can export all records and PDFs before changing or replacing my phone.

## 5. Invoice template requirements
Use the supplied photograph as a content/layout reference:
- Centered title: TAX INVOICE for GST mode; COMMERCIAL INVOICE (NON-GST) for non-GST mode.
- Supplier block with logo, legal/trade name, address, GSTIN (GST mode only), state and state code.
- Invoice number/date, delivery note, payment terms, references, buyer order, dispatch and destination fields.
- Consignee (Ship to) and Buyer (Bill to) blocks.
- Item table: Sr. No., description, HSN/SAC, GST rate (GST mode only), quantity/unit, rate, per, amount.
- Taxable subtotal, CGST/SGST or IGST, discount, round-off and grand total.
- Amount chargeable in words.
- Bank account holder, bank name, account number, branch and IFSC.
- Declaration, customer signature and authorised signature.
- Footer: computer-generated document notice (optional).

Use page-aware tables, repeat table headers across pages, prevent clipped rows, and show totals only after the final item page. Do not shrink text excessively to force a one-page invoice.

## 6. Non-functional requirements
- Professional, fast, accessible UI; no gradients, no oversized feature cards, no decorative dashboard clutter.
- Offline-first; no analytics/advertising SDKs by default.
- No secrets committed to source control.
- Data validation and deterministic financial calculations.
- Handle large invoices, long descriptions, Hindi text and multi-page PDFs.
- App lock/biometric protection can be considered later; Google OAuth alone is not device encryption.
- Provide clear error messages and no false success states.
- Support Android first; iOS is not an MVP requirement.

## 7. Acceptance criteria
- A complete GST invoice and a Non-GST commercial invoice can each be created and saved as valid PDFs.
- GST invoice calculates correct intra/inter-state taxes and does not add both IGST and CGST/SGST to the same taxable line.
- Non-GST invoice never displays GST tax amounts or claims input tax credit.
- Invoice numbers cannot duplicate, including after app restart or restore.
- Issued invoice snapshots remain unchanged if business profile or catalogue data changes.
- PDFs reopen after app restart and can be shared through Android share sheet.
- Telegram success is shown only after API success; failed uploads remain retryable.
- All core invoice features work with airplane mode enabled after initial setup, except network integrations.
- Backup can be exported and restored on a test device.
- UI and PDF are tested on small and large Android screens.

## 8. Open configuration items
The sample invoice image appears to show New Yadav Beej Bhandar, Rewari Road, Ateli Mandi, District Mahendragarh, Haryana, a GSTIN and Canara Bank details. The separate supplied logo reads Ramo and includes a Hindi agriculture tagline. Treat all business/bank/GSTIN strings as unverified draft values: make them editable in onboarding and require owner confirmation before production use. The logo/business-name relationship must be confirmed.
