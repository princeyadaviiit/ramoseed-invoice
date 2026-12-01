# Design System & UX — Ramo Invoice Manager

## 1. Visual direction
Professional agricultural-business utility. Restrained, print-first, clean and highly legible. No gradients, no oversized feature cards, no glassmorphism, no decorative solid-color panels.

## 2. Brand
Use the supplied Ramo logo (`assets/ramo_logo.png`) at the top of the invoice and in the app's welcome/header area. The logo uses a red Ramo wordmark, green agricultural mark/tagline and golden wheat. Preserve aspect ratio; never recolor or crop the mark. Since the PDF source has a white background, use it on white/off-white surfaces unless a transparent version is carefully produced and visually approved.

Suggested UI palette:
- Primary text: `#202522`
- Secondary text: `#68716B`
- App background: `#F7F7F4`
- Surface: `#FFFFFF`
- Divider/border: `#D9DED9`
- Brand red accent: `#D92732`
- Brand green accent: `#138B52`
- Wheat accent: `#D9A441`
- Error: `#B42318`
Use accents sparingly for actions, active states and small indicators; avoid large saturated blocks.

## 3. Typography
- UI: system sans-serif, clear hierarchy, 14–16sp body, 20–24sp screen titles.
- PDF: print-safe sans-serif; bold labels; tabular figures for amounts.
- Support Hindi tagline in logo as an image; if rendering editable Hindi text, verify font glyph coverage on Android and PDF output.

## 4. Layout and navigation
Bottom navigation: Home, Invoices, Customers, Settings. Keep Create Invoice as a prominent but restrained primary action on Home.
Home should be a compact operational dashboard:
- business identity and current financial year
- Create GST Invoice / Create Non-GST Invoice actions
- recent invoices list
- small summary figures only if useful
No decorative feature-card grid.

## 5. Screens
1. Splash / welcome: logo, app name, concise privacy statement.
2. Sign-in: Continue with Google, privacy/local-data explanation, offline policy.
3. Business setup: legal/trade name, address, state/code, GST status/GSTIN, bank details, logo preview.
4. Home: compact actions, recent invoice list, search.
5. Invoice mode: GST Tax Invoice vs Non-GST Commercial Invoice; explain difference.
6. Buyer form: Bill To and optional Ship To, saved-party lookup.
7. Items editor: add product, quantity, unit, rate, discount, HSN/SAC and GST rate (GST mode only).
8. Invoice details: number preview/issue date/payment/delivery/reference/place of supply.
9. Preview: exact PDF preview and validation warnings.
10. Success: saved PDF path/status, Share, Open PDF, Telegram delivery status/Retry.
11. Invoice history: searchable, filterable list.
12. Settings: business profile, invoice numbering, Telegram, backup/restore, privacy, sign out.

## 6. Form UX
- Use labeled fields, sensible keyboard types, inline validation and clear required/optional markers.
- Save drafts automatically locally.
- Avoid asking for static supplier/bank details every time.
- Buyer and shipping details are separate; offer “Same as Bill To”.
- Add line item flow should be fast and allow catalogue selection or one-off custom line.
- Keep totals visible in a compact sticky summary on the editor, without obscuring keyboard or controls.

## 7. PDF visual specification
- A4 portrait, white background, black/charcoal text, thin grey rules.
- Header: Ramo logo left or centered; supplier legal/trade name and contact details aligned cleanly.
- Top-right invoice title, number and date.
- Buyer/consignee panels with thin outlines and consistent padding.
- Item table with aligned columns and subtle horizontal rules. Avoid heavy filled headers.
- GST rate and tax columns only in GST mode.
- Totals aligned right, with CGST/SGST or IGST rows, then round-off and grand total.
- Amount in words beneath totals.
- Bank details and declaration near bottom; signature areas aligned and not overlapping.
- Multi-page invoices repeat table headers and show page numbers.
- Footer may say “Computer Generated Invoice”; do not imply statutory compliance beyond actual configuration.

## 8. Interaction and accessibility
- Minimum touch target 44–48dp.
- Contrast suitable for outdoor/bright use.
- Loading, empty, success, failure and offline states are explicit.
- Destructive actions require confirmation.
- Never report Telegram sent until API confirms.
- Support Android back behavior and keyboard-safe scrolling.
