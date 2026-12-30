# Family Dashboard — AGENTS.md

## Overview
A full-screen wall dashboard for a **27-inch ApoloSign Android display** running **Fully Kiosk Browser** as the default home launcher. It displays family calendar events fetched through `/api/calendar` from a serverless Google Apps Script backend that uses Gemini to classify events by scope and owner.

## Tech Stack
- **Frontend:** Vite + TypeScript (`vanilla-ts`), static SPA.
- **API Proxy:** 2nd Gen Firebase Cloud Function `calendarProxy` (`functions/`, Node 22, `us-central1`) rewritten from `/api/calendar` in production; Vite middleware `calendarDevProxy` (`vite.config.ts`) in local dev.
- **Hosting:** Firebase Hosting (`calendar-launcher-54dbd`, live at `https://calendar-launcher-54dbd.web.app`).
- **CI/CD:** GitHub Actions (`.github/workflows/firebase-hosting-merge.yml`) on `tomcabrero/family-dashboard`. Every push to `main` runs `npm ci`, `npm run lint`, `npm test`, `npm run build`, compiles `functions/`, and deploys `dist/`.
- **Backend:** Google Apps Script (`doGet` web app endpoint).

## Commands
- `npm run dev` — Start local Vite dev server (proxies `/api/calendar` using `APPS_SCRIPT_URL` from `.env.local`).
- `npm test` — Run test suite.
- `npm run lint` — Run linter.
- `npm run build` — Run TypeScript type-check and production build (`dist/`). Always run this to verify changes before finishing a task.
- `npm --prefix functions run build` — Compile `functions/src/index.ts` to `functions/lib/index.js`.

## Data Flow & Backend Contract
1. Frontend fetches via `GET /api/calendar` (never directly to Apps Script).
2. In production, Firebase Hosting rewrites `/api/calendar` to `calendarProxy` (`us-central1`), which reads the `APPS_SCRIPT_URL` secret from Secret Manager, validates the upstream JSON payload, and sets `Cache-Control: public, max-age=300, s-maxage=900, stale-while-revalidate=300`.
3. In local dev, `calendarDevProxy` in `vite.config.ts` intercepts `/api/calendar` and fetches `APPS_SCRIPT_URL` (with fallback to `VITE_API_URL`) server-side in Node.
4. `APPS_SCRIPT_URL` includes the `?key=...` query parameter validated against Apps Script's `DASHBOARD_KEY`.
5. Apps Script pulls from the Google Family Calendar and uses **Gemini 3.5 Flash-lite** (Structured Outputs) to tag each event with:
   - `scope`: `"family"` or `"individual"`
   - `owner`: assigned family member
6. Backend caches responses for **15 minutes** and includes a fallback if Gemini fails.

## Guardrails & Security
- Never hardcode the Apps Script URL, API keys, or Firebase credentials in source files.
- Keep `APPS_SCRIPT_URL` (no `VITE_` prefix!) in `.env.local` (gitignored) for local dev and in Firebase Secret Manager (`firebase functions:secrets:set APPS_SCRIPT_URL`) for production. Never inject `VITE_API_URL` or `APPS_SCRIPT_URL` into the client bundle or GitHub Actions frontend build.
- Never log or return the Apps Script URL/key in `calendarProxy` responses or error logs.
- Do not modify `.github/workflows/firebase-hosting-merge.yml`, `firebase.json`, or `.firebaserc` unless explicitly asked.

## Display & UX Constraints
- **Target Screen:** 27-inch 9:16 vertical (portrait) touchscreen wall kiosk viewed from across the room — prioritize high legibility, clean visual hierarchy, generous typography, and large touch targets.
- **Runtime:** Fully Kiosk Browser (Android Chromium WebView). Keep the bundle lightweight, handle network errors gracefully without blank screens, and auto-refresh data every 15 minutes to match the backend cache.
