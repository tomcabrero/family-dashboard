# Family Dashboard

A full-screen portrait wall dashboard designed for a **27-inch ApoloSign Android display** running **Fully Kiosk Browser**. It displays family calendar events fetched through a server-side proxy from a Google Apps Script backend.

## Architecture

- **Frontend:** Vite + TypeScript static SPA deployed to Firebase Hosting (`calendar-launcher-54dbd`).
- **API Proxy (Production):** 2nd Gen Firebase Cloud Function `calendarProxy` (`functions/`, region `us-central1`) rewritten from `/api/calendar`. Keeps the Apps Script URL and key out of client bundles.
- **API Proxy (Local Dev):** Vite dev middleware (`calendarDevProxy` in `vite.config.ts`) intercepts `/api/calendar` and proxies requests server-side using `APPS_SCRIPT_URL` from `.env.local`.
- **Backend:** Google Apps Script (`doGet` web app endpoint) backed by Google Family Calendar + Gemini event classification and a 15-minute cache.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   npm --prefix functions install
   ```

2. Create `.env.local` from the example:
   ```bash
   cp .env.example .env.local
   ```

3. Set `APPS_SCRIPT_URL` in `.env.local` to your Google Apps Script deployment URL (including `?key=...`):
   ```env
   APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec?key=YOUR_DASHBOARD_KEY
   ```

   Do **not** prefix this variable with `VITE_` — keeping it unprefixed ensures Vite never bundles the secret into client JavaScript.

4. Start the local dev server:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start local Vite dev server with the `/api/calendar` dev proxy.
- `npm test` — Run unit tests.
- `npm run lint` — Run linting checks.
- `npm run build` — Run TypeScript type-checking and build the production bundle (`dist/`).
- `npm --prefix functions run build` — Compile the Cloud Functions proxy to `functions/lib/index.js`.

## Apps Script JSON Contract

The upstream endpoint (and `/api/calendar`) must return either a JSON array of event objects or an object with an `events` array (and optional `updatedAt` ISO timestamp):

```json
{
  "updatedAt": "2026-12-30T17:00:00.000Z",
  "events": [
    {
      "id": "evt-1",
      "title": "Soccer Practice",
      "start": "2026-12-30T18:00:00.000Z",
      "end": "2026-12-30T19:00:00.000Z",
      "allDay": false,
      "location": "Community Field",
      "description": "",
      "scope": "individual",
      "owner": "Kid"
    }
  ]
}
```

- `scope`: `"family"` or `"individual"`
- `owner`: assigned family member name (defaults to `"Unassigned"` for `"individual"` events and `"Family"` for `"family"` events if omitted)
- Error payloads (`{ "error": "..." }`) are rejected by `calendarProxy` and returned as sanitized HTTP `502` responses without leaking upstream credentials.

## Deployment (Firebase Blaze + Hosting)

2nd Gen Cloud Functions and Secret Manager require the Firebase **Blaze** (pay-as-you-go) plan.

1. Configure the secret in Google Secret Manager via Firebase CLI:
   ```bash
   firebase functions:secrets:set APPS_SCRIPT_URL
   ```
   Paste the full Apps Script URL including `?key=...` when prompted.

2. Build and deploy both Functions and Hosting:
   ```bash
   npm run build
   npm --prefix functions run build
   firebase deploy --only functions,hosting
   ```

## CI/CD

Pushes to `main` trigger `.github/workflows/firebase-hosting-merge.yml`, which runs `npm ci`, `npm run lint`, `npm test`, `npm run build`, builds `functions/`, and deploys `dist/` to Firebase Hosting (`live`). No `APPS_SCRIPT_URL` or `VITE_API_URL` secret is injected into the client build.
