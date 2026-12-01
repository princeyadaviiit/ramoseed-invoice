# Architecture — Ramo Invoice Manager

## 1. Product direction
An Android-first, offline-first invoice generator for the business represented by the supplied references. Build with React Native + Expo + TypeScript. The supplied invoice photo is a visual/layout reference; the separate `Logo Ramanand.pdf` supplied the Ramo logo exported to `assets/ramo_logo.png`.

## 2. Architectural principles
- Local-first: invoices, parties, items, settings, numbering counters and PDF files stay on the device.
- No application backend and no cloud database.
- Network access is limited to Google OAuth and the Telegram Bot API when the user enables those features.
- Financial calculations are pure TypeScript functions, independent of UI.
- PDFs are immutable snapshots of the data at the time of issue. Editing a saved draft must not silently mutate an issued invoice.
- Keep a backup/export path because uninstalling the app or losing the device can otherwise lose all local data.

## 3. Suggested stack
- Expo SDK (use the currently supported stable SDK at implementation time), React Native, TypeScript.
- Expo Router for navigation.
- `expo-sqlite` for local structured data; SQLite database in app sandbox.
- `expo-file-system` for PDF and backup file storage.
- `expo-print` to render HTML to PDF.
- `expo-sharing` for Android share sheet.
- `expo-secure-store` for OAuth tokens and Telegram settings where supported; do not store secrets in source code.
- `expo-auth-session` + `expo-web-browser` for Google OAuth.
- `expo-document-picker` for importing a logo/backup if later required.
- `expo-image` or React Native Image for logo rendering.
- `zod` for form validation; `date-fns` for dates; `Intl.NumberFormat('en-IN')` for currency display.
- `expo-application` / `expo-device` only if needed for diagnostics.

Pin package versions compatible with the selected Expo SDK; install using `npx expo install` for Expo modules.

## 4. High-level modules
1. `app/` — Expo Router screens and route layouts.
2. `src/features/auth/` — Google OAuth sign-in, session state, sign-out.
3. `src/features/business/` — supplier profile, logo, bank details, invoice preferences.
4. `src/features/parties/` — customer/consignee CRUD and saved addresses.
5. `src/features/catalog/` — products, HSN/SAC, unit, default GST rate, prices.
6. `src/features/invoices/` — draft editor, line items, invoice numbering, issue/void workflow.
7. `src/features/pdf/` — HTML template, print-to-PDF, file naming, persistence, sharing.
8. `src/features/telegram/` — bot configuration, sendDocument, retry queue and delivery status.
9. `src/features/settings/` — tax mode defaults, financial year, backup/restore, privacy.
10. `src/core/tax/` — GST place-of-supply and CGST/SGST/IGST calculations.
11. `src/core/storage/` — SQLite schema, repositories, migrations, file paths.
12. `src/core/security/` — secret storage, redaction, export encryption decision.
13. `src/shared/` — reusable UI, typography, formatting, validation.

## 5. Local data model
- `BusinessProfile`: legalName, tradeName, addressLines, city, district, state, stateCode, pinCode, phone, email, gstin, logoUri, bankName, accountHolder, accountNumber, ifsc, branch, declaration, signatureUri, invoiceFooter.
- `Party`: id, name, billingAddress, shippingAddress, state, stateCode, gstin (optional), phone, email.
- `Product`: id, name, description, hsnSac, unit, defaultRate, defaultGstRate, isActive.
- `Invoice`: id, invoiceNumber, financialYear, issueDate, dueDate, mode (`GST_TAX_INVOICE` | `NON_GST_COMMERCIAL` | optional future `BILL_OF_SUPPLY`), supplierSnapshot, buyerSnapshot, placeOfSupply, reverseCharge, subtotal, discount, taxableValue, cgst, sgst, igst, cess, roundOff, grandTotal, amountInWords, notes, status (`DRAFT` | `ISSUED` | `CANCELLED`), pdfUri, createdAt.
- `InvoiceLine`: id, invoiceId, description, hsnSac, quantity, unit, rate, discount, taxableValue, gstRate, cgst, sgst, igst, lineTotal.
- `TelegramDelivery`: id, invoiceId, state, attemptCount, lastAttemptAt, responseSummary.
- `AppSettings`: financialYearStartMonth, invoicePrefix, nextSequence, defaultTaxMode, telegramEnabled, telegramChatId, etc.

Persist supplier and buyer snapshots inside issued invoices so later profile edits do not change historical documents.

## 6. PDF storage
Use an app-private directory such as `documentDirectory/invoices/<financial-year>/`. Use stable filenames, e.g. `Ramo-GST-INV-2026-27-0001.pdf`. Save a copy in a user-visible Downloads/Documents location only through Android-supported APIs and with clear permission handling. Provide share/export from the saved URI. Keep the SQLite URI and file lifecycle consistent.

## 7. Telegram flow
1. User configures bot token and destination chat ID in Settings and explicitly tests the connection.
2. Generate and persist the PDF first.
3. Enqueue a local delivery record.
4. Upload with Telegram Bot API `sendDocument` multipart/form-data.
5. Mark success only after Telegram returns `ok: true`; otherwise show pending/failed and allow retry.
6. Never delete the local PDF after sending.
7. Do not log the bot token or full API URL (the token is embedded in that URL).
8. Warn that a client-only app cannot keep a bot token truly secret. SecureStore raises the bar but does not prevent extraction from a rooted/compromised device or runtime instrumentation. For stronger security a small proxy/backend would be needed, which conflicts with the no-backend requirement.

## 8. Authentication boundary
Google OAuth is optional identity/access gating only. There is no user database and no server-side account record. The app can remember a local signed-in state, but a local-only app cannot securely enforce account ownership against a device owner. Do not claim server-verified authorization unless an ID token is actually verified against Google's documented mechanism. Configure Android package name, OAuth client IDs and redirect URI for the chosen Expo workflow.

## 9. Navigation
- First launch → Welcome / Google sign-in → Business setup wizard → Home.
- Home → Create Invoice / Invoice History / Customers / Products / Settings.
- Create Invoice → choose GST or Non-GST → buyer → items → totals → preview → Save & Issue.
- Issue result → PDF preview / Share / Telegram status.
- Invoice History → search, filter, open, share, resend, export.

## 10. Backups and resilience
Provide manual full backup export (database + PDFs + logo/settings) as a ZIP, and restore with confirmation. Prefer encrypted backup with a user-chosen passphrase if feasible. Clearly state that local-only means no automatic recovery if phone storage is lost. Use SQLite migrations and test backup/restore.

## 11. Expo Go constraints
Keep the first prototype inside Expo Go-compatible APIs. Test actual support against the chosen Expo SDK. If a required library needs custom native code, do not pretend Expo Go supports it: document the limitation and switch to an Expo development build for that feature. APK/AAB production builds require EAS Build or an equivalent Android build pipeline; Expo Go itself is a development client, not the distributable APK.
