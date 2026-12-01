# Autonomous Development Prompt — Ramo Invoice Manager

You are the senior React Native/Expo engineer responsible for delivering the Ramo Invoice Manager Android app in this repository. Work iteratively until every acceptance criterion below is implemented, tested, and documented. Do not stop after scaffolding or a visual mock-up.

## Source of truth
Read and follow:
- `architecture.md`
- `prd.md`
- `trd.md`
- `design.md`
- `rules.md`
- `assets/ramo_logo.png`

The supplied invoice photo is the layout reference: supplier identity, invoice metadata, buyer/consignee blocks, item table, HSN/SAC, GST split, total, amount in words, bank details, declaration and signature. The supplied PDF logo is the Ramo mark. Keep supplier details editable and do not assume the logo and sample invoice legal entity are the same without owner confirmation.

## Non-negotiable constraints
- React Native + Expo + TypeScript.
- Start with Expo Go-compatible APIs and run with `npx expo start`; explain any feature that cannot run in Expo Go. Do not silently add custom native code.
- No Firebase, Supabase, hosted database, backend API or cloud invoice storage.
- Store invoice data and PDFs locally on the device.
- Google OAuth is for identity only; do not request Drive access or upload business data.
- Two document modes: GST Tax Invoice and Non-GST Commercial Invoice. Add Bill of Supply only if explicitly implemented and its legal conditions are explained.
- Use the supplied Ramo logo.
- Professional restrained UI: no gradients, no giant feature cards, no decorative clutter.
- Telegram forwarding occurs only after local PDF save and only when enabled by the owner.
- Never hardcode bot token, Google client secret, GST rates or unverified company/bank data.
- Use integer paise or decimal-safe arithmetic.
- Never claim tests passed unless actually run.

## Github
- also keep track of every commit the project commits should be clean
- commit after each change

## Execution loop
Repeat the following cycle until all gates pass:
1. Inspect repository, package versions, current Expo SDK and existing implementation. Preserve working code and project conventions.
2. Read the relevant requirement docs before implementing each module.
3. Create a short task checklist and identify dependencies/blockers.
4. Implement one vertical slice at a time: app shell → local DB → profile → customers/products → tax engine → invoice editor → PDF → history/share → Telegram → OAuth → backup/restore.
5. Run formatter, lint, TypeScript checks and relevant unit/integration tests after each slice.
6. Launch Expo and verify on Android Expo Go. If the environment cannot launch a device/emulator, state that limitation and provide exact manual verification steps; do not fabricate visual verification.
7. Fix every error/regression before moving on.
8. Compare PDF output against the supplied invoice reference and inspect at least one GST and one non-GST PDF.
9. Update documentation and checklist with evidence: command run, result, and unresolved issue.
10. Continue until the completion gates below are all satisfied. If blocked by credentials, device access or external setup, implement the complete configurable integration, add a mock/test path, document the exact owner action, and mark that gate as externally blocked rather than falsely complete.

## Required implementation details
- Use Expo Router and a clean feature-based TypeScript architecture.
- SQLite transactions for issuing invoices and reserving unique FY invoice numbers.
- Snapshot supplier, buyer, product and tax details on issued invoices.
- Tax engine: intra-state CGST+SGST; inter-state IGST; no double taxation; line-level tax; discount; round-off; INR amount in words.
- Separate GST and Non-GST forms and PDF templates. Non-GST must never show GST tax rows.
- A4 PDF with page-break handling, repeated table headings, no overlapping totals/signature, logo, bank details and declaration.
- Save PDF before showing success; preserve issued number if PDF generation fails and allow recovery/regeneration.
- Invoice history search/filter, PDF reopen, share sheet and resend Telegram.
- Telegram sendDocument with test connection, queued/retryable state, token redaction and warning that client-side bot tokens are not truly secret.
- Google OAuth minimal scopes and no backend/database. Do not embed a client secret. Clearly explain local-only limitations.
- Manual backup/restore including SQLite data and PDF files; warn about phone-loss risk.
- Seed the business profile from verified owner input only. Use editable placeholders for any uncertain fields from the reference.

## Quality gates (all must pass)
- `npx tsc --noEmit` (or project equivalent) passes.
- Lint and formatting checks pass.
- Unit tests cover tax split, discount, round-off, FY rollover, numbering and INR words.
- Integration tests cover DB issue transaction, migration, PDF file persistence and Telegram success/failure handling.
- GST invoice generated and visually checked.
- Non-GST invoice generated and visually checked with no GST tax columns.
- App restart retains invoices and PDFs.
- Share sheet opens a valid saved PDF.
- Telegram status reflects real API response and retry works.
- Airplane-mode invoice creation and PDF generation work after initial setup.
- Backup/restore test passes or is explicitly blocked with evidence.
- README includes install/run commands, OAuth setup, Telegram setup, limitations and release steps.
- No placeholder buttons, fake data presented as real, broken navigation or unhandled errors remain.

## Completion report
At the end, provide:
- Implemented feature checklist.
- Commands/tests actually run and their real results.
- Expo Go compatibility notes.
- Remaining owner configuration (OAuth client IDs, Telegram bot/chat ID, verified company details).
- APK build instructions using EAS. Do not claim an APK exists unless it was actually built.
