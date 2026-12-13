# Manual Setup & Deployment Guide (`manual.md`)

This guide lists **every step you must perform manually** on your computer and in your Google account to deploy and run **ResQampus** (Student Triage & Routing System) using the **manual Apps Script copy-paste workflow** (container-bound to your Google Sheet, with the separate Option A React frontend).

> **Important:** There is **no CLI deployment tool** required. You create one Google Sheet, open **Extensions > Apps Script**, paste the files from `c:\Student\apps-script-files\`, configure optional Script Properties, initialize the database, and deploy as a Web App.

---

## Prerequisites

1. **Google Account** with access to Google Drive, Google Sheets, and Google Apps Script.
2. **Node.js & npm** (Node 18+ recommended) for running the separate React frontend in `c:\Student\client`.
3. *(Optional)* An **LLM API Key** (Google Gemini or OpenAI-compatible). Without it, the system still classifies and translates using built-in keyword rules (`Classifier.gs`) and `LanguageApp.translate()` (`Translate.gs`).

---

## Step 1: Create the Google Sheet & Container-Bound Apps Script

1. Go to [Google Drive](https://drive.google.com/) and create a **new blank Google Sheet** (for example, `Student Triage & Routing DB`).
2. Inside that Sheet, click **Extensions -> Apps Script**.
   - This creates a **container-bound** Apps Script project attached directly to your Sheet (`Db.gs` uses `SpreadsheetApp.getActive()`, so **no Sheet ID** property is needed).

---

## Step 2: Paste All Backend Files in Exact Order

1. Open [`apps-script-files/PASTE_ORDER.md`](apps-script-files/PASTE_ORDER.md).
2. In the Apps Script editor:
   - Rename the default `Code.gs` file to **`Config`** (Apps Script adds `.gs` automatically) and paste the entire contents of `apps-script-files\Config.gs`.
   - For each remaining `.gs` file (in order #2 through #20 in `PASTE_ORDER.md`), click **`+` -> Script**, enter the **exact file name without `.gs`** (e.g., `Db`, `Auth`, `Translate`, ..., `Tests`), and paste its file contents:
     1. `Config` (`Config.gs`)
     2. `Db` (`Db.gs`)
     3. `Auth` (`Auth.gs`)
     4. `Translate` (`Translate.gs`)
     5. `Classifier` (`Classifier.gs`)
     6. `Calendar` (`Calendar.gs`)
     7. `UrgencyEngine` (`UrgencyEngine.gs`)
     8. `RippleEngine` (`RippleEngine.gs`)
     9. `OutbreakDetector` (`OutbreakDetector.gs`)
     10. `Faq` (`Faq.gs`)
     11. `Feedback` (`Feedback.gs`)
     12. `Notifications` (`Notifications.gs`)
     13. `Tickets` (`Tickets.gs`)
     14. `Analytics` (`Analytics.gs`)
     15. `Admin` (`Admin.gs`)
     16. `DemoTools` (`DemoTools.gs`)
     17. `Triggers` (`Triggers.gs`)
     18. `Main` (`Main.gs`)
     19. `Setup` (`Setup.gs`)
     20. `Tests` (`Tests.gs`)
3. **Paste `appsscript.json` manifest:**
   - Click **Project Settings** (gear icon on the left).
   - Check **Show "appsscript.json" manifest file in editor**.
   - Switch back to **Editor**, click `appsscript.json`, replace its entire content with `apps-script-files\appsscript.json`, and press **Ctrl+S** (Save project).

---

## Step 3: Set Optional Script Properties

1. Open **Project Settings -> Script Properties -> Add script property**:

| Property Name | Required? | Value / Purpose |
| :--- | :--- | :--- |
| `LLM_API_KEY` | *Optional* | Gemini (`AIza...`) or OpenAI API key for AI classification and translation. Leave unset to use keyword rules + `LanguageApp.translate()`. |
| `LLM_PROVIDER` | *Optional* | `gemini` or `openai` (auto-detected if omitted). |
| `LLM_MODEL` | *Optional* | Override default `gemini-2.5-flash` or `gpt-4o-mini`. |
| `LLM_API_URL` | *Optional* | Custom LLM endpoint URL. |
| `STUDENT_TOKEN_SECRET` | *Optional* | Custom random string for signing student session tokens (auto-generated on first `studentSession` call if omitted). |

2. Click **Save script properties**.  
   *(Do **not** set any `SHEET_ID` — `Db.gs` opens your active Google Sheet automatically via `SpreadsheetApp.getActive()`.)*

---

## Step 4: Initialize the Database & Approve Permissions

1. In the Apps Script Editor, open `Setup.gs`.
2. Select **`setupAll`** in the top function dropdown and click **Run**.
3. Complete the Google authorization prompt (**Review permissions -> Choose account -> Advanced -> Go to \<Project Name\> (unsafe) -> Allow**).
4. Check your Google Sheet tabs:
   - All **14 tabs** should now exist with Row 1 headers and seed data (`Tickets`, `Departments`, `Staff`, `Sessions`, `CalendarEvents`, `RippleRules`, `Incidents`, `FAQs`, `FaqStats`, `Feedback`, `Messages`, `Notifications`, `CorrectionExamples`, `Settings`).
   - Confirm there is **no `Students` tab** (by design).

---

## Step 5: Install Time-Driven Triggers

1. Open `Triggers.gs` in the Apps Script Editor.
2. Select **`installTriggers`** and click **Run** (approve trigger permissions if asked).
3. Open **Triggers** (alarm clock icon in the left sidebar) and verify both triggers appear:
   - **`recalculateAllOpenTickets`** — Day timer (daily recalculation of urgency scores & ripple warnings).
   - **`detectOutbreaks`** — Minutes timer (every 10 minutes).

---

## Step 6: Run Backend Tests *(Optional)*

1. Open `Tests.gs` in the Apps Script Editor.
2. Run each suite from the function dropdown and check **Execution log**:
   - `runClassificationTests` (10 cases)
   - `runUrgencyTests` (6 cases)
   - `runRippleTests` (5 cases)
   - `runOutbreakTests` (5 cases)
   - `runFaqTests` (4 cases)
   - `runFeedbackTests` (2 cases)
   - `runMultilingualTests` (6 cases)
   - `runAnalyticsTests` (5 cases)

---

## Step 7: Deploy as a Web App

1. Click **Deploy -> New deployment**.
2. Click the gear icon next to **Select type** -> **Web app**.
3. Configure:
   - **Description:** e.g. `v1 - Production`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone` *(corresponds to `"ANYONE_ANONYMOUS"` in `appsscript.json` so the React client can call `doGet`/`doPost` without Google sign-in)*
4. Click **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. **Quick GET test:** Open that URL in your browser and confirm `{ "ok": true, ... }`.

---

## Step 8: Configure & Start the React Frontend (`Option A`)

1. Copy `client\.env.example` to `client\.env`:
   ```powershell
   cd c:\Student\client
   Copy-Item .env.example .env
   ```
2. Open `c:\Student\client\.env` and set `VITE_API_URL` to your Web app URL:
   ```env
   VITE_API_URL=https://script.google.com/macros/s/YOUR_ACTUAL_DEPLOYMENT_ID/exec
   ```
3. Install dependencies and start Vite:
   ```powershell
   cd c:\Student\client
   npm install
   npm run dev
   ```
4. Open the local URL shown in the terminal (e.g., `http://localhost:5173`).
5. **Production Hosting (Vercel / Netlify):** Run `npm run build` inside `c:\Student\client` to build `dist/`, or deploy `/client` with `VITE_API_URL` configured in your host's environment variables.

---

## Step 9: How to Redeploy After Future Code Changes

- **During Development (Latest Saved Code Always Active):**
  1. Edit and save (`Ctrl+S`) the file(s) in the Apps Script Editor.
  2. Click **Deploy -> Test deployments** and copy the `/dev` Web app URL for testing (`VITE_API_URL` in local `.env` if testing while developing — note `/dev` URLs require you to be signed into the script owner's Google account in the browser).
- **For the Final / Public Link (`/exec`):**
  1. Save (`Ctrl+S`) your edits in Apps Script.
  2. Click **Deploy -> Manage deployments**.
  3. Click the **Edit** (pencil icon) -> set **Version** to **New version** -> click **Deploy**.
  4. Your production `/exec` URL stays the same, so `VITE_API_URL` does not change.
