# Ramo Invoice Manager

Android-first, offline-first invoice and PDF generator built with **React Native + Expo SDK 58 + Expo Router + TypeScript**.

All invoices, customer records, product catalogue items, financial-year sequence counters, and generated A4 PDFs stay **locally on the device** (`expo-sqlite` + `expo-file-system`). There is **no backend server, no Firebase/Supabase, and no cloud invoice database**.

---

## 1. Install & Run (Expo Go)

```bash
npm install
npx expo start
```

1. Install **Expo Go** on your Android phone (or an Android emulator).
2. Scan the QR code shown by `npx expo start`.
3. Note: Expo Go is for development and testing. Distributable Android APKs/AABs must be built separately with EAS Build (see Section 7).

---

## 2. Verification Commands

```bash
npm run typecheck     # tsc --noEmit
npm run lint          # eslint src
npm run format:check  # prettier --check
npm test              # Jest unit & SQLite integration suites
```

---

## 3. Initial Business & GST Setup

Before issuing real invoices:

1. Open **Settings → Business Profile** (or the banner on **Home**).
2. Enter and verify your legal/registered business name, trade name, address, state & 2-digit GST state code, phone, email, and bank details.
3. The supplied Ramo logo (`assets/images/ramo_logo.png`) is bundled by default; you may also pick a custom logo image.
4. **GST vs Non-GST**:
   - **GST Tax Invoice (`TAX INVOICE`)**: Available only when **Business is GST Registered**, a valid 15-character **GSTIN** is entered, and **Owner GST Confirmation** is checked. Applies intra-state `CGST + SGST` or inter-state `IGST` based on supplier state vs Place of Supply.
   - **Non-GST Commercial Invoice (`COMMERCIAL INVOICE (NON-GST)`)**: Never displays GST columns, GSTIN tax-invoice claims, CGST/SGST/IGST rows, or input tax credit statements.
5. **Important Statutory Limitations**:
   - Verify all business details, HSN/SAC codes, and tax rates with a practising CA/GST professional before live use.
   - This app generates local PDFs only. It does **not** generate GST e-invoice IRN/QR codes or e-way bills, and does **not** verify GSTINs online against the GST portal.

---

## 4. Local-Only Access (No Sign-In Required)

The app runs completely locally and offline with no sign-in wall or remote user database. Invoices and PDFs remain in the device's app storage (`expo-sqlite` + `expo-file-system`).

---

## 5. Telegram Auto-Forwarding (Invoices & Backup ZIP)

Once a Bot Token and Chat ID are saved in **Settings → Telegram Auto-Forwarding**:

- **Invoices**: After an invoice is issued and its PDF is saved locally, the app automatically forwards the PDF via Telegram `sendDocument` without prompting.
- **Backups**: When exporting a backup ZIP in **Settings → Local Backup & Restore → Export Backup ZIP**, the app automatically uploads the `.zip` archive to Telegram along with the backup date/time, business location, and device file path (and opens the system Share sheet).

1. Message `@BotFather` on Telegram and create a bot (`/newbot`) to receive a Bot Token.
2. Add the bot to your target Telegram chat or group and ensure it has permission to send messages and documents.
3. Find the destination Chat ID (group IDs are typically negative numbers like `-1001234567890`).
4. In **Settings → Telegram Auto-Forwarding**, paste the Bot Token (stored in `expo-secure-store`, redacted from UI and error summaries) and Chat ID, tap **Test Connection**, and save Settings.
5. **Security Notice**: In a backend-free mobile app, storing a bot token on the client device means a determined attacker with a rooted/compromised device could extract it. Do not treat a client-side bot token as a server-grade secret.

---

## 6. Manual Backup & Restore

Because all data is local-only, **uninstalling the app or losing/resetting the phone will permanently erase all invoices and PDFs** unless you export a backup.

- **Export**: Go to **Settings → Local Backup & Restore → Export Backup ZIP**. This packages all SQLite tables (including `invoice_sequences` so invoice numbers never duplicate) and all saved PDF files into a `.zip` archive and opens the Android share sheet. Store the ZIP in a private location (exported ZIPs are unencrypted).
- **Restore**: Go to **Settings → Local Backup & Restore → Restore from ZIP**, select a backup `.zip`, and confirm replacement of local device data.

---

## 7. Expo Go Compatibility & Building an Android APK (EAS Build)

### Expo Go Compatibility
All dependencies used in this app (`expo-sqlite`, `expo-file-system`, `expo-print`, `expo-sharing`, `expo-secure-store`, `expo-auth-session`, `expo-crypto`, `expo-document-picker`, `expo-image-picker`, `expo-asset`) are part of the Expo SDK 58 standard runtime and are compatible with **Expo Go**, with two practical notes:
- **Android Google OAuth native redirect**: In Expo Go, native custom-scheme Android OAuth redirects are limited; configure a **Web Client ID** for Expo Go testing, and use the **Android Client ID** (`com.ramo.invoicemanager`) in an EAS development or production build.
- **Background/auto-upload**: Telegram uploads run on demand when issuing or tapping Retry while online; offline invoices stay locally persisted and retryable.

### Option A: Building an APK via GitHub Actions (No Expo Account or Local Android SDK Needed)

A workflow is included at `.github/workflows/build-android-apk.yml`:

1. Push this repository to GitHub (`main` or `master` branch).
2. Open **Actions → Build Android APK** in your GitHub repository (runs automatically on push, or click **Run workflow**).
3. When the job completes, download **`ramo-invoice-manager-apk`** (`app-release.apk`) from the run's **Artifacts** section and install it on your Android phone.

*(Note: For Google Play Store publishing later, configure a dedicated upload/release keystore in `android/app/build.gradle` or use EAS Production AAB below.)*

### Option B: Building an APK / AAB with EAS Build

1. Install and log into EAS CLI:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Configure the project (if not already linked):
   ```bash
   eas build:configure
   ```
3. Build a sideloadable Android APK (`eas.json` `preview` profile):
   ```bash
   eas build -p android --profile preview
   ```
4. Build a Play Store AAB (`eas.json` `production` profile):
   ```bash
   eas build -p android --profile production
   ```
5. Download and install the APK on an Android test device and run the full release checklist: offline invoice creation, GST & Non-GST PDF layout check, Android share sheet, backup/restore, Telegram retry, and Google OAuth SHA-1 verification.
