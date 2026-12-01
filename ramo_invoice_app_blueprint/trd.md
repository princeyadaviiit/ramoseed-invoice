# Technical Requirements Document (TRD) — Ramo Invoice Manager

## 1. Runtime and project setup
- Expo managed workflow, React Native, TypeScript, Expo Router.
- Use `npx create-expo-app` with a supported Expo Router template.
- Keep dependencies compatible with the selected Expo SDK; install Expo modules via `npx expo install`.
- Strict TypeScript, ESLint, Prettier, Jest or Vitest-compatible unit tests, React Native Testing Library.
- No custom native module in the Expo Go MVP.

## 2. Recommended dependencies
- `expo-sqlite`: local relational persistence.
- `expo-file-system`: local file operations.
- `expo-print`: HTML-to-PDF.
- `expo-sharing`: share PDFs.
- `expo-auth-session`, `expo-web-browser`: OAuth flow.
- `expo-secure-store`: locally store tokens/secrets where supported.
- `expo-image-picker` only if user may replace logo with an image.
- `zod`: validation.
- `date-fns`: date and financial-year handling.
- `@react-native-async-storage/async-storage`: only for small non-sensitive UI preferences if SQLite is unnecessary; do not duplicate core records.
- `expo-local-authentication` only if supported in Expo Go for the selected SDK; otherwise defer to development build.

## 3. Tax and calculation engine
Implement pure functions:
- `getFinancialYear(date, startMonth=4)` → `YYYY-YY`.
- `nextInvoiceNumber(series, financialYear, currentCounter)`.
- `calculateLine({quantity, rate, discount, gstRate, mode})`.
- `calculateInvoice(lines, discount, supplyState, supplierState, reverseCharge)` returning taxable subtotal, CGST, SGST, IGST, cess, roundOff, grandTotal.
- `amountToWordsINR(amount)`.
- `validateGSTInvoice(invoice, profile)`.
- `validateNonGSTInvoice(invoice, profile)`.

Rules:
- Use decimal-safe arithmetic (integer paise or a decimal library); never rely on binary floating-point rounding for money.
- For ordinary intra-state taxable supplies, split applicable GST into CGST and SGST at the applicable rates; for inter-state supplies, use IGST. Determine place of supply correctly; do not infer it only from buyer's billing state in complex cases.
- Tax is calculated on taxable value after eligible discounts according to applicable law.
- Tax rate is selected/confirmed by the user from their configured catalogue; do not hardcode rates for all goods.
- For mixed rates, calculate tax per line/rate and aggregate by tax rate.
- Round at the documented level and show any invoice-level round-off separately.
- Never add GST to a non-GST commercial invoice.

## 4. Database schema and migrations
Create SQLite tables with foreign keys and indexes:
- `business_profile` (single active profile initially).
- `parties`.
- `products`.
- `invoices`.
- `invoice_lines`.
- `invoice_sequences` (unique on financial_year + series).
- `telegram_deliveries`.
- `app_settings`.
Use transactions when issuing an invoice: reserve number, write invoice and line snapshots, commit. Roll back on failure. Add migrations with monotonically increasing versions. Store monetary amounts as integer paise where practical.

## 5. Invoice lifecycle
- Draft: editable; no permanent invoice number required unless business explicitly prefers draft numbers.
- Issue: validate → allocate number in SQLite transaction → freeze supplier/buyer/item/tax snapshots → generate PDF → persist PDF URI → mark issued.
- If PDF generation fails after number allocation, preserve a recoverable issued record and offer regenerate; never reuse the issued number.
- Cancellation: preserve original record and PDF; create a cancellation status/audit entry. Do not silently delete issued invoices.
- Regeneration: same invoice data and same invoice number; record PDF regeneration timestamp.

## 6. PDF rendering
- Create semantic HTML template with print CSS for A4 portrait.
- Embed logo using a local base64/data URI or a supported local asset resolution path; verify on Android.
- Use `expo-print` to generate PDF, then move/copy to the app invoice directory using the selected SDK's documented FileSystem API.
- Use Indian locale formatting, rupee symbol and proper Hindi font fallback where supported.
- Table header repeats on subsequent pages; use `break-inside: avoid` for item rows and signature/totals blocks.
- Test 1, 10, 30 and 100 line items; long buyer address; missing optional fields; Hindi tagline; GST and non-GST modes.
- Never put sensitive values into analytics or crash logs.

## 7. Google OAuth
- Use Google OAuth with the correct OAuth client configuration for Android and Expo redirect workflow.
- Configure consent screen, package name, SHA fingerprints where required, client IDs and allowed redirect URIs.
- Do not put a Google client secret in the mobile app.
- Request only minimal scopes (openid, email, profile).
- No Google Drive or cloud backup scope.
- Explain that Google login is an identity convenience, not secure server-side authorization in a backend-free app.
- Provide a clear offline/local access policy after successful first login; decide whether app can be opened without network after initial authentication.

## 8. Telegram integration
- Use Telegram Bot API `sendDocument` with multipart/form-data, `chat_id` and PDF file.
- Bot must be added to the destination chat/group and have permission to send documents; group IDs can be negative.
- Configure bot token and chat ID through Settings, never source code or `.env` bundled into APK.
- Store token in SecureStore, redact it from logs, add test-send button and delivery queue.
- Upload only after PDF is saved locally. Include invoice number in caption, not unnecessary buyer personal data.
- Explain to owner that app-only bot credentials are recoverable by a determined attacker. Safer alternative is a tiny serverless relay, but that introduces an external service/backend and is outside strict MVP constraints.
- Telegram bot API upload limits and API behavior can change; verify current Telegram documentation during implementation.

## 9. Security and privacy
- No third-party analytics by default.
- App permissions: request only what is needed; use Android share sheet/document APIs rather than broad storage access.
- Use Android app sandbox and encrypted secure storage for secrets. Consider SQLCipher only if a compatible Expo/native build is later accepted.
- Provide export and delete-data controls.
- Warn that local storage is not a backup; phone loss/factory reset can destroy data.
- Do not describe Google OAuth as protecting locally stored invoices from the device owner.

## 10. Testing
Unit: GST arithmetic, intra/inter-state split, discounts, round-off, number sequence, FY boundary, INR words, validation.
Integration: SQLite transactions, migration, PDF persistence, restore, Telegram success/failure/retry.
E2E/manual: onboarding, create GST invoice, create non-GST invoice, restart app, share PDF, airplane mode, rotate/small-screen layout, long invoice.
Golden-file/manual visual review of generated PDFs against the supplied reference.

## 11. Build and release
- Expo Go for rapid UI and compatible API development.
- EAS development build if any native dependency or auth flow cannot run in Expo Go.
- EAS production APK for direct installation/testing; AAB for Play Store.
- Never label Expo Go as the final APK.
- Add release checklist: app icon, package ID, version, privacy disclosure, permissions, OAuth config, backup test, PDF print test, Telegram test.
