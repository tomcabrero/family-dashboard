# Family Dashboard — AGENTS.md

## Overview
A full-screen wall dashboard for a **27-inch ApoloSign Android display** running **Fully Kiosk Browser** as the default home launcher. It displays family calendar events fetched from a serverless Google Apps Script backend that uses Gemini to classify events by scope and owner.

## Tech Stack
- **Frontend:** Vite + TypeScript (`vanilla-ts`), static SPA.
- **Hosting:** Firebase Hosting (`calendar-launcher-54dbd`, live at `https://calendar-launcher-54dbd.web.app`).
- **CI/CD:** GitHub Actions (`.github/workflows/firebase-hosting-merge.yml`) on `tomcabrero/family-dashboard`. Every push to `main` runs `npm ci && npm run build` and deploys `dist/`.
- **Backend:** Google Apps Script (`doGet` web app endpoint).

## Commands
- `npm run dev` — Start local Vite dev server.
- `npm run build` — Run TypeScript type-check and production build (`dist/`). Always run this to verify changes before finishing a task.

## Data Flow & Backend Contract
1. Frontend fetches via `GET` from `import.meta.env.VITE_API_URL`.
2. `VITE_API_URL` already includes the `?key=...` query parameter validated against Apps Script's `DASHBOARD_KEY`.
3. Apps Script pulls from the Google Family Calendar and uses **Gemini 3.5 Flash-lite** (Structured Outputs) to tag each event with:
   - `scope`: `"family"` or `"individual"`
   - `owner`: assigned family member
4. Backend caches responses for **15 minutes** and includes a fallback if Gemini fails.

## Guardrails & Security
- Never hardcode the Apps Script URL, API keys, or Firebase credentials in source files.
- Keep `VITE_API_URL` in `.env.local` (gitignored); production injects it via GitHub Actions Secrets.
- Do not modify `.github/workflows/firebase-hosting-merge.yml`, `firebase.json`, or `.firebaserc` unless explicitly asked.

## Display & UX Constraints
- **Target Screen:** 27-inch 9:16 vertical (portrait) touchscreen wall kiosk viewed from across the room — prioritize high legibility, clean visual hierarchy, generous typography, and large touch targets.
- **Runtime:** Fully Kiosk Browser (Android Chromium WebView). Keep the bundle lightweight, handle network errors gracefully without blank screens, and auto-refresh data every 15 minutes to match the backend cache.
