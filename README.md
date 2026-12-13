# ResQampus — Student Triage & Routing System

A college helpdesk triage and routing platform where a student types their problem **once**, and the system automatically routes it to the right department, calculates urgency using real college calendar dates, and displays a ripple warning explaining what else **may be at risk**.

> **Privacy & Design Principle — NO Student Database:**  
> There is **no student database (`Students` tab) by design**. Students do not log in, and the system never stores or auto-fills personal student profiles, academic records, fee ledgers, or attendance percentages. A student only enters their `roll_no` and `registration_no` when submitting a ticket, and those two identifiers are stored directly on the ticket.

---

## Architecture Diagram

```mermaid
flowchart LR
    S["Student / Staff / Admin Browser<br/>(React + Vite + Tailwind CSS)"]
    GAS["Google Apps Script Web App (V8)<br/>Single POST Router {action, token, data}<br/>CacheService + LockService"]
    GS["Google Sheets Database<br/>(13 Tabs, Batch Read/Write)"]
    AI["External LLM API +<br/>Keyword Fallback &<br/>LanguageApp.translate()"]

    S -- "POST Content-Type: text/plain<br/>Polling every 5-10s" --> GAS
    GAS -- "Batch getValues / setValues" --> GS
    GAS -- "UrlFetchApp (with fallback)" --> AI
```

---

## Folder Structure

```text
/
├── apps-script-files/         # Flat Google Apps Script files ready to paste manually
│   ├── PASTE_ORDER.md         # Exact file creation & paste checklist
│   ├── appsscript.json        # Manifest (V8, Asia/Kolkata, oauthScopes, Web App config)
│   ├── Config.gs              # Sheet names, scoring weights, urgency levels, categories
│   ├── Db.gs                  # Batch sheet helpers, getToday(), generateTicketId()
│   ├── Auth.gs                # Salted SHA-256 staff auth, HMAC student tokens, requireRole
│   ├── Classifier.gs          # LLM classifier + multilingual (en/hi/or/te) keyword fallback
│   ├── Translate.gs           # AI + LanguageApp.translate() translation & CacheService cache
│   ├── Calendar.gs            # CalendarEvents CRUD, CSV import, getNextEvent, daysUntil
│   ├── UrgencyEngine.gs       # Deadline + impact + wait-time urgency scoring & reasons
│   ├── RippleEngine.gs        # Category + calendar "may be at risk" ripple warnings & CRUD
│   ├── OutbreakDetector.gs    # Keyword-fingerprint clustering, Incidents & Resolve All
│   ├── Faq.gs                 # Cached FAQ search, deflection stats, quick calendar info & CRUD
│   ├── Feedback.gs            # 1-5 star feedback, low-rating reopen & department rating stats
│   ├── Analytics.gs           # KPI aggregation (resolution time, deflection, ratings, breakdowns)
│   ├── Admin.gs               # Department CRUD & live Settings management (weights/thresholds)
│   ├── DemoTools.gs           # fireFakeTickets(n, text) & resetDemoData() demo helpers
│   ├── Triggers.gs            # Daily urgency/ripple + 10-min outbreak trigger, simulate_date
│   ├── Tickets.gs             # Ticket creation, staff queue, replies, status & reassignments
│   ├── Notifications.gs       # In-app notification helpers & batch mark-read
│   ├── Tests.gs               # Classification, urgency, ripple, outbreak, FAQ, feedback & i18n suites
│   ├── Main.gs                # doGet health check & single doPost router + validation
│   └── Setup.gs               # setupAll() schema creator and demo seed data
├── client/                    # Frontend (React + Vite + Tailwind CSS)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── .env.example           # VITE_API_URL template
│   └── src/
│       ├── api.js             # text/plain POST helper for Apps Script Web App
│       ├── auth/
│       │   └── AuthContext.jsx        # In-memory + sessionStorage staff token management
│       ├── config/
│       │   └── studentValidation.js   # Single editable config for roll_no & registration_no rules
│       ├── i18n/
│       │   └── translations.js        # Static student UI translations (en, hi, or, te) & t()
│       ├── components/
│       │   ├── ProtectedRoute.jsx     # Role-based view protection
│       │   ├── NotificationBell.jsx   # 8s-polling bell & unread dropdown
│       │   ├── TicketBadges.jsx       # Urgency/Status badges, RippleWarningBox & MessageThread
│       │   └── AnalyticsCharts.jsx    # Chart.js Bar & Doughnut charts for Admin analytics
│       ├── pages/
│       │   ├── StudentEntryPage.jsx   # Student entry (roll_no + registration_no only)
│       │   ├── StudentHomePage.jsx    # Student home, FAQ deflection, quick buttons & Live Tracker
│       │   ├── StaffLoginPage.jsx     # Staff/Admin email + password login form
│       │   ├── StaffPortalPage.jsx    # Staff queue (8s polling) & Incidents tab (Resolve all)
│       │   ├── StaffTicketDetail.jsx  # Staff detail, status/reassign, countdown & quick replies
│       │   └── AdminPanelPage.jsx     # Admin Calendar, RippleRules, FAQs, Ratings & Outbreak Demo
│       ├── App.jsx
│       ├── index.css
│       └── main.jsx
├── docs/                      # Supporting project documentation
│   └── README.md
└── README.md                  # Master project documentation (updated every task)
```

---

## Setup Steps (Manual Apps Script Workflow — Option A: Separate React Host)

> This project uses a **container-bound Google Apps Script** created directly inside your Google Sheet (`SpreadsheetApp.getActive()`), so no external Sheet ID or CLI tooling is needed. The React frontend (`/client`) stays hosted separately (local Vite server, Vercel, Netlify, etc.) and connects via `VITE_API_URL`.

### 1. Create the Google Sheet & Open Apps Script
1. Create a new blank Google Sheet in Google Drive (e.g., `Student Triage & Routing DB`).
2. Inside that Sheet, click **Extensions -> Apps Script** to create the container-bound Apps Script project.

### 2. Paste All Backend Files & Manifest Manually
1. Follow [`apps-script-files/PASTE_ORDER.md`](apps-script-files/PASTE_ORDER.md) from top to bottom:
   - Rename the default `Code.gs` file to `Config` (`Config.gs`) and paste `apps-script-files/Config.gs`.
   - Click **+ -> Script** for each remaining `.gs` file (`Db`, `Auth`, `Translate`, `Classifier`, `Calendar`, `UrgencyEngine`, `RippleEngine`, `OutbreakDetector`, `Faq`, `Feedback`, `Notifications`, `Tickets`, `Analytics`, `Admin`, `DemoTools`, `Triggers`, `Main`, `Setup`, `Tests`), giving each the **exact name** (Apps Script appends `.gs` automatically).
2. Enable the manifest editor: go to **Project Settings** (gear icon) -> check **Show "appsscript.json" manifest file in editor**.
3. Open `appsscript.json` in the editor and paste the contents of `apps-script-files/appsscript.json` (includes `V8`, `Asia/Kolkata`, `oauthScopes`, and Web App `executeAs: USER_DEPLOYING` / `access: ANYONE_ANONYMOUS`).
4. Click **Save project** (`Ctrl+S`).

### 3. Configure Script Properties & Initialize Sheets
1. In **Project Settings -> Script Properties**, optionally add:
   - `LLM_API_KEY` (Gemini or OpenAI key; omit to run with built-in multilingual keyword & `LanguageApp.translate()` fallback).
   - `STUDENT_TOKEN_SECRET` (optional custom HMAC secret; auto-generated on first `studentSession` call if omitted).
   - *(Note: No `SHEET_ID` is needed because the script is container-bound and calls `SpreadsheetApp.getActive()`.)*
2. Open `Setup.gs`, select **`setupAll`**, click **Run**, and approve the Google OAuth permissions prompt.
   - Verify all **14 tabs** are created and seeded (`Departments`, `CalendarEvents`, `RippleRules`, `FAQs`, `Settings`, and hashed demo `Staff` accounts; **no `Students` tab**).
   - You can also run `seedDemoStaff()` independently in `Auth.gs` at any time to add any missing demo staff/admin accounts without duplicating existing rows.
3. Open `Triggers.gs`, select **`installTriggers`**, and click **Run** to schedule the daily urgency/ripple recalculation and every-10-minutes outbreak check.

### 4. Deploy as a Web App & Redeploy After Changes
1. Click **Deploy -> New deployment**.
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Configure:
   - **Description:** e.g. `v1 - Initial Web App`
   - **Execute as:** `Me` (your Google account)
   - **Who has access:** `Anyone` (required so the separately hosted React client can call `doGet` and `doPost` without a Google login wall)
4. Click **Deploy**, authorize if prompted, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. Paste that URL into `client/.env` as `VITE_API_URL=<WEB_APP_URL>`.
6. **How to redeploy after code changes:**
   - **During development:** Use **Deploy -> Test deployments** to get a `/dev` URL that always runs your latest saved code immediately without creating a new version.
   - **For the live/final URL:** After saving your edits, click **Deploy -> Manage deployments -> Edit (pencil icon) -> Version: New version -> Deploy**. Without creating a new version, the production `/exec` URL keeps running the older code.

### 5. Run the Frontend Locally (`Option A`)
1. The React app reads the Apps Script Web App URL from `VITE_API_URL` inside `client/src/api.js` (no backend routing changes required).
```bash
cd client
cp .env.example .env
# Edit .env and set VITE_API_URL=https://script.google.com/macros/s/.../exec
npm install
npm run dev
```
For production hosting (Vercel / Netlify), run `npm run build` in `client/` and set `VITE_API_URL` in your host's environment variables.

---

## Google Sheet Tabs & Columns

There are **14 tabs** in the Google Sheet. Every tab has its header row in **Row 1**. **There is NO `Students` tab by design.**

| Tab Name | Columns (Row 1 Headers) | Purpose |
| :--- | :--- | :--- |
| `Tickets` | `ticket_id`, `roll_no`, `registration_no`, `text`, `original_language`, `english_text`, `category`, `department_id`, `urgency_score`, `urgency_level`, `urgency_reason`, `status`, `incident_id`, `ripple_warning`, `fingerprint`, `summary`, `created_at`, `updated_at` | Stores student problem submissions, routing, urgency, and status. |
| `Departments` | `department_id`, `name`, `description`, `categories`, `sla_hours`, `active` | College offices (Accounts, Exam Cell, Hostel, IT, Academic Office). |
| `Staff` | `email`, `password_hash`, `salt`, `role`, `department_id`, `active` | Staff and Admin accounts (`STAFF`, `ADMIN`, plus `active` toggle). |
| `Sessions` | `token`, `email`, `role`, `department_id`, `expires_at`, `created_at` | Expiring login tokens for Staff/Admin. |
| `CalendarEvents` | `event_id`, `title`, `event_type`, `category`, `start_date`, `end_date`, `blocks_exam_or_hall_ticket`, `description` | Real college dates used for urgency scoring and ripple warnings. |
| `RippleRules` | `rule_id`, `category`, `linked_event_category`, `event_type`, `days_before_threshold`, `warning_text`, `active` | Category + calendar warning rules worded as *"may be at risk"*. |
| `Incidents` | `incident_id`, `category`, `department_id`, `title`, `status`, `ticket_count`, `first_seen_at`, `last_seen_at`, `resolved_at` | Outbreak / mass-issue clusters. |
| `FAQs` | `faq_id`, `category`, `language`, `question`, `answer`, `keywords`, `active` | Self-service FAQ answers shown to students. |
| `FaqStats` | `stat_id`, `faq_id`, `query`, `helped`, `category`, `language`, `created_at` | Tracks FAQ search queries and helped yes/no deflection counts. |
| `Feedback` | `feedback_id`, `ticket_id`, `rating`, `comment`, `helpful`, `created_at` | Student ratings and helpfulness feedback on resolutions/FAQs. |
| `Messages` | `message_id`, `ticket_id`, `sender_role`, `sender_id`, `body`, `created_at` | Two-way ticket replies between student and staff. |
| `Notifications` | `notification_id`, `recipient_role`, `recipient_id`, `ticket_id`, `type`, `title`, `body`, `is_read`, `created_at` | Alert queue for staff/admin/students. |
| `CorrectionExamples` | `example_id`, `ticket_id`, `text`, `predicted_category`, `corrected_category`, `predicted_department_id`, `corrected_department_id`, `corrected_by`, `created_at` | Staff routing corrections stored as future classification examples. |
| `Settings` | `key`, `value`, `description`, `updated_at` | System parameters (`simulate_date`, `outbreak_threshold`, `outbreak_window_minutes`, urgency `weight_*` overrides). |

---

## Authentication & Role Protection

- **Students:** **No login and no student database by design.** The Student Desk is completely public.
- **Staff & Admin (`Auth.gs`):**
  - Passwords are stored in the `Staff` sheet only as a per-user random `salt` + `SHA-256(salt + ":" + password)` hex digest computed with `Utilities.computeDigest`.
  - Successful `auth.login` issues a random 64-character hex `token` with a **12-hour** `expires_at` timestamp stored in the `Sessions` tab and cached in `CacheService` (up to Apps Script's 6-hour cache cap, falling back to `Sessions` on cache miss).
  - Protected backend handlers call `requireRole(token, roles)` (e.g. `['STAFF', 'ADMIN']` or `['ADMIN']`), rejecting missing, invalid, expired, or revoked tokens and insufficient roles.
  - On the React frontend (`AuthContext.jsx` + `api.js`), the token is held in **memory** and mirrored to **`sessionStorage`** (never `localStorage`) so refreshing the current browser tab keeps the session while closing the tab clears it. Views are guarded by `ProtectedRoute.jsx`.

### Demo Staff & Admin Credentials

Seeded automatically by `setupAll()` or by running `seedDemoStaff()` in `Auth.gs` (change passwords before any real deployment):

| Role | Department | Email | Password |
| :--- | :--- | :--- | :--- |
| `ADMIN` | `ALL` | `admin@gmail.com` | `admin123` |
| `STAFF` | `ALL` (All Departments) | `staff@gmail.com` | `staff123` |
| `ADMIN` | `ALL` | `admin@college.edu` | `Admin@123` |
| `STAFF` | `DEPT-ACCOUNTS` (Accounts) | `accounts@college.edu` | `Staff@123` |
| `STAFF` | `DEPT-EXAM` (Exam Cell) | `exam@college.edu` | `Staff@123` |
| `STAFF` | `DEPT-HOSTEL` (Hostel) | `hostel@college.edu` | `Staff@123` |
| `STAFF` | `DEPT-IT` (IT) | `it@college.edu` | `Staff@123` |
| `STAFF` | `DEPT-ACADEMIC` (Academic Office) | `academic@college.edu` | `Staff@123` |

---

## API Action List

> All API requests use a single `doPost(e)` router accepting JSON `{ action, token, data }` (sent with `Content-Type: text/plain` from React) and returning `{ ok, data, error }`. `doGet(e)` also serves a JSON health check.

| Method / Action | Auth / Role | Request `data` | Response `data` / Purpose | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` (`doGet`) | Public | — | `{ status, service, today, timestamp }` health check | Live |
| `health` | Public | `{}` | `{ status, service, today, timestamp }` health check via POST | Live |
| `auth.login` | Public | `{ email, password }` | `{ token, expires_at, user: { email, role, department_id } }` | Live |
| `auth.logout` | Token (optional) | `{}` | `{ logged_out: true }`; removes cache & revokes session | Live |
| `auth.me` | `STAFF`, `ADMIN` | `{}` | `{ user: { email, role, department_id, expires_at } }` | Live |
| `admin.ping` | `ADMIN` | `{}` | `{ message, email, role }` admin-only verification | Live |
| `studentSession` | Public | `{ roll_no, registration_no }` | Validates format only (no student DB lookup); returns short-lived signed student token | Live |
| `createTicket` | `STUDENT` token | `{ text }` | Classifies, routes to department, saves `Tickets` + first `Messages` row, returns confirmation | Live |
| `getMyTickets` (`student.myTickets`) | `STUDENT` token | `{}` | Returns only `Tickets` rows matching token's `roll_no` + `registration_no` | Live |
| `getTicket` | `STUDENT` / `STAFF` / `ADMIN` | `{ ticket_id }` | Returns ticket, `Messages` thread, `status_history`, and `departments` | Live |
| `getStaffQueue` | `STAFF`, `ADMIN` | `{ status?, category?, department_id?, search? }` | Returns department queue (or all for Admin) sorted by `urgency_score` desc | Live |
| `replyToTicket` | `STAFF`, `ADMIN` | `{ ticket_id, body }` | Saves staff reply in `Messages` and notifies student in `Notifications` | Live |
| `addMessage` | `STUDENT` token | `{ ticket_id, body }` | Saves student reply in `Messages` (ownership enforced) and notifies department staff | Live |
| `updateStatus` | `STAFF`, `ADMIN` | `{ ticket_id, status, note? }` | Updates status (`Received`/`Assigned`/`In Progress`/`Resolved`), logs history & notifies student | Live |
| `reassignTicket` | `STAFF`, `ADMIN` | `{ ticket_id, department_id, category? }` | Moves ticket to new department, logs `CorrectionExamples` for few-shot AI hints & notifies | Live |
| `getNotifications` | `STUDENT` / `STAFF` / `ADMIN` | `{}` | Returns recent notifications & unread count for the active token | Live |
| `markNotificationsRead` | `STUDENT` / `STAFF` / `ADMIN` | `{ notification_ids? }` | Batch-marks unread notifications as read in `Notifications` | Live |
| `getSystemStatus` | Public | `{}` | Returns `{ simulate_date, today, is_simulated }` for global banner | Live |
| `setSimulateDate` | `ADMIN` | `{ simulate_date }` | Sets/clears `Settings.simulate_date` and recalculates all open tickets | Live |
| `listCalendarEvents` | `STUDENT` / `STAFF` / `ADMIN` | `{}` | Lists cached `CalendarEvents` with `days_until` from `getToday()` | Live |
| `createCalendarEvent` | `ADMIN` | `{ title, date, category, ... }` | Creates a calendar event, clears cache, recalculates open tickets | Live |
| `updateCalendarEvent` | `ADMIN` | `{ event_id, ... }` | Updates a calendar event, clears cache, recalculates open tickets | Live |
| `deleteCalendarEvent` | `ADMIN` | `{ event_id }` | Deletes a calendar event, clears cache, recalculates open tickets | Live |
| `importCalendarCsv` | `ADMIN` | `{ csv }` | Batch-imports calendar events from pasted CSV and recalculates open tickets | Live |
| `recalculateUrgency` | `ADMIN` | `{}` | Manually runs `recalculateAllOpenTickets()` across open tickets | Live |
| `listRippleRules` | `STAFF`, `ADMIN` | `{}` | Lists cached `RippleRules` | Live |
| `createRippleRule` | `ADMIN` | `{ category, linked_event_category, days_before_threshold, warning_text, active }` | Creates rule, clears cache, refreshes open tickets | Live |
| `updateRippleRule` | `ADMIN` | `{ rule_id, ... }` | Updates rule, clears cache, refreshes open tickets | Live |
| `toggleRippleRule` | `ADMIN` | `{ rule_id, active }` | Enables/disables rule and refreshes open tickets | Live |
| `previewRippleWarning` | `ADMIN` | `{ category, linked_event_category, days_before_threshold, warning_text }` | Returns live warning preview against upcoming calendar events | Live |
| `listIncidents` | `STAFF`, `ADMIN` | `{}` | Lists detected outbreak incidents with ticket count, urgency & sample messages | Live |
| `resolveIncident` | `STAFF`, `ADMIN` | `{ incident_id, message? }` | Marks incident & all linked tickets `Resolved`, adds thread messages & student notifications | Live |
| `detectOutbreaks` | `ADMIN` | `{}` | Manually runs `detectOutbreaks()` under `LockService` | Live |
| `runOutbreakDemo` | `ADMIN` | `{ count?, text? }` | Calls `fireFakeTickets(n, text)` and runs outbreak clustering | Live |
| `resetOutbreakDemo` | `ADMIN` | `{}` | Calls `resetDemoData()` to remove synthetic `DEMO-` tickets & demo incidents | Live |
| `searchFaq` | Public | `{ query, language? }` | Returns top 3 active FAQs scored over question, keywords, category & answer | Live |
| `recordFaqFeedback` | Public | `{ faq_id?, query, helped, category?, language? }` | Logs FAQ deflection / helpfulness (`helped: true/false`) to `FaqStats` | Live |
| `getStudentQuickInfo` | Public | `{}` | Returns bonafide instructions & live upcoming `CalendarEvents` dates | Live |
| `listFaqs` | `STAFF`, `ADMIN` | `{}` | Lists cached `FAQs` | Live |
| `createFaq` | `ADMIN` | `{ category, language, question, answer, keywords, active }` | Creates FAQ and clears FAQ cache | Live |
| `updateFaq` | `ADMIN` | `{ faq_id, ... }` | Updates FAQ and clears FAQ cache | Live |
| `deleteFaq` | `ADMIN` | `{ faq_id }` | Deletes FAQ and clears FAQ cache | Live |
| `submitFeedback` | `STUDENT` token | `{ ticket_id, rating, comment? }` | Saves 1–5 star feedback (one per ticket); 1–2 stars reopen ticket & alert staff/admin | Live |
| `getLowRatedTickets` | `ADMIN` | `{}` | Returns 1–2 star tickets & average rating per department | Live |
| `getAnalytics` | `ADMIN` | `{}` | Returns full analytics KPIs, distributions, deflection rate, and department ratings | Live |
| `listStaff` | `ADMIN` | `{}` | Lists all staff/admin accounts (without hashes/salts) | Live |
| `createStaff` | `ADMIN` | `{ email, password, role, department_id }` | Creates a new staff or admin user with salted SHA-256 hash | Live |
| `toggleStaffActive` | `ADMIN` | `{ email, active }` | Enables or disables a staff/admin account (prevents self-disable) | Live |
| `resetStaffPassword` | `ADMIN` | `{ email, new_password }` | Generates fresh salt + hash for an existing staff/admin account | Live |
| `listDepartments` | `ADMIN` | `{}` | Lists all departments from `Departments` sheet | Live |
| `createDepartment` | `ADMIN` | `{ department_id, name, description? }` | Creates a new department row | Live |
| `updateDepartment` | `ADMIN` | `{ department_id, name?, description? }` | Updates an existing department's name/description | Live |
| `getSettings` | `ADMIN` | `{}` | Returns all `Settings` rows plus effective scoring weights | Live |
| `updateSettings` | `ADMIN` | `{ settings }` | Batch updates `Settings` (thresholds, `simulate_date`, scoring weights) & recalculates tickets | Live |

---

## Apps Script Limits & Design Constraints

- **Execution time limit:** 6 minutes per execution (30 seconds recommended for responsive Web App requests).
- **Triggers & Locks:** `LockService.getScriptLock()` (`waitLock(10000)`) protects ID counters (`generateTicketId()`) and sheet writes (`appendRow`, `appendRows`, `updateRow`).
- **Batch I/O:** All Sheet reads and writes use `getValues()` / `setValues()` in batches—never cell-by-cell inside loops.
- **Caching:** `CacheService` (default TTL 300s in `CONFIG.CACHE_TTL_SECONDS`) will cache FAQs, ripple rules, calendar events, and settings.
- **Daily quotas:** `UrlFetchApp` calls (AI API) and trigger executions count against Google Apps Script daily quotas; keyword rules and `LanguageApp.translate()` provide zero-quota-failure fallbacks.
- **CORS workaround:** Frontend sends `POST` with `Content-Type: text/plain;charset=utf-8` so browsers do not send an `OPTIONS` preflight request that Apps Script does not handle.

---

## Feature Status Checklist

- [x] **Task 1:** Project setup, configuration (`Config.gs`), batch DB helpers (`Db.gs`), schema & demo seed (`Setup.gs`), React/Vite/Tailwind client scaffold, README
- [x] **Task 2:** Single POST router (`Main.gs`), health check (`doGet` + `health`), salted SHA-256 Staff/Admin authentication (`Auth.gs`), React `api.js` & role-protected login
- [x] **Task 3:** Student entry page (roll_no + registration_no only, editable validation config), `studentSession` short-lived scoped token, student home screen & header language switcher placeholder
- [x] **Task 4:** Ticket creation (`createTicket`, `getMyTickets`, `getTicket`), LLM classifier + multilingual keyword/`LanguageApp` fallback (`Classifier.gs`), React "Report a problem" + confirmation card, classification tests (`Tests.gs`)
- [x] **Task 5:** Staff queue (8s polling, urgency sort, filters), staff ticket detail, two-way messages, quick-reply document/info requests, status tracker (`Received -> Assigned -> In Progress -> Resolved`), `reassignTicket` + `CorrectionExamples` few-shot hints, in-app `Notifications` bell
- [x] **Task 6:** Deadline-aware urgency (`Calendar.gs`, `UrgencyEngine.gs`, `Triggers.gs`), `simulate_date` setting & global banner, Admin Calendar CRUD + CSV import, queue/detail urgency reason & countdown, 6 urgency tests
- [x] **Task 7:** Ripple warnings (`RippleEngine.gs`), multi-rule matching & sorting, daily refresh, highlighted warning cards for student & staff, Admin `RippleRules` manager with live preview, 5 ripple tests
- [x] **Task 8:** Outbreak detector (`OutbreakDetector.gs`, `DemoTools.gs`), keyword-fingerprint clustering, 10-min trigger, auto-linked known-issue banner, Staff **Incidents** tab + **Resolve all**, Admin outbreak demo & reset, 5 outbreak tests
- [x] **Task 9:** FAQ & self-service portal (`Faq.gs`), `CacheService` FAQ search & `FaqStats` tracking, ticket deflection before creation, Student quick calendar buttons (`Download bonafide`, `Exam dates`, `Fee deadline`), Admin FAQ CRUD, 4 FAQ tests
- [x] **Task 10:** Feedback system (`Feedback.gs`), 1–5 star student rating (one per ticket), 1–2 star auto-reopen + Staff/Admin alerts, Staff feedback display, Admin low-rated list & average rating per department
- [x] **Task 11:** Multilanguage support (`Translate.gs`, `translations.js`), English/Hindi/Odia/Telugu UI & session persistence, staff English view + "Show original" toggle, translated staff replies & system/ripple/incident messages with "Show original" toggle, 6 multilingual tests
- [x] **Task 12:** Admin dashboard, settings & analytics (`Analytics.gs`, `Admin.gs`, `AnalyticsCharts.jsx`), Chart.js charts, Staff/Department management, live Settings overrides (thresholds, `simulate_date`, scoring weights), all-tickets/incidents overview & 5 analytics tests
- [x] **Workflow Migration:** Removed CLI deployment tooling, restructured backend into `/apps-script-files` + `PASTE_ORDER.md` with container-bound `SpreadsheetApp.getActive()`, updated `appsscript.json` (`oauthScopes`), kept Option A separate React client (`VITE_API_URL`)

---

## Feature Guides

### Task 1: Project Setup and Database

1. **What it does:**  
   Initializes the project folder structure (`/client`, `/apps-script-files`, `/docs`, `README.md`), defines all scoring/category constants, provides safe batch Google Sheets database helpers (`getSheet`, `readTable`, `appendRow`, `appendRows`, `updateRow`, `getToday`, `generateTicketId`), and seeds demo college departments, calendar events, ripple rules, FAQs, and settings. There is **no student database** (`Students` tab) by design.

2. **How it works:**  
   - `Config.gs` holds the 13 sheet names, urgency scoring weights (`+50` for deadline within 1 day, `+20` within 7 days, `+5` within 30 days, `+30` if it blocks exam/hall ticket, `+10` if waiting >24h), urgency levels (`Critical` 80+, `High` 50–79, `Medium` 20–49, `Low` <20), outbreak defaults (`threshold: 15`, `window: 60` minutes), and the 8 supported categories.
   - `Db.gs` reads and writes whole ranges in single `getValues`/`setValues` calls, uses `LockService.getScriptLock()` for writes and `generateTicketId()` (`TKT-000001` format backed by `TICKET_COUNTER` in Script Properties), and provides `getToday()` which returns `Settings.simulate_date` when set or the real current date otherwise.
   - `Setup.gs` defines `setupAll()`, which creates any missing tabs with bold frozen headers and seeds demo data only into empty tables so re-running `setupAll()` never overwrites existing records.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Not active yet; client placeholder page confirms project initialization.
   - **Staff:** Not active yet; `Staff` and `Sessions` tables are provisioned in the Sheet.
   - **Admin:** Runs `setupAll()` once in the Apps Script Editor to create all 13 Sheet tabs and populate demo departments, calendar events, ripple rules, 10 FAQs, and default settings.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/appsscript.json`, `apps-script-files/PASTE_ORDER.md`, `apps-script-files/Config.gs`, `apps-script-files/Db.gs`, `apps-script-files/Setup.gs`, `client/package.json`, `client/index.html`, `client/vite.config.js`, `client/.env.example`, `client/src/api.js`, `client/src/App.jsx`, `client/src/index.css`, `client/src/main.jsx`, `docs/README.md`, `README.md`.
   - **Sheet Tabs:** All 13 tabs (`Tickets`, `Departments`, `Staff`, `Sessions`, `CalendarEvents`, `RippleRules`, `Incidents`, `FAQs`, `Feedback`, `Messages`, `Notifications`, `CorrectionExamples`, `Settings`).
   - **API Actions:** None yet (added in Task 2).

5. **How to test it:**  
   - **Apps Script (`setupAll` & helpers):** Paste the files in `apps-script-files/` manually into your Google Sheet's Apps Script Editor (`Extensions > Apps Script`), run `setupAll()`, and confirm all tabs exist with row 1 headers, 5 departments, 5 calendar events, 4 ripple rules, 10 FAQs, and settings rows (`simulate_date` blank). Optionally run a quick test function calling `generateTicketId()` and `getToday()` in the editor to verify `TKT-000001` output and date parsing.
   - **Client:** Run `npm install` and `npm run build` (or `npm run dev`) inside `/client` to confirm the Vite + Tailwind app compiles cleanly.

### Task 2: API Router and Authentication

1. **What it does:**  
   Adds the single JSON API router (`doPost`) and health check (`doGet`), central error handling and input validation, salted SHA-256 Staff/Admin login with expiring session tokens, role-based access enforcement (`STAFF` vs `ADMIN`), and the React login + role-protected views. Students remain completely unauthenticated with no student database.

2. **How it works:**  
   - `Main.gs` parses `{ action, token, data }`, validates required fields with helper functions (`requireObject_`, `requireString_`, `requireEmail_`, `requireOneOf_`), routes `action` through `API_ROUTES`, and always wraps the reply as `{ ok, data, error }`.
   - `Auth.gs` hashes passwords with a per-user random salt (`SHA-256(salt + ":" + password)` via `Utilities.computeDigest`), verifies hashes in constant time, writes new tokens (12-hour expiry) to `Sessions` and `CacheService`, validates tokens + roles in `requireRole(token, roles)`, revokes tokens on `auth.logout`, and seeds 6 hashed demo accounts in `seedDemoStaff()`.
   - In `/client`, `api.js` sends `POST` requests using `Content-Type: text/plain;charset=utf-8` to `VITE_API_URL` (avoiding CORS preflight), `AuthContext.jsx` stores the active session in memory and `sessionStorage`, and `ProtectedRoute.jsx` gates Staff Queue (`STAFF`, `ADMIN`) and Admin Console (`ADMIN`) views.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Opens the public **Student Desk** tab without logging in and can verify backend connectivity with the health check button.
   - **Staff:** Opens **Staff Queue**, signs in with their department email and password, views their role/department badge, tests `auth.me`, and is blocked from **Admin Console** (`403 · Forbidden`).
   - **Admin:** Signs in with `admin@college.edu`, can access both **Staff Queue** and **Admin Console**, and can verify `admin.ping`.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Main.gs`, `apps-script-files/Auth.gs`, `apps-script-files/Config.gs`, `apps-script-files/Setup.gs`, `client/src/api.js`, `client/src/auth/AuthContext.jsx`, `client/src/components/ProtectedRoute.jsx`, `client/src/pages/StaffLoginPage.jsx`, `client/src/pages/StaffPortalPage.jsx`, `client/src/pages/AdminPanelPage.jsx`, `client/src/App.jsx`, `README.md`.
   - **Sheet Tabs:** `Staff`, `Sessions`, `Settings` (via `getToday()` in health check).
   - **API Actions:** `doGet`, `health`, `auth.login`, `auth.logout`, `auth.me`, `admin.ping`.

5. **How to test it:**  
   - **Backend setup:** Paste all files from `/apps-script-files` into the Apps Script Editor, run `setupAll()` (or `seedDemoStaff()`), deploy as a Web App (`Execute as: Me`, `Access: Anyone`), and put the Web App URL in `client/.env` as `VITE_API_URL`.
   - **Health check:** Open the Web App URL in a browser (GET) or click **Check Backend Health** on the Student Desk tab -> returns `{ ok: true, data: { status: "healthy", ... } }`.
   - **Login & wrong password:** Go to **Staff Queue**, enter `accounts@college.edu` with a wrong password -> shows `Invalid email or password.` Enter `Staff@123` -> signs in and displays the Staff Queue view.
   - **Token & role protection:** Click **Verify Valid Token (auth.me)** -> succeeds; click **Test Wrong Token Rejection** -> returns `Unauthorized: invalid or expired session token.`; switch to **Admin Console** while signed in as `STAFF` -> shows `403 · Forbidden`; sign out and sign in as `admin@college.edu` / `Admin@123` -> **Admin Console** and `admin.ping` succeed.

### Task 3: Student Entry Page (No Login, No Student Database)

1. **What it does:**  
   Provides a mobile-friendly student entry form asking **only** for `roll_no` and `registration_no`, validates both inputs against a single editable config file, issues a short-lived signed student token via `studentSession` **with zero student database lookup**, and opens a student home screen with **Report a problem**, **Track my tickets** (strictly scoped by `roll_no + registration_no` on the backend), an **FAQ search** placeholder (Task 9), and a **language switcher** placeholder in the header (Task 11). **There is NO student database by design.**

2. **How it works:**  
   - **Editable validation config:** [client/src/config/studentValidation.js](client/src/config/studentValidation.js) holds `minLength`, `maxLength`, `allowedPattern`, and error hints in one place (mirrored in `CONFIG.STUDENT_ID_RULES` in `apps-script-files/Config.gs`).
   - **Backend `studentSession` (`Auth.gs`):** Trims and validates `roll_no` and `registration_no` format only (no Sheet lookup of any student record), then signs an HMAC-SHA256 token containing `{ role: 'STUDENT', roll_no, registration_no, exp }` with a **2-hour** expiry using `Utilities.computeHmacSha256Signature` and a lazily-generated `STUDENT_TOKEN_SECRET` in Script Properties.
   - **Backend ticket scoping (`requireStudentSession` + `assertStudentOwnsTicket`):** `getMyTickets` reads `roll_no` and `registration_no` exclusively from the verified token—never from client request parameters—and returns only tickets matching both identifiers.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Opens **Student Desk** -> enters Roll Number and Registration Number -> receives a short-lived scoped session token -> lands on the Student Home screen with **Report a problem**, **Track my tickets**, and **FAQ search** placeholder -> can change Roll/Reg No anytime or preview the header language switcher.
   - **Staff / Admin:** Unchanged (uses separate Staff Queue / Admin Console tabs with email + password authentication).

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/Auth.gs`, `apps-script-files/Main.gs`, `client/src/config/studentValidation.js`, `client/src/api.js`, `client/src/pages/StudentEntryPage.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/App.jsx`, `README.md`.
   - **Sheet Tabs:** `Tickets` (read and filtered strictly by `roll_no` + `registration_no` in `getMyTickets`). **No `Students` tab exists.**
   - **API Actions:** `studentSession`, `getMyTickets` (`student.myTickets`).

5. **How to test it:**  
   - **Invalid input:** Leave either field blank, enter fewer than `minLength` characters (e.g. `AB`), or type disallowed symbols (e.g. `2024@CS!`) -> rejected inline on the client (and by `studentSession` if called directly) with a clear validation message.
   - **Valid entry:** Enter e.g. Roll Number `2024CS015` and Registration Number `REG/2024/00123` -> lands on Student Home showing **Report a problem**, **Track my tickets**, and the **FAQ Search (Task 9)** placeholder.
   - **Scoped ticket access:** Click **Track my tickets** -> calls `getMyTickets` with the student token and shows only tickets matching `2024CS015` + `REG/2024/00123`. Calling `getMyTickets` without a token or with a tampered token returns `Unauthorized: invalid or expired student session token.`

### Task 4: Ticket Creation with AI Classification and Routing

1. **What it does:**  
   Lets a student type their problem once on **Report a problem** (optionally prefilled via quick category buttons), classifies and translates the message via an LLM API with automatic fallback to English + Hindi/Odia/Telugu transliteration keyword rules and `LanguageApp.translate()`, maps the category to the right college department, generates a `TKT-XXXXXX` ID, saves the ticket (`status: "Received"`) and initial `Messages` row, and displays a confirmation card with the ticket number, department, and expected response time. Urgency (`Medium`) and ripple warning (`""`) remain placeholders for the upcoming calendar scoring task.

2. **How it works:**  
   - **LLM + Fallback Classifier (`Classifier.gs`):** `classify(text)` checks Script Property `LLM_API_KEY` (supports Gemini `AIza...` and OpenAI-compatible endpoints via `UrlFetchApp.fetch` with a strict JSON-only prompt and safe JSON parsing). Whenever no key is set, the API fails/times out, or the output is invalid JSON, it falls back cleanly to `classifyWithFallback_()`, which combines `LanguageApp.translate(text, '', 'en')` with weighted keyword matching across English, Hindi, Odia, and Telugu transliterations (`CATEGORY_KEYWORDS_`) and disambiguates hostel/mess fees from tuition fees.
   - **Category -> Department Routing:** `mapCategoryToDepartment(category)` reads cached `Departments` (`CacheService`) to resolve `department_id`, department `name`, and `sla_hours`.
   - **Ticket Persistence (`Tickets.gs`):** `createTicket` derives `roll_no` and `registration_no` exclusively from `requireStudentSession(token)`, saves `Tickets` + first `Messages` row under `LockService`, and returns `{ ticket_id, department, expected_response_time, status, ... }`. `getMyTickets` and `getTicket` enforce strict student ownership (`assertStudentOwnsTicket`).

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** On Student Home, clicks **Report a problem** -> optionally taps a quick category starter -> types or edits the problem -> clicks **Submit Problem** -> sees confirmation card (`TKT-XXXXXX`, routed department, expected response time) -> can inspect the ticket and initial message under **Track my tickets**.
   - **Staff / Admin:** Can optionally configure `LLM_API_KEY` (and optional `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_URL`) in Apps Script **Project Settings -> Script Properties** to enable AI classification; without it, keyword fallback works automatically.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/Classifier.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/pages/StudentHomePage.jsx`, `README.md`.
   - **Sheet Tabs:** `Tickets`, `Messages`, `Departments`.
   - **API Actions:** `createTicket`, `getMyTickets`, `getTicket`.

5. **How to test it:**  
   - **Apps Script unit tests (AI off & fallback):** Open `Tests.gs` in the Apps Script Editor and run `runClassificationTests()` -> verifies 10 sample cases (English, Hinglish/Hindi-English, Odia, Telugu transliteration, and default `classify()` fallback with no key).
   - **End-to-end with AI off:** Leave `LLM_API_KEY` unset in Script Properties. In React, enter Student Desk -> click **Report a problem** -> submit `"Mera semester fees ka paisa kat gaya hai par rasid nahi mila"` -> routes to `Accounts` (`fee_issue`) with `TKT-XXXXXX`, `Received`, and `Within 24 hours`.
   - **End-to-end with AI on:** Set `LLM_API_KEY` in Script Properties -> submit a ticket -> `classification_source` reports `"ai"` and `english_text` contains the LLM translation.
   - **Ownership check:** Open **Track my tickets** -> click the created ticket -> `getTicket` loads the ticket and initial message. Calling `getTicket` with a different student's token returns `Forbidden`.

### Task 5: Staff Dashboard, Conversation Thread, and Status Tracker

1. **What it does:**  
   Completes the live two-way helpdesk loop between students and college staff: a sorted, auto-polling **Staff Queue** with search/filters; a **Staff Ticket Detail** screen with original/English text, AI summary, status controls (`Received -> Assigned -> In Progress -> Resolved`), department reassignment (saving corrections to `CorrectionExamples` for future LLM few-shot hints), and one-click quick replies to request documents or more info; plus a **Student Status Tracker** with a live progress bar, timeline, two-way conversation thread, and an in-app **Notification Bell** polling every 8 seconds.

2. **How it works:**  
   - **Staff Queue (`getStaffQueue` & `StaffPortalPage.jsx`):** `STAFF` users see their department's tickets while `ADMIN` sees all departments, sorted by `urgency_score` descending. Filters support status (`open`, `all`, or exact status), category, search query, and (for Admin) department, auto-polling every **8 seconds**.
   - **Staff Detail & Quick Replies (`StaffTicketDetail.jsx`):** Shows `roll_no`, `registration_no`, original & English text, AI summary, placeholder boxes for Ripple Warning & Deadline Countdown, status history updates (`updateStatus`), department reassignment (`reassignTicket`), and quick-reply buttons (`Request Document`, `Request More Info`, `Working on It`) via `replyToTicket`.
   - **Routing Correction Learning:** `reassignTicket` appends the correction to `CorrectionExamples` and clears `CORRECTION_EXAMPLES_HINTS` cache; `Classifier.gs` injects the latest 5 corrections as few-shot hints into the LLM prompt.
   - **Student Tracker & Notifications (`StudentHomePage.jsx`, `NotificationBell.jsx`, `Notifications.gs`):** Students track `Received -> Assigned -> In Progress -> Resolved` on a live progress bar + timeline, reply with `addMessage`, and receive in-app notifications in `Notifications` (polled every 8s and batch-marked read with `markNotificationsRead`).

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Submits a ticket -> opens **Track my tickets** (or clicks a notification from the **Bell icon**) -> watches live status progress (`Received -> Assigned -> In Progress -> Resolved`) and staff replies update every 8 seconds without refreshing -> replies with requested documents/details.
   - **Staff:** Signs into **Staff Queue** -> sees new student ticket sorted by urgency -> opens ticket detail -> uses a quick-reply button (`Request Document` / `Request More Info`) or updates status (`Assigned` / `In Progress` / `Resolved`) -> or reassigns a misrouted ticket to another department.
   - **Admin:** Views and filters tickets across **all departments** and can update/reassign any ticket.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/Classifier.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Notifications.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/components/TicketBadges.jsx`, `client/src/components/NotificationBell.jsx`, `client/src/pages/StaffPortalPage.jsx`, `client/src/pages/StaffTicketDetail.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/App.jsx`, `README.md`.
   - **Sheet Tabs:** `Tickets`, `Messages`, `Notifications`, `CorrectionExamples`, `Departments`.
   - **API Actions:** `getStaffQueue`, `getTicket`, `replyToTicket`, `addMessage`, `updateStatus`, `reassignTicket`, `getNotifications`, `markNotificationsRead`.

5. **How to test it:**  
   - **Full live loop (no manual refresh):**
     1. In Tab A (**Student Desk**), enter Roll/Reg IDs, submit a fee problem, and open **Open Live Tracker**.
     2. In Tab B (**Staff Queue**), sign in as `accounts@college.edu` / `Staff@123`. Within 8s (or immediately), the new ticket appears at the top.
     3. Open the ticket in Tab B, click **+ Request Document**, and click **Send Reply to Student**; then change status to **In Progress** -> **Save Status**.
     4. Watch Tab A (**Student Desk**): within 8 seconds without refreshing, the bell badge increments, the progress bar advances to `75%` (`In Progress`), and the staff message appears in the thread.
     5. Send a student reply in Tab A; watch it appear in Tab B's conversation thread within 8 seconds.
   - **Reassignment learning:** In Tab B, reassign a ticket to another department -> verify a new row is added to `CorrectionExamples`.

### Task 6: Deadline-Aware Urgency

1. **What it does:**  
   Calculates each ticket's urgency dynamically from real college calendar dates, exam/hall-ticket impact, and open wait time; updates urgency on ticket creation/updates and daily via an Apps Script time-driven trigger; lets Admins manage `CalendarEvents` (including pasted CSV import) and override `getToday()` with a **Simulated Date** (displaying a `"Simulated date active"` banner across every page).

2. **Urgency Scoring & Response Time Table:**

   | Factor | Condition | Points |
   | :--- | :--- | :--- |
   | **Deadline Closeness** | `daysUntil(nextEvent) <= 1` | `+50` |
   | **Deadline Closeness** | `daysUntil(nextEvent) <= 7` | `+20` |
   | **Deadline Closeness** | `daysUntil(nextEvent) <= 30` | `+5` |
   | **Academic Impact** | Event (or ticket) `blocks_exam_or_hall_ticket` is `true` | `+30` |
   | **Wait Time** | Open ticket (`status !== 'Resolved'`) waiting `> 24 hours` | `+10` |

   | Total Score | Urgency Level | Student Expected Response Time |
   | :--- | :--- | :--- |
   | `80+` | **Critical** | Within 4 hours |
   | `50–79` | **High** | Within 12 hours |
   | `20–49` | **Medium** | Within 24 hours |
   | `< 20` | **Low** | Within 48 hours |

3. **How it works & Workflow:**  
   - **Calendar & Category Mapping:** `Config.gs` (`CATEGORY_TO_EVENT_CATEGORIES`) maps each ticket category to related `CalendarEvents` categories. `Calendar.gs` caches events via `CacheService`, provides `daysUntil(date)` and `getNextEvent(category)` using `getToday()`, and supports Admin CRUD + CSV import.
   - **Urgency Engine & Triggers:** `UrgencyEngine.gs` (`calculateUrgency`) stores `urgency_score`, `urgency_level`, and `urgency_reason` on `Tickets` on creation and updates. `Triggers.gs` provides `recalculateAllOpenTickets()`, `installTriggers()` (daily trigger), and `removeTriggers()`.
   - **Student:** Sees the urgency badge and level-based expected response time on the ticket confirmation card.
   - **Staff:** Sees `urgency_level`, `urgency_score`, `urgency_reason`, and `deadline_countdown` in both the Staff Queue and Staff Ticket Detail.
   - **Admin:** Uses **Admin Console** to add/edit/delete/CSV-import calendar events and set or clear `simulate_date`.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/Db.gs`, `apps-script-files/Setup.gs`, `apps-script-files/Calendar.gs`, `apps-script-files/UrgencyEngine.gs`, `apps-script-files/Triggers.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/App.jsx`, `client/src/pages/AdminPanelPage.jsx`, `client/src/pages/StaffPortalPage.jsx`, `client/src/pages/StaffTicketDetail.jsx`, `client/src/pages/StudentHomePage.jsx`, `README.md`.
   - **Sheet Tabs:** `CalendarEvents`, `Settings` (`simulate_date`), `Tickets` (`urgency_score`, `urgency_level`, `urgency_reason`).
   - **API Actions:** `getSystemStatus`, `setSimulateDate`, `listCalendarEvents`, `createCalendarEvent`, `updateCalendarEvent`, `deleteCalendarEvent`, `importCalendarCsv`, `recalculateUrgency`.

5. **How to test & demo the date change:**  
   - **Unit tests:** Run `runUrgencyTests()` in `Tests.gs` inside Apps Script -> verifies all 6 cases covering each scoring branch and boundary (`0`, `19`, `20`, `49`, `50`, `79`, `80`).
   - **Demoing `simulate_date` queue re-sort (Medium -> Critical):**
     1. In **Admin Console**, add a `fee_issue` event dated **15 days from today** with **Blocks exam or hall ticket** checked (`+5 + +30 = 35`, **Medium**).
     2. In **Student Desk**, submit a fee issue ticket -> confirmation shows **Medium** (`Within 24 hours`).
     3. In **Staff Queue**, note the ticket shows `Medium (35)`.
     4. Open **Admin Console** -> set **Simulate Date** to **1 day before** that fee event -> click **Apply Simulated Date**.
     5. The purple **"Simulated date active"** banner appears on every page; switch to **Staff Queue** -> the ticket has jumped to **Critical (80+)** at the top of the queue with the updated `1 day` countdown and reason. Click **Clear Simulation** in Admin Console to restore real `today`.

### Task 7: Ripple Warnings

1. **What it does:**  
   Generates a clear **"may be at risk"** warning whenever a ticket's category matches an active `RippleRules` entry and an upcoming `CalendarEvents` deadline falls within its threshold window. Never claims or looks up any student's real fee or attendance status. Supports multiple rules per category (sorted soonest deadline first), refreshes automatically in the daily trigger and when rules/events change, and highlights the warning with a warning icon on the student confirmation card, student live tracker, staff queue cards, and staff ticket detail.

2. **Default Seeded Ripple Rules Table:**

   | Rule ID | Ticket Category | Linked Event / Type | Window | Risk Warning Focus |
   | :--- | :--- | :--- | :--- | :--- |
   | `RIP-001` | `fee_issue` | `fee_issue` (`fee_deadline`) | `<= 14 days` | Hall ticket or exam eligibility may be at risk |
   | `RIP-002` | `attendance_issue` | `exam_issue` (`exam_date`) | `<= 21 days` | Hall ticket clearance or exam eligibility may be at risk |
   | `RIP-003` | `document_issue` | `document_issue` (`scholarship_deadline`) | `<= 30 days` | Scholarship verification or disbursement may be at risk |
   | `RIP-004` | `hostel_fee_issue` | `exam_issue` (`hall_ticket_issue`) | `<= 14 days` | No-dues clearance for hall ticket issuance may be at risk |

3. **How it works & Workflow:**  
   - **Rule Evaluation (`RippleEngine.gs`):** `buildWarning(ticket)` filters active `RippleRules` matching `ticket.category`, finds the soonest upcoming `CalendarEvents` item matching `linked_event_category` (or `event_type`) within `days_before_threshold`, sorts matched warnings by `days_until` ascending (most urgent first), replaces `{department}`, `{date}`, `{event}`, `{days}`, and enforces `"may be at risk"` phrasing. Returns `""` when no rule or upcoming event matches.
   - **Lifecycle Refresh:** Stored on `Tickets.ripple_warning` at `createTicket`, updated on `reassignTicket`, and refreshed across all open tickets in `recalculateAllOpenTickets()` (daily trigger + whenever Admin edits `CalendarEvents`, `RippleRules`, or `simulate_date`).
   - **Student:** Sees the amber **Ripple Risk Warning** card on the submission confirmation card and inside the Live Ticket Tracker.
   - **Staff:** Sees the highlighted **Ripple Risk Warning** box on every matching ticket card in the queue and in Ticket Detail.
   - **Admin:** Uses **Admin Console -> Ripple Risk Rules** to add, edit, enable/disable rules with an instant **Live Warning Preview**.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/RippleEngine.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Triggers.gs`, `apps-script-files/Setup.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/components/TicketBadges.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/pages/StaffPortalPage.jsx`, `client/src/pages/StaffTicketDetail.jsx`, `client/src/pages/AdminPanelPage.jsx`, `README.md`.
   - **Sheet Tabs:** `RippleRules`, `CalendarEvents`, `Tickets` (`ripple_warning`).
   - **API Actions:** `listRippleRules`, `createRippleRule`, `updateRippleRule`, `toggleRippleRule`, `previewRippleWarning`.

5. **How to test it:**  
   - **Unit tests:** Run `runRippleTests()` in `Tests.gs` inside Apps Script -> verifies all 5 cases (active rule + date + `"may be at risk"`, multiple rules sorted soonest first, missing rule -> empty, no upcoming event -> empty, disabled rule -> empty).
   - **End-to-end:** Submit a `fee_issue` ticket -> both Student confirmation/tracker and Staff queue/detail show the highlighted amber hall-ticket warning. In **Admin Console**, edit `RIP-001` (or disable it) or change the fee event date -> watch open tickets update immediately in **Staff Queue** and **Live Tracker**.

### Task 8: Outbreak Detector

1. **What it does:**  
   Detects mass-incident spikes (e.g. a portal outage or payment gateway failure) by clustering similar open tickets within a sliding time window, automatically creating an `Incident`, routing it to the right department (**IT** for portal/payment gateway issues), auto-linking matching future tickets with `"We already know about this. Our <department> team is working on it."`, and giving staff a one-click **"Resolve all"** action on the **Incidents** tab.

2. **Detection Logic & Thresholds:**  
   - **Fingerprint (`createFingerprint`):** Lowercases `english_text`, strips punctuation, removes English stop words, applies light suffix stemming, deduplicates, and sorts tokens.
   - **Similarity:** Requires **same `category`** AND Jaccard keyword overlap `>= 0.35` (`CONFIG.OUTBREAK_DEFAULTS.SIMILARITY_THRESHOLD`). No embeddings are used.
   - **Thresholds (`Settings` with `Config.gs` defaults):** `outbreak_threshold = 15` tickets within `outbreak_window_minutes = 60` minutes.
   - **Concurrency & Scheduling:** Runs on `createTicket` and via an every-10-minutes time-driven trigger (`installTriggers()`), guarded by `LockService` to prevent duplicate incidents.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Submits a ticket matching an active incident (or crossing the threshold) -> immediately sees `"We already know about this. Our <department> team is working on it."` on confirmation and Live Tracker.
   - **Staff:** Opens **Staff Queue -> Incidents** tab -> sees one card per incident with ticket count, urgency badge, and up to 3 sample messages -> clicks **Resolve all** to batch-resolve every linked ticket, post resolution messages in every thread, and notify all affected students.
   - **Admin:** Uses **Admin Console -> Outbreak Detector Demo** (`Run outbreak demo` / `Reset demo data`) or adjusts `outbreak_threshold` / `outbreak_window_minutes` in `Settings`.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/OutbreakDetector.gs`, `apps-script-files/DemoTools.gs`, `apps-script-files/Triggers.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/pages/StaffPortalPage.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/pages/AdminPanelPage.jsx`, `README.md`.
   - **Sheet Tabs:** `Incidents`, `Tickets` (`incident_id`, `fingerprint`), `Messages`, `Notifications`, `Settings`.
   - **API Actions:** `listIncidents`, `resolveIncident`, `detectOutbreaks`, `runOutbreakDemo`, `resetOutbreakDemo`.

5. **How to test & demo it:**  
   - **Unit tests:** Run `runOutbreakTests()` in `Tests.gs` inside Apps Script -> verifies below-threshold (0), above-threshold (1 IT incident), different categories never merge, no duplicates on re-run, and auto-linking new matching tickets.
   - **Live 35-ticket demo:**
     1. In **Admin Console**, click **Run outbreak demo (35 tickets)** (`fireFakeTickets(35, ...)`).
     2. Open **Staff Queue -> Incidents** -> verify 1 open incident routed to **IT** with `35 linked tickets` and sample messages.
     3. Submit a matching portal/gateway ticket on **Student Desk** -> confirmation shows `"We already know about this. Our IT team is working on it."`
     4. In **Staff Queue -> Incidents**, click **Resolve all** -> all linked tickets transition to `Resolved`, receive thread messages, and students receive notifications.
     5. Click **Reset demo data** in **Admin Console** to clean up `DEMO-` rows.

### Task 9: FAQ and Self-Service Portal

1. **What it does:**  
   Lets students resolve common questions without waiting for staff: a live **FAQ Search Box** and **Quick Info Buttons** (`Download bonafide`, `Exam dates`, `Fee deadline`) backed directly by `CalendarEvents` on the Student Home screen, plus automatic **FAQ deflection** inside **Report a problem** before creating a ticket (tracking `helped: yes/no` in `FaqStats`), and full **Admin FAQ management** (add, edit, delete, category, language).

2. **How it works:**  
   - **Cached Search (`Faq.gs`):** `searchFaq(query, language)` loads active `FAQs` from `CacheService` (`FAQS_CACHE_V1`), scores tokens across `question` (+3), `keywords` (+3), `category` (+2), `answer` (+1), phrase matches (+2), and `language` match (+1), returning the top 3 matches.
   - **Pre-Ticket Deflection:** Submitting a problem in **Report a problem** first runs `searchFaq`. If matches exist, the student sees the answers and chooses **"Yes, this solved my issue"** (logs `helped: true` in `FaqStats`, zero ticket created) or **"No, continue & create ticket"** (logs `helped: false` and creates the ticket with their original text intact).
   - **Quick Buttons (`getStudentQuickInfo`):** Reads live `CalendarEvents` via `getCalendarEventsCached_()` and `daysUntil()` to display upcoming exam dates, fee deadlines, and bonafide instructions immediately.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Uses **Quick Answers & Live Dates** (`Download bonafide`, `Exam dates`, `Fee deadline`) or searches FAQs directly on Student Home; or types a problem in **Report a problem**, reviews suggested FAQs first, and only creates a ticket if unresolved.
   - **Staff:** Receives fewer duplicate/common questions because common issues are deflected into `FaqStats`.
   - **Admin:** Uses **Admin Console -> FAQ Knowledge Base** to add, edit, or delete FAQs and configure each FAQ's `category`, `language`, `keywords`, and `active` flag.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Config.gs`, `apps-script-files/Setup.gs`, `apps-script-files/Faq.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/App.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/pages/AdminPanelPage.jsx`, `README.md`.
   - **Sheet Tabs:** `FAQs`, `FaqStats`, `CalendarEvents`.
   - **API Actions:** `searchFaq`, `recordFaqFeedback`, `getStudentQuickInfo`, `listFaqs`, `createFaq`, `updateFaq`, `deleteFaq`.

5. **How to test it:**  
   - **Unit tests:** Run `runFaqTests()` in `Tests.gs` inside Apps Script -> verifies top-3 scoring, inactive exclusion, language tie-breaker, and empty mismatch result.
   - **Ticket deflection:** In **Student Desk -> Report a problem**, submit `"My online fee payment was debited from my bank, but the portal still shows unpaid."` -> suggested FAQ appears before creating a ticket. Click **"Yes, this solved my issue"** -> no ticket is created and a row with `helped: TRUE` is logged in `FaqStats`. Try again and click **"No, continue & create ticket"** -> ticket is created with the exact text kept and `helped: FALSE` logged.
   - **Quick buttons & Admin FAQ:** Click **Exam dates** / **Fee deadline** on Student Home -> displays live dates from `CalendarEvents`. Add/edit a FAQ in **Admin Console -> FAQ Knowledge Base** -> immediately searchable on Student Desk.

### Task 10: Feedback System

1. **What it does:**  
   Closes the helpdesk loop after a ticket reaches `Resolved`: students rate the resolution **1–5 stars** with an optional comment (strictly one feedback per ticket). Ratings of **3–5 stars** keep the ticket closed; ratings of **1 or 2 stars** automatically reopen the ticket to `In Progress`, log a status history entry, alert department staff, and flag the ticket for Admin alongside per-department average ratings.

2. **Reopen Rule & Rating Logic (`Feedback.gs`):**  
   - **One per ticket:** `submitFeedback` acquires `LockService`, verifies ticket ownership (`assertStudentOwnsTicket`) and `status === 'Resolved'`, and rejects duplicate submissions for the same `ticket_id`.
   - **Close loop (`rating >= 3`):** Saves to `Feedback` (`helpful: true`) and leaves status `Resolved`.
   - **Reopen (`rating === 1 || rating === 2`):** Saves to `Feedback` (`helpful: false`), updates `Tickets.status` back to `In Progress` (recalculating urgency), appends `[STATUS] Resolved -> In Progress` in `Messages`, creates a `STAFF` notification for the ticket's department, and creates an `ADMIN` low-rating flag notification.
   - **Analytics Prep (`getDepartmentRatingStats`):** Computes `average_rating`, `rating_count`, and `low_rating_count` per department plus `overall_average_rating`.

3. **Workflow (Student / Staff / Admin):**  
   - **Student:** Opens a `Resolved` ticket on **Track my tickets** -> selects 1–5 stars + optional comment -> submits once. On 1–2 stars, immediately sees that the ticket reopened to `In Progress`.
   - **Staff:** Views the submitted star rating & comment inside **Staff Ticket Detail** (highlighted red with `Low Rating · Ticket Reopened` badge when `rating <= 2`) and sees the reopen notification in the Bell.
   - **Admin:** Views **Admin Console -> Department Ratings & Low-Rated Tickets** for per-department average ratings and the full list of 1–2 star flagged tickets.

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Feedback.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Tests.gs`, `apps-script-files/Main.gs`, `client/src/api.js`, `client/src/pages/StudentHomePage.jsx`, `client/src/pages/StaffTicketDetail.jsx`, `client/src/pages/AdminPanelPage.jsx`, `README.md`.
   - **Sheet Tabs:** `Feedback`, `Tickets`, `Messages`, `Notifications`, `Departments`.
   - **API Actions:** `submitFeedback`, `getLowRatedTickets`.

5. **How to test it:**  
   - **Unit tests:** Run `runFeedbackTests()` in `Tests.gs` -> verifies reopen vs close-loop rule and department average rating calculation.
   - **5-star close loop:** Resolve a ticket as Staff -> in Student Live Tracker, submit `5 ★` -> ticket stays `Resolved` and form switches to read-only rating display.
   - **1-star reopen & alert:** Resolve another ticket -> submit `1 ★` -> ticket automatically changes back to `In Progress`, a system reopen message appears in the thread, Staff gets a reopen notification, and the ticket appears under **Admin Console -> Low-Rated Tickets** and updates the department's average rating.

### Task 11: Multilanguage Support

1. **What it does:**  
   Supports **English (`en`)**, **Hindi (`hi`)**, **Odia (`or`)**, and **Telugu (`te`)** (including mixed/transliterated inputs) end-to-end: students see the Student UI in their chosen header language (persisted for the session in `sessionStorage`), staff always see the English translation with a **"Show original"** toggle, and staff replies, status updates, ripple warnings, and outbreak notices are translated into the student's language with a **"Show original"** toggle.

2. **Supported Languages & Language Flow:**

   | Code | Language | Student UI | Ticket Classification | Replies & System Messages |
   | :--- | :--- | :--- | :--- | :--- |
   | `en` | English | Static i18n | LLM / English keywords | English |
   | `hi` | हिन्दी (Hindi) | Static i18n | LLM / Devanagari + Hinglish keywords + `LanguageApp` | LLM first, `LanguageApp.translate()` fallback |
   | `or` | ଓଡ଼ିଆ (Odia) | Static i18n | LLM / Odia + translit keywords + `LanguageApp` | LLM first, `LanguageApp.translate()` fallback |
   | `te` | తెలుగు (Telugu) | Static i18n | LLM / Telugu + translit keywords + `LanguageApp` | LLM first, `LanguageApp.translate()` fallback |

   - **Caching:** `Translate.gs` caches translated snippets in `CacheService` (`TR_<lang>_<hash>`) so 8-second polling does not re-translate unchanged messages.

3. **How to Add a New Language:**  
   1. Add the language option to `SUPPORTED_LANGUAGES` and a matching key dictionary in `TRANSLATIONS` inside [client/src/i18n/translations.js](client/src/i18n/translations.js).
   2. Add the language code -> name entry to `LANGUAGE_NAMES_` and `normalizeTargetLanguage_()` in [apps-script-files/Translate.gs](apps-script-files/Translate.gs), plus optional fallback keywords in [apps-script-files/Classifier.gs](apps-script-files/Classifier.gs).

4. **Files, Sheet Tabs, and API Actions Involved:**  
   - **Files:** `apps-script-files/Translate.gs`, `apps-script-files/Classifier.gs`, `apps-script-files/Tickets.gs`, `apps-script-files/Tests.gs`, `client/src/i18n/translations.js`, `client/src/api.js`, `client/src/App.jsx`, `client/src/components/TicketBadges.jsx`, `client/src/pages/StudentEntryPage.jsx`, `client/src/pages/StudentHomePage.jsx`, `client/src/pages/StaffTicketDetail.jsx`, `README.md`.
   - **Sheet Tabs:** `Tickets` (`text`, `original_language`, `english_text`), `Messages`, `FAQs`.
   - **API Actions:** `createTicket` (`preferred_language`), `getMyTickets` (`language`), `getTicket` (`language`), `searchFaq` (`language`).

5. **How to test it:**  
   - **Unit tests:** Run `runMultilingualTests()` in `Tests.gs` -> verifies Hindi, Odia, Telugu, and mixed-language classification with AI off, plus `LanguageApp` translation localization preserving `original_body`.
   - **End-to-end Hindi loop:**
     1. Switch header `Lang` dropdown to **हिन्दी (Hindi)** -> Student UI immediately translates and persists across page refresh in the tab.
     2. Submit a Hindi fee problem (e.g. `"मेरा सेमेस्टर फीस का पैसा बैंक से कट गया है लेकिन रसीद नहीं मिली"`).
     3. Open **Staff Queue -> Ticket Detail** -> staff see the English version and can click **Show original** to inspect the Hindi text.
     4. Send a staff reply in English (e.g. `"Please share your UTR reference number."`) -> in Student Live Tracker, the reply and status updates appear in Hindi with a **मूल संदेश देखें (Show original)** toggle.

### Task 12: Admin Dashboard, Settings, and Analytics

1. **What it does:** Gives college administrators a central operations console with live analytics KPIs and charts, an all-tickets and incidents history browser, staff and department management, and runtime-editable system settings (no code edits required).
2. **How it works:**
   - **Analytics Aggregation (`Analytics.gs`):** `getAnalytics` reads `Tickets`, `Departments`, `Incidents`, `FaqStats`, and `Feedback` in batches and computes every metric via `computeAnalytics_()`.
   - **Analytics Definitions:**
     - **Average Resolution Time (hrs):** Mean `(updated_at - created_at)` in hours across all tickets with status `Resolved`.
     - **Open vs Resolved:** Total tickets split into `Resolved` vs non-resolved (`Received`, `Assigned`, `In Progress`).
     - **Tickets per Category & Department:** Counts grouped by `category` and `department_id` (departments also track open vs resolved breakdown).
     - **Urgency Distribution:** Count of tickets in `Critical`, `High`, `Medium`, and `Low`.
     - **Incidents Count:** Total, open, and resolved outbreak incidents in `Incidents`.
     - **FAQ Deflection Rate (%):** `round((deflected_yes / total_faq_interactions) * 100, 1)` from `FaqStats` (`Did this help?` responses).
     - **Average Feedback per Department:** Mean 1–5 star rating per department from `Feedback` (plus overall college-wide average).
   - **Dynamic Settings (`Admin.gs` & `UrgencyEngine.gs`):** `UrgencyEngine.gs` loads scoring weights from `Settings` (cached in `CacheService` under `SCORING_WEIGHTS_CACHE`, falling back to `CONFIG.SCORING_WEIGHTS`). Saving `Settings` updates the sheet in batch, clears caches, updates `SIMULATE_DATE_VAL`, and calls `recalculateAllOpenTickets()` + `detectOutbreaks()` immediately.
   - **Editable Settings List:**
     - `simulate_date`: `YYYY-MM-DD` override for testing deadline urgency (blank = live clock).
     - `outbreak_threshold`: Minimum matching tickets required to trigger an Incident (default `15`).
     - `outbreak_window_minutes`: Rolling time window for outbreak clustering in minutes (default `60`).
     - `weight_deadline_1_day`: Urgency points added when event is `<= 1` day away (default `50`).
     - `weight_deadline_7_days`: Urgency points added when event is `<= 7` days away (default `20`).
     - `weight_deadline_30_days`: Urgency points added when event is `<= 30` days away (default `5`).
     - `weight_blocks_exam`: Urgency points added for exam/hall-ticket blocking categories (`fee_issue`, `attendance_issue`, `exam_issue`) (default `30`).
     - `weight_waiting_24h`: Urgency points added when a non-resolved ticket waits `> 24` hours (default `10`).
3. **Admin Workflow (Staff / Student Context):**
   - **Student:** Continues submitting tickets and FAQ/feedback ratings seamlessly; dynamic weight/threshold changes automatically govern student ticket urgency and outbreak linking.
   - **Staff:** Disabled staff accounts (`active = false`) are blocked at login (`Auth.gs`), and new/updated departments immediately appear in reassignment dropdowns.
   - **Admin:** Uses the 5 tabs in `AdminPanelPage.jsx`:
     1. **Analytics:** View 6 KPI summary cards, 4 Chart.js visualizations (`AnalyticsCharts.jsx`), and flagged low-rated (1–2 star) tickets.
     2. **All Tickets & Incidents:** Search/filter across every department's tickets (status, category, department, keyword), inspect any ticket, and view full open/resolved Incidents history.
     3. **Staff & Departments:** Create staff/admin accounts, disable/re-enable accounts, reset forgotten passwords (new salt + SHA-256 hash), and add/edit departments.
     4. **Calendar, Rules & FAQs:** Manage deadline calendar events (+ CSV import), ripple warning rules, and multilingual FAQs.
     5. **Settings & Demo:** Update `simulate_date`, outbreak threshold/window, and all 5 urgency scoring weights live, or trigger/reset the outbreak demo.
4. **Files, Sheet Tabs, and API Actions:**
   - Backend: `Analytics.gs`, `Admin.gs`, `Auth.gs` (`active` check & staff management), `UrgencyEngine.gs` (`getScoringWeights_`), `Setup.gs` (`Staff.active`, `weight_*` seed settings), `Main.gs`, `Tests.gs` (`runAnalyticsTests`)
   - Frontend: `client/package.json` (`chart.js`, `react-chartjs-2`), `client/src/api.js`, `client/src/components/AnalyticsCharts.jsx`, `client/src/pages/AdminPanelPage.jsx`
   - Sheet Tabs: `Tickets`, `Departments`, `Staff`, `Incidents`, `FaqStats`, `Feedback`, `Settings`
   - API Actions: `getAnalytics`, `listStaff`, `createStaff`, `toggleStaffActive`, `resetStaffPassword`, `listDepartments`, `createDepartment`, `updateDepartment`, `getSettings`, `updateSettings`
5. **How to test it:**
   - Run `runAnalyticsTests()` in Apps Script (or via Node harness) -> all 5 analytics & dynamic weight override cases pass.
   - Log in as Admin -> open **Analytics** tab -> confirm KPI cards and Chart.js charts reflect live Google Sheet data.
   - Open **Settings & Demo** -> change `weight_deadline_1_day` from `50` to `70` and save -> confirm open tickets near a 1-day deadline immediately recalculate higher urgency scores without editing code.
   - Open **Staff & Departments** -> create a test staff user, toggle it Disabled, try logging in as that user -> login fails with an inactive-account error; re-enable or reset password -> login succeeds.

---

## Changelog

- **Task 1:** Initialized `/client` (React + Vite + Tailwind), backend schema (`Config.gs`, `Db.gs`, `Setup.gs`, `appsscript.json`), `/docs`, 13-tab Google Sheets schema & demo seed data (no `Students` tab), and `README.md`.
- **Task 2:** Added `Main.gs` (`doGet`/`doPost` router & validation), `Auth.gs` (salted SHA-256 auth, `Sessions` + `CacheService`, `requireRole`, `seedDemoStaff`), React `api.js` (`text/plain`), in-memory + `sessionStorage` auth context, login UI, and role-protected views.
- **Task 3:** Added `studentValidation.js`, `studentSession` & `student.myTickets` (HMAC-signed scoped student tokens with no student DB lookup), `StudentEntryPage`, `StudentHomePage`, and header language switcher placeholder.
- **Task 4:** Added `Classifier.gs` (LLM via `UrlFetchApp` + English/Hindi/Odia/Telugu keyword & `LanguageApp` fallback), `Tickets.gs` (`createTicket`, `getMyTickets`, `getTicket`), `Tests.gs` (10 classification tests), and React "Report a problem" + confirmation card.
- **Task 5:** Added Staff Queue (8s polling, urgency sorting, filters), Staff Ticket Detail (quick-reply document/info requests, status updates, `reassignTicket` -> `CorrectionExamples`), Student Status Tracker timeline/progress bar, two-way `Messages`, and `Notifications` bell.
- **Task 6:** Added `Calendar.gs` (CRUD + CSV import + `getNextEvent`/`daysUntil`), `UrgencyEngine.gs`, `Triggers.gs` (daily trigger + `simulate_date`), global simulated-date banner, Admin Calendar/Simulate Date UI, and 6 urgency tests.
- **Task 7:** Added `RippleEngine.gs` (multi-rule category + calendar "may be at risk" warnings, Admin CRUD & live preview), highlighted warning cards across Student/Staff UI, daily trigger refresh, and 5 ripple tests.
- **Task 8:** Added `OutbreakDetector.gs` & `DemoTools.gs` (keyword-fingerprint clustering, 10-min trigger, auto-link known-issue notice, Staff **Incidents** tab + batch **Resolve all**, Admin demo/reset buttons, and 5 outbreak tests).
- **Task 9:** Added `Faq.gs` (cached FAQ search, `FaqStats` deflection tracking, live `CalendarEvents` quick info, Admin FAQ CRUD), pre-ticket deflection flow in React, quick buttons on Student Home, and 4 FAQ tests.
- **Task 10:** Added `Feedback.gs` (1–5 star rating, one per ticket, 1–2 star auto-reopen to `In Progress` + Staff/Admin notifications), Student feedback card, Staff feedback view, Admin low-rated list & department average ratings.
- **Task 11:** Added `Translate.gs` (AI + `LanguageApp.translate()` fallback with caching), `client/src/i18n/translations.js` (`en`/`hi`/`or`/`te` + session persistence), staff & student "Show original" toggles, localized replies/warnings/system messages, and 6 multilingual tests.
- **Task 12:** Added `Analytics.gs` (`getAnalytics`), `Admin.gs` (departments & live `Settings`), `Auth.gs` staff management (`active` flag, password reset), `UrgencyEngine.gs` live weight overrides, `AnalyticsCharts.jsx` (Chart.js), 5-tab `AdminPanelPage.jsx`, `runAnalyticsTests()` (5 tests), and Task 12 documentation.
- **Workflow Migration:** Removed external CLI sync workflow; moved to manual Apps Script editor workflow (`apps-script-files/`, `PASTE_ORDER.md`, container-bound `SpreadsheetApp.getActive()`, `appsscript.json` `oauthScopes`, kept Option A separate React frontend).
