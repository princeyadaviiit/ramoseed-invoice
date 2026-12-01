# Ramo Invoice Manager — Project Blueprint

This ZIP contains the product, architecture, technical, design and GST rule specifications plus the development prompt and extracted Ramo logo.

## Contents
- `architecture.md`
- `prd.md`
- `trd.md`
- `design.md`
- `rules.md`
- `development-prompt.md`
- `assets/ramo_logo.png`

## Start development
1. Create an Expo TypeScript app using the current stable Expo SDK.
2. Copy the docs and logo into the repository.
3. Give `development-prompt.md` to your coding agent as the implementation instruction.
4. Run the app with Expo Go using `npx expo start`.
5. Configure Google OAuth and Telegram credentials locally; do not commit secrets.
6. Verify tax rules and company details with a CA before issuing real invoices.

## Important
This is a specification package, not a completed Android app/APK. Expo Go is for development and testing; a distributable APK must be built separately (for example with EAS Build).
