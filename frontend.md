# Frontend Architecture & Complete UI Blueprint (`frontend.md`)

A complete technical specification of the **ResQampus** (Student Triage & Routing System) React frontend (`c:\Student\client`) — covering every screen, component, state flow, API call, validation rule, polling timer, multilingual translation mechanism, and Light/Dark theme token so you can understand or rebuild the entire UI step by step.

---

## 1. Tech Stack & Project Structure

- **Framework:** React `18.3.1` + Vite `6.0.0` (`@vitejs/plugin-react` `^4.3.4`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite` `^4.0.0`) + CSS custom properties in `src/index.css`
- **Charts:** `chart.js` (`^4.4.7`) + `react-chartjs-2` (`^5.3.0`)
- **Environment Variable:** `VITE_API_URL` in `client/.env` pointing to the deployed Google Apps Script Web App `/exec` URL.
- **No external router package:** Navigation uses React state (`activeTab`: `'student' | 'staff' | 'admin'`, plus inner sub-tabs and selected ticket IDs) inside `App.jsx` and page components, making deployment to any static host zero-config.

```text
client/
├── index.html                        # Mount root + zero-flash Theme pre-render script
├── package.json                      # React, Vite, Tailwind v4, Chart.js
├── vite.config.js                    # react() + tailwindcss() plugins
├── .env.example                      # VITE_API_URL template
└── src/
    ├── main.jsx                      # Renders <App />
    ├── App.jsx                       # Root shell, Navbar, NotificationBell, ThemeToggle, Lang Switcher, Tab Routing
    ├── index.css                     # Light Mode & Dark Mode CSS tokens + Tailwind @custom-variant dark
    ├── api.js                        # Single POST transport (Content-Type: text/plain) & all API methods
    ├── auth/
    │   └── AuthContext.jsx           # Staff/Admin token (memory + sessionStorage) & role helper
    ├── theme/
    │   └── ThemeContext.jsx          # Centralized Light/Dark state + localStorage persistence
    ├── config/
    │   └── studentValidation.js      # Editable Roll No & Registration No validation rules
    ├── i18n/
    │   └── translations.js           # Static Student UI translations (en, hi, or, te) & t()
    ├── components/
    │   ├── ProtectedRoute.jsx        # Role-gated wrapper for Staff & Admin views
    │   ├── NotificationBell.jsx      # 8-second polling unread notification dropdown
    │   ├── ThemeToggle.jsx           # Sun/Moon theme switch button in header
    │   ├── TicketBadges.jsx          # UrgencyBadge, StatusBadge, RippleWarningBox, MessageThread
    │   └── AnalyticsCharts.jsx       # 4 Chart.js Bar/Doughnut charts (Light & Dark aware)
    └── pages/
        ├── StudentEntryPage.jsx      # No-login entry (roll_no + registration_no only)
        ├── StudentHomePage.jsx       # Quick Info, FAQ Search, Problem Deflection, Live Tracker, Feedback
        ├── StaffLoginPage.jsx        # Staff/Admin email + password form
        ├── StaffPortalPage.jsx       # Staff Ticket Queue (8s poll) & Incidents tab (Resolve all)
        ├── StaffTicketDetail.jsx     # Staff detail, Original/English toggle, Quick Replies, Status & Reassign
        └── AdminPanelPage.jsx        # 5-tab Admin Console (Analytics, All Tickets, Staff/Depts, Rules/FAQs, Settings/Demo)
```

---

## 2. API Transport, Authentication & Privacy Rules (`api.js` & `AuthContext.jsx`)

### Single Router Transport (`src/api.js`)
- Every request calls `POST` to `VITE_API_URL` with:
  - **Header:** `'Content-Type': 'text/plain;charset=utf-8'` *(intentional so browsers skip CORS `OPTIONS` preflight, which Apps Script does not support)*.
  - **Body JSON:** `{ action, token, data }`.
  - **Expected Backend Envelope:** `{ ok: boolean, data: any, error: string | null }`.
- `callApi(action, data, tokenOverride)`:
  - Resolves `token` from `tokenOverride` if passed (e.g. `''` for public actions or `studentSession.token` for student actions), otherwise uses the in-memory Staff/Admin `inMemoryToken`.
  - Unwraps `payload.data` when `payload.ok === true`.
  - Throws `ApiError(message, { isUnauthorized, status })` on network error, non-2xx HTTP, invalid JSON, or `ok !== true`.
  - Automatically triggers `unauthorizedHandler` (which clears expired Staff/Admin sessions via `AuthContext`) when `error` matches `/^Unauthorized:/i` during staff calls.

### Privacy & Session Architecture (CRITICAL Design Constraint)
1. **Students — NO Login & NO Student Database:**
   - Students never register or log in. They only provide `roll_no` and `registration_no`.
   - `studentSession` returns `{ token, expires_at, student: { roll_no, registration_no } }` (2-hour HMAC-signed token stored in `sessionStorage` under `str_student_session_v1`).
   - Student tokens **never** overwrite the Staff/Admin `inMemoryToken`; student API calls pass `studentToken` explicitly via `tokenOverride`.
2. **Staff & Admin (`src/auth/AuthContext.jsx`):**
   - Stores `{ token, expires_at, user: { email, role, department_id } }` in React state + `inMemoryToken` + `sessionStorage` key `str_staff_session_v1` (never `localStorage`, so closing the tab clears staff credentials while refreshing preserves them if unexpired).
   - Roles: `STAFF` (department-scoped, or all departments when `department_id === 'ALL'`) and `ADMIN` (full access).
   - Demo credentials shown in UI:
     - **Staff:** `staff@gmail.com` / `staff123` (or department-specific `accounts@college.edu`, etc.)
     - **Admin Console:** `admin@gmail.com` / `admin123`

---

## 3. Centralized Light & Dark Mode Design System

### Theme Management (`src/theme/ThemeContext.jsx`, `index.html`, `src/components/ThemeToggle.jsx`)
- **Zero-Flash Script (`index.html` `<head>`):** Reads `localStorage.getItem('str_theme_v1')` synchronously before React mounts and adds `.dark` to `<html>` if `'dark'` (defaults to `'light'` on first visit).
- **`ThemeProvider` (`ThemeContext.jsx`):**
  - Exposes `{ theme: 'light' | 'dark', isDark: boolean, setTheme, toggleTheme }`.
  - Toggles `html.dark` and `data-theme="light" | "dark"`, persisting to `localStorage` (`str_theme_v1`).
- **Header Toggle (`ThemeToggle.jsx`):**
  - Renders a Sun icon (`Light Mode`) or Moon icon (`Dark Mode`, `#FC4A0A`) in the top navbar with responsive label, `aria-label`, `aria-pressed`, and tooltip `title`.

### Color Palettes (`src/index.css`)
- **Tailwind v4 Config:** `@custom-variant dark (&:where(.dark, .dark *));`
- **Light Mode (Default):**
  - Core Backgrounds & Surfaces: `--bg-primary: #FFF3E2`, `--bg-card: #FFFFFF`, `--bg-elevated: #FFFCF7`, `--bg-subtle: #FFF9F0`, `--bg-header: rgba(255, 252, 247, 0.95)`, `--bg-hover: #FFF9F0`, `--bg-active-tab: #FFFFFF`, `--bg-input: #FFFCF7`
  - Accents: `--accent: #FBAB57`, `--accent-hover: #F39B3E`, `--accent-secondary: #FEC674`, `--accent-soft: rgba(251, 171, 87, 0.22)`, `--text-on-accent: #222222`, `--text-accent-strong: #8C5A08`
  - Typography & Borders: `--text-primary: #222222`, `--text-secondary: #555555`, `--text-muted: #777777`, `--border-color: #EFE3D0`, `--border-subtle: #F5EBDC`
  - Semantic Status, Ripple, Tracker & Charts: `--status-success: #72A88B`, `--status-warning: #E6A23C`, `--status-danger: #D9534F`, `--ripple-bg: #FFF9EC`, `--tracker-upcoming-bg: #FAFAFA`, `--chart-grid: #F0E6D6`, `--chart-tick: #555555`
- **Dark Mode (`html.dark` — Preserved):**
  - Main Background (`--color-dark`): `#222222`
  - Primary Accent & Primary Buttons (`--color-primary`, `.btn-primary`): `#FC4A0A` (dark text `#222222`, hover `#FF642B`)
  - Hero / Alert Strip (`.hero`): `#FC4A0A` background, `#FFFFFF` text
  - Elevated Cards (`.card`): `#2B2B2B` (nested surfaces `#333333`, hover rows `#383838`, borders `#3F3F3F`–`#525252`)
  - Light Surface Override (`.card-light`): `#FFFFFF` background, `#222222` text
  - Dark Inputs (`input`, `select`, `textarea`): `#1A1A1A` background, `#4A4A4A` border, `#FFFFFF` text, focus ring `#FC4A0A`
  - Calibrated Dark Semantic Badges: translucent dark tints for `Critical` (red), `High` (orange), `Medium` (amber), `Assigned` (sky), `In Progress` (indigo/orange), `Resolved` (emerald).

---

## 4. App Shell, Navigation & Polling (`src/App.jsx` & `NotificationBell.jsx`)

1. **Header Bar:**
   - App title (`t(uiLang, 'appTitle')`) + subtitle showing either `"No Student Login · No Student Database"` or `"Staff signed in: <email> (<role>)"`.
   - **Notification Bell (`NotificationBell.jsx`):**
     - Visible whenever either `studentSession.token` (on Student tab) or `staffToken` (on Staff/Admin tabs) is active.
     - Polls `getNotifications` every **8 seconds (`8000ms`)**.
     - Shows red badge with unread count (`9+` if > 9), dropdown list (max 30 items), **"Mark all read"** (`markNotificationsRead([])`), and clicking any notification marks it read and jumps directly to that ticket in Student Tracker or Staff Detail.
   - **Theme Toggle (`ThemeToggle.jsx`):** Switches Light/Dark immediately.
   - **Language Switcher (`<select>`):** Options `English (en)`, `हिन्दी (hi)`, `ଓଡ଼ିଆ (or)`, `తెలుగు (te)` stored in `sessionStorage` (`str_student_lang_v1`). Applies to the Student Desk UI (`uiLang = activeTab === 'student' ? language : 'en'`).
   - **3 Navigation Tabs:** `Student Desk` (`student`), `Staff Queue` (`staff`), `Admin Console` (`admin`).
2. **Global Simulated Date Banner:**
   - Polls `getSystemStatus()` every **15 seconds (`15000ms`)**.
   - Whenever `systemStatus.is_simulated === true`, renders a full-width top banner: `"Simulated date active: YYYY-MM-DD (calendar deadlines and ticket urgency use this date)"`.

---

## 5. Complete Screen-by-Screen UI Specifications & Workflows

### Screen 1: Student Entry (`src/pages/StudentEntryPage.jsx`)
- **Shown when:** `activeTab === 'student'` and no valid `studentSession` exists in state/`sessionStorage`.
- **UI Elements:**
  - Badge: `No Login · No Student Database`
  - Inputs: **Roll Number** (`rollNo`) and **Registration Number** (`registrationNo`) with live helper hints showing min/max length & allowed characters.
  - Submit button: **Continue to Student Home**.
- **Validation (`src/config/studentValidation.js`):**
  - `rollNo`: required, trimmed, uppercased, 3–24 chars matching `/^[A-Za-z0-9-]+$/`.
  - `registrationNo`: required, trimmed, uppercased, 4–28 chars matching `/^[A-Za-z0-9/-]+$/`.
- **Workflow:** Validates client-side -> calls `api.studentSession(roll_no, registration_no)` -> saves `{ token, expires_at, student }` to `sessionStorage` (`str_student_session_v1`) -> transitions to `StudentHomePage`.

---

### Screen 2: Student Home, Self-Service FAQ & Live Tracker (`src/pages/StudentHomePage.jsx`)

Contains **5 coordinated sections/views**:

#### A. Identity Strip & Action Cards
- Shows active `roll_no`, `registration_no`, session expiry time, and **Change Roll / Reg No** button (`onChangeIds()`).
- Two large selector cards:
  1. **Report a problem** (`activePanel = 'report'`)
  2. **Track my tickets** (`activePanel = 'track'`, triggers `getMyTickets(token, language)`)

#### B. Quick Answers & Home FAQ Search (Always accessible at bottom of Student Home)
- **3 Quick Buttons (`getStudentQuickInfo`):**
  - **Download bonafide:** Displays bonafide instructions + upcoming document deadline from `CalendarEvents`.
  - **Exam dates:** Lists upcoming exam / hall ticket dates with `days_until`.
  - **Fee deadline:** Displays next fee deadline event & countdown.
- **FAQ Search Box (`searchFaq(query, language)`):**
  - Queries backend (min 2 chars), shows top 3 matching FAQs with category pill, `"Did this help?"` (`Yes` / `No, report problem`) calling `recordFaqFeedback`.
  - Clicking **No, report problem** or **"Report this as a ticket ->"** prefills the problem textarea and opens `Report a problem`.

#### C. Report a Problem + Pre-Ticket FAQ Deflection + Confirmation Card
1. **Input View:**
   - 7 **Quick Category Starter Pills** (`Fee Payment`, `Hall Ticket / Exam`, `Attendance`, `Bonafide / Document`, `Hostel / Mess`, `Portal / Wi-Fi`, `Course / Academic`) that prefill `problemText`.
   - Problem `<textarea>` (min 5 chars, max 2000 chars displayed live).
2. **Deflection Step (Automatic BEFORE Ticket Creation):**
   - Submitting runs `api.searchFaq(trimmed, language)` first (non-blocking if FAQ call fails).
   - If `matches.length > 0`, intercepts creation and displays **"Before creating a ticket, did any of these help?"** with the top 3 FAQs and 3 actions:
     - **Yes, this solved my issue** -> logs `recordFaqFeedback({ ..., helped: true })`, skips ticket creation, shows deflection confirmation (`Ask Another Question`).
     - **No, continue & create ticket** -> logs `recordFaqFeedback({ ..., helped: false })` and submits `createTicket(token, text, language)`.
     - **Edit My Text** -> returns to textarea with text intact.
3. **Confirmation Card:**
   - Shows `StatusBadge` (`Received`), `UrgencyBadge` (`level` + `score`), `ticket_id` (`TKT-XXXXXX`), routed `department`, `expected_response_time`, `category`, `classification_source` (`AI` vs `Keyword fallback`), `urgency_reason`, `summary`.
   - Renders `RippleWarningBox` (with `"may be at risk"` phrasing and **Show original** toggle when translated).
   - If auto-linked to an open outage (`known_outbreak_notice`), displays an alert banner (`"We already know about this. Our <dept> team is working on it."` + **Show original** toggle).
   - Action buttons: **Open Live Tracker** and **Report Another Problem**.

#### D. Track My Tickets & Live Ticket Detail (8-second polling)
- **Ticket List:** Lists only tickets matching student token's `roll_no + registration_no` (`getMyTickets`), showing `ticket_id`, `StatusBadge`, `UrgencyBadge`, `department`, `summary || text`, and `expected_response_time`.
- **Single Ticket Detail (`getTicket(token, ticket_id, language)`):**
  - Automatically polls every **8 seconds (`8000ms`)** when `activePanel === 'track'`.
  - Displays header badges, department + expected response time, localized/original problem text, `RippleWarningBox`, known-outbreak notice, and **StatusTimeline** (`Received` -> `Assigned` -> `In Progress` -> `Resolved` with computed `%` progress bar & timestamps from `status_history`).
  - **Feedback Card (appears when `status === 'Resolved'` or feedback already exists):**
    - One submission per ticket (`submitFeedback`).
    - Star selector (`1 ★` to `5 ★`) + optional comment.
    - If rating is **1 or 2 stars**, backend automatically reopens ticket to `In Progress`, appends system update, and notifies Staff & Admin (UI updates to show amber reopen message).
    - Once submitted, renders read-only star summary.
  - **Conversation Thread (`MessageThread` in `TicketBadges.jsx`) + Reply Form (`addMessage`):**
    - Displays `SYSTEM` updates and two-way student/staff messages.
    - Translated staff/system replies show a **Show original / Hide original** toggle (`original_body`).

---

### Screen 3: Staff Portal (`StaffLoginPage.jsx`, `ProtectedRoute.jsx`, `StaffPortalPage.jsx`, `StaffTicketDetail.jsx`)

#### A. Login & Role Guard
- `ProtectedRoute` renders `StaffLoginPage` when unauthenticated, or a **403 · Forbidden** panel if a `STAFF` user opens **Admin Console**.
- `StaffLoginPage` calls `auth.login(email, password)`, stores session via `AuthContext`, and displays demo credentials (`staff@gmail.com / staff123`, `admin@gmail.com / admin123`).

#### B. Staff Portal — 2 Sub-tabs (`StaffPortalPage.jsx`, 8-second polling)
- **Header:** Role + department badge (`All Departments` if `ADMIN` or `department_id === 'ALL'`), `"Sorted by urgency score (highest first) · Polling every 8s"`, **Refresh Now**, and **Sign Out**.
- **Sub-tab 1: Ticket Queue (`getStaffQueue`)**
  - Filters: search (`ticket_id`, `roll_no`, text), status (`open` default, `all`, `Received`, `Assigned`, `In Progress`, `Resolved`), category (8 categories), and department dropdown (shown for `ADMIN` or `department_id === 'ALL'`).
  - Each ticket card shows: `ticket_id`, `UrgencyBadge` (`level` + `score`), `StatusBadge`, `department`, `category`, `incident_id` badge (if linked), original language badge (`if !== 'en'`), `summary || english_text || text`, `roll_no`, `registration_no`, `urgency_reason`, `deadline_countdown`, and compact `RippleWarningBox`. Clicking opens `StaffTicketDetail`.
- **Sub-tab 2: Incidents (`listIncidents`)**
  - Badge displays open incident count.
  - Card per incident showing `incident_id`, status (`Open`/`Resolved`), title, `UrgencyBadge`, linked ticket count badge, `department`, `category`, first/last seen timestamps, up to 3 `sample_messages`, optional custom resolution message input, and green **Resolve all** button (`resolveIncident`, which resolves the incident + every linked ticket in batch and notifies students).

#### C. Staff Ticket Detail (`StaffTicketDetail.jsx`, 8-second polling)
- Back button (`<- Back to Queue`) + Refresh.
- **Metadata & Translations Panel:**
  - Shows `ticket_id`, `StatusBadge`, `UrgencyBadge`, `category`, department name, `roll_no`, `registration_no`, `original_language`.
  - **English Text (Staff View)** with **Show original (`<lang>`)** toggle revealing `ticket.text`.
  - **AI / Triage Summary** box.
  - **Student Feedback box** (if rated; turns red with `"Low Rating · Ticket Reopened"` badge when `rating <= 2`).
  - Two-column **Ripple Risk Warning** + **Urgency & Deadline Countdown** cards.
- **Action Forms:**
  1. **Update Status (`updateStatus`):** Dropdown (`Received`, `Assigned`, `In Progress`, `Resolved`) + optional note -> logs status history & notifies student.
  2. **Reassign Department (`reassignTicket`):** Department selector + Category selector -> moves ticket and appends a row to `CorrectionExamples` for future LLM few-shot hints.
- **Conversation Thread + Quick Replies (`replyToTicket`):**
  - 3 one-click template pills populating `replyText`:
    - **Request Document**
    - **Request More Info**
    - **Working on It**
  - Replies sent in English are automatically translated into the student's `original_language` when served to the student tracker.

---

### Screen 4: Admin Console (`AdminPanelPage.jsx` & `AnalyticsCharts.jsx`)

Protected by `allowedRoles={['ADMIN']}`. Loads all admin datasets in parallel via `Promise.all` (`getAnalytics`, `getLowRatedTickets`, `getStaffQueue({ status: 'all' })`, `listIncidents`, `listStaff`, `listDepartments`, `listCalendarEvents`, `listRippleRules`, `listFaqs`, `getSettings`, `getSystemStatus`).

Organized into **5 Sub-tabs**:

1. **Analytics (`Analytics`):**
   - **6 KPI Summary Cards:** Total Tickets (open/resolved subtext), Avg Resolution (`hours`), Open vs Resolved ratio, Incidents (open/resolved subtext), FAQ Deflection (`%` + helped/total ratio), Avg Feedback (`★` + rating count).
   - **4 Interactive Charts (`AnalyticsCharts.jsx`):**
     1. Tickets per Category (`Bar`)
     2. Tickets per Department — Open vs Resolved (`Stacked Bar`)
     3. Urgency Level Distribution (`Doughnut`)
     4. Average Feedback Score per Department (`Bar`, y-axis `0–5`)
   - **Low-Rated Tickets (1–2 Stars) (`getLowRatedTickets`):** Flagged ticket list with `ticket_id`, star rating, department, status, and student comment.

2. **All Tickets & Incidents (`All Tickets & Incidents`):**
   - **All Tickets Overview:** Client-side instant filtering across all departments by keyword search, department, category, and status (`all`, `open`, or specific status).
   - **Incidents History:** Full chronological log of open & resolved outbreak incidents with linked ticket counts and resolution timestamps.

3. **Staff & Departments (`Staff & Departments`):**
   - **Staff Accounts:** Add staff/admin form (`email`, `password`, `role: STAFF|ADMIN`, `department_id`), table/cards showing active status, **Enable / Disable** (`toggleStaffActive`, backend prevents self-disable), and **Reset Password** (`resetStaffPassword` with inline new-password input).
   - **Departments:** Add/Edit department (`department_id`, `name`, `description`, `categories`, `sla_hours`, `active`) calling `createDepartment` / `updateDepartment`.

4. **Calendar, Rules & FAQs (`Calendar, Rules & FAQs`):**
   - **Calendar Events CRUD + CSV Import:** Form (`title`, `date`, `end_date`, `category`, `blocks_exam_or_hall_ticket`, `description`) calling `createCalendarEvent` / `updateCalendarEvent`, delete button (`deleteCalendarEvent`), **Paste CSV Import** (`importCalendarCsv`), and manual **Recalculate Urgency** trigger (`recalculateUrgency`).
   - **Ripple Risk Rules CRUD + Live Preview:** Form (`category`, `linked_event_category`, `event_type`, `days_before_threshold`, `warning_text` supporting `{department}`, `{date}`, `{event}`, `{days}`, `active`) with **Preview Warning** (`previewRippleWarning`), list with **Enable / Disable** toggle (`toggleRippleRule`), and **Edit**.
   - **FAQ Knowledge Base CRUD:** Multilingual FAQ form (`category`, `language: en|hi|or|te`, `question`, `answer`, `keywords`, `active`), calling `createFaq` / `updateFaq` / `deleteFaq`.

5. **Settings & Demo (`Settings & Demo`):**
   - **System Settings (`updateSettings`):** Live form updating `simulate_date` (date picker + Clear button), `outbreak_threshold`, `outbreak_window_minutes`, and all 5 urgency scoring weights (`weight_deadline_1_day`, `weight_deadline_7_days`, `weight_deadline_30_days`, `weight_blocks_exam`, `weight_waiting_24h`). Saving immediately clears backend caches, refreshes the global `systemStatus` banner, and re-scores open tickets & outbreaks without editing code.
   - **Outbreak Detector Demo:** Configurable count (default `35`) & sample issue text + **Run outbreak demo** (`runOutbreakDemo`) and **Reset demo data** (`resetOutbreakDemo`, removes synthetic `DEMO-` tickets and demo incidents).

---

## 6. Storage Keys, Polling Intervals & Shared Components Reference

| Item | Value / Key | Scope & Purpose |
| :--- | :--- | :--- |
| Staff Session | `sessionStorage['str_staff_session_v1']` | Stores `{ token, expires_at, user }`; cleared on logout, expiry, or `Unauthorized:` error |
| Student Session | `sessionStorage['str_student_session_v1']` | Stores `{ token, expires_at, student: { roll_no, registration_no } }` |
| UI Language | `sessionStorage['str_student_lang_v1']` | Persists `'en' | 'hi' | 'or' | 'te'` across refreshes in the active tab |
| Theme Preference | `localStorage['str_theme_v1']` | Persists `'light' | 'dark'` across sessions; read in `index.html` pre-render |
| Student Tracker Poll | `8000ms` | Polls `getMyTickets` or `getTicket` when `activePanel === 'track'` |
| Staff Queue / Detail Poll | `8000ms` | Polls `getStaffQueue` + `listIncidents` in `StaffPortalPage`, or `getTicket` in `StaffTicketDetail` |
| Notification Bell Poll | `8000ms` | Polls `getNotifications` whenever `bellToken` is non-empty |
| System Status Poll | `15000ms` | Polls `getSystemStatus` in `App.jsx` to keep `Simulated date active` banner synced |

### Shared Reusable UI Primitives (`src/components/TicketBadges.jsx`)
- `UrgencyBadge({ level, score })`: Renders `Critical`, `High`, `Medium`, or `Low` pill (plus optional numeric score).
- `StatusBadge({ status })`: Renders `Received`, `Assigned`, `In Progress`, or `Resolved` pill.
- `RippleWarningBox({ warning, originalWarning, title, language, compact })`: Amber warning box with alert triangle SVG, multi-line warning split, and **Show original / Hide original** toggle when `originalWarning !== warning`.
- `MessageThread({ messages, viewerRole, language })`: Renders chronological `SYSTEM`, `STUDENT`, and `STAFF`/`ADMIN` messages with student-side **Show original** toggle whenever `is_translated && original_body !== body`.

---

## 7. Quick Checklist for Building/Customizing This Frontend

1. Keep `POST` requests as `Content-Type: text/plain;charset=utf-8` with JSON body `{ action, token, data }`.
2. Never add student profile fields or signup/login on the Student side — pass only `roll_no` and `registration_no` to `studentSession`.
3. Always run `searchFaq` before `createTicket` on problem submission so common queries can deflect cleanly into `FaqStats`.
4. Maintain `sessionStorage` for staff/student auth tokens and `localStorage` + `<head>` pre-render script for theme persistence.
5. Keep all `studentValidation.js` pattern/length limits aligned with `CONFIG.STUDENT_ID_RULES` in `apps-script-files/Config.gs`, and keep `SUPPORTED_LANGUAGES` keys in `translations.js` aligned with `Translate.gs`.
