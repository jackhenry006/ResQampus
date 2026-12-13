# Manual Apps Script Paste Order (`PASTE_ORDER.md`)

Use this checklist when pasting the backend files into the Google Apps Script online editor (**Extensions > Apps Script** inside your Google Sheet).

- All `.gs` files share **one global scope** in Google Apps Script (no subfolders, no imports, no build step).
- Create each file in the Apps Script editor with the **exact name** shown below (Apps Script automatically adds the `.gs` extension—do not double-name files as `Config.gs.gs`).
- **Shortcut for File #1:** Rename the default `Code.gs` file that Apps Script creates to `Config` (`Config.gs`) and replace its contents with `Config.gs`.

| Order | File Name | Status | Purpose | Paste Notes |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `Config.gs` | Unchanged | Sheet names, scoring weights, categories, TTLs, validation rules | Rename default `Code.gs` to `Config` and paste |
| 2 | `Db.gs` | **Changed** | Container-bound `SpreadsheetApp.getActive()` helper, batch I/O, `LockService`, `getToday()`, `generateTicketId()` | Updated to container-bound `SpreadsheetApp.getActive()` |
| 3 | `Auth.gs` | Unchanged | Salted SHA-256 staff auth, HMAC student tokens, `requireRole`, staff management, `seedDemoStaff()` | Add Script file `Auth` |
| 4 | `Translate.gs` | Unchanged | LLM + `LanguageApp.translate()` helper with `CacheService` caching | Add Script file `Translate` |
| 5 | `Classifier.gs` | Unchanged | LLM ticket classifier + multilingual keyword fallback + department routing | Add Script file `Classifier` |
| 6 | `Calendar.gs` | Unchanged | `CalendarEvents` CRUD, CSV import, `getNextEvent()`, `daysUntil()` | Add Script file `Calendar` |
| 7 | `UrgencyEngine.gs` | Unchanged | Deadline + impact + wait-time urgency scoring & dynamic Settings weights | Add Script file `UrgencyEngine` |
| 8 | `RippleEngine.gs` | Unchanged | Multi-rule `"may be at risk"` ripple warnings & Admin CRUD | Add Script file `RippleEngine` |
| 9 | `OutbreakDetector.gs` | Unchanged | Keyword-fingerprint clustering, `Incidents` creation & Resolve All | Add Script file `OutbreakDetector` |
| 10 | `Faq.gs` | Unchanged | Cached FAQ search, `FaqStats` deflection tracking, calendar quick info & CRUD | Add Script file `Faq` |
| 11 | `Feedback.gs` | Unchanged | 1–5 star feedback, 1–2 star auto-reopen & department average ratings | Add Script file `Feedback` |
| 12 | `Notifications.gs` | Unchanged | In-app notifications creation, unread counts & batch mark-read | Add Script file `Notifications` |
| 13 | `Tickets.gs` | Unchanged | Ticket creation, staff queue, conversation replies, status & reassignments | Add Script file `Tickets` |
| 14 | `Analytics.gs` | Unchanged | KPI aggregation (`getAnalytics`, resolution time, deflection, feedback ratings) | Add Script file `Analytics` |
| 15 | `Admin.gs` | Unchanged | Department CRUD & live `Settings` overrides (`simulate_date`, thresholds, weights) | Add Script file `Admin` |
| 16 | `DemoTools.gs` | Unchanged | `fireFakeTickets(n, text)` & `resetDemoData()` outbreak demo helpers | Add Script file `DemoTools` |
| 17 | `Triggers.gs` | Unchanged | `recalculateAllOpenTickets()`, `installTriggers()` (daily + 10-min), `removeTriggers()` | Add Script file `Triggers` |
| 18 | `Main.gs` | Unchanged | `doGet` health check & single `doPost` router + validation helpers | Add Script file `Main` |
| 19 | `Setup.gs` | Unchanged | `setupAll()` tab schema creator & demo seed data (no `Students` tab) | Add Script file `Setup` |
| 20 | `Tests.gs` | Unchanged | All 8 unit/regression test suites (`runClassificationTests` through `runAnalyticsTests`) | Add Script file `Tests` |
| 21 | `appsscript.json` | **Changed** | Manifest (V8, `Asia/Kolkata`, `oauthScopes`, Web App `USER_DEPLOYING` + anonymous public `ANYONE_ANONYMOUS`) | Enable **Project Settings > Show "appsscript.json" manifest file in editor**, open `appsscript.json`, and paste |

## After Pasting All 21 Files

1. Save everything (**Ctrl+S**).
2. In **Project Settings -> Script Properties**, optionally add `LLM_API_KEY` (if using Gemini/OpenAI) and `STUDENT_TOKEN_SECRET` (or let it auto-generate). No `SHEET_ID` is needed because this script is container-bound (`SpreadsheetApp.getActive()`).
3. Open `Setup.gs` -> select **`setupAll`** -> click **Run** -> approve OAuth permissions.
4. Open `Triggers.gs` -> select **`installTriggers`** -> click **Run**.
5. Click **Deploy -> New deployment -> Web app** (**Execute as: Me**, **Who has access: Anyone**), copy the Web App `/exec` URL, and set `VITE_API_URL` in `client/.env`.
