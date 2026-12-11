# Heuristic Evaluation Report (HCI Laboratory Activity 6)

> **Evaluation Scope Note:** This evaluation was conducted as a **read-only code and component inspection** across the FixIT React frontend (`frontend/src/`) and Express/MySQL backend (`backend/src/`). Live Chrome browser automation could not be connected because Chrome remote debugging (`DevToolsActivePort`) was not enabled; live-browser-only runtime checks are documented under **Not Tested / Not Available** below. No project files, configurations, packages, or database records were modified.

---

## A. Student and System Information

- **Name of Evaluator:** [to be filled by student]
- **Year and Section:** [to be filled by student]
- **Capstone Project Title:** FixIT: Facility Issue eXpress and Integrated Tracking System
- **Name of Developer/Group:** [to be filled by student]
- **Date of Evaluation:** November 23, 2026

---

## B. Detailed Heuristic Evaluation Checklist

**Severity Rating Scale:**  
`0` = No Problem | `1–1.99` = Low (minor visual/design issue) | `2–2.99` = Mild (small inconvenience, task still completable) | `3–3.99` = High (affects experience/efficiency/task completion) | `4` = Very High (prevents completing an important task)

### H1: Visibility of System Status

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 1.1 | Feedback after users perform an action | 1 | `Toast.jsx` provides live `role="status"` / `role="alert"` notifications after server writes, and `JobRequests.jsx` / `WorkQueue.jsx` display inline status banners plus a 6-step workflow progress stepper. Minor gap: adding offices/departments in `UserManagement.jsx` provides minimal inline visual highlight on the newly added item. |
| 1.2 | Loading indicators when processing | 1 | `Spinner.jsx`, `DashboardSkeleton`, `TableSkeleton` (`DataTable.jsx`), and button `busy`/`saving` states (`LoginPage.jsx`, `JobRequestFormOverlay.jsx`, `JobRequests.jsx`, `FacultyStaffPortal.jsx`) show active processing. Minor gap: per-row actions like `toggleUserStatus` in `UserManagement.jsx` lack an inline row-level loading spinner while awaiting the server response. |
| 1.3 | Confirmation messages after successful transactions | 0 | Clear confirmation toasts and inline banners appear after request creation, verification, endorsement, work-order dispatch, archiving/restoring (with Undo), and password resets (`DataContext.jsx`, `JobRequests.jsx`, `WorkQueue.jsx`). |
| 1.4 | Informs users when an operation is unsuccessful | 1 | `api.js` surfaces structured server error messages, `Toast.jsx` renders error alerts, and `JobRequests.jsx` keeps the review modal open with `decisionError` on failure. Minor gap: `deleteNotification` and `clearAllNotifications` in `DataContext.jsx` catch and suppress API failures silently (`/* best-effort */`) while still displaying a success-style info toast. |
| 1.5 | Clearly indicates current page, module, or activity | 0 | `Sidebar.jsx` highlights the active route, `PageHeader.jsx` displays page titles and subtitles, status tabs show live counts, and the `JobRequests.jsx` modal renders a 6-step institutional progress stepper (`Submitted → PDAS Review → For Verification → Final Approval → Work Order → Completed`). |

### H2: Match Between System and Real World

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 2.1 | Familiar words and terminology | 1 | Uses authentic ISAT U Dumangas campus terminology (`QF-PDAS-DC-01`, `Immediate Supervisor`, `Campus Administrator`, `For Verification`, `Client Satisfaction Measurement`). Minor inconsistency: `frontend/index.html` expands PDAS as *"Physical Facilities & Development Services (PDAS)"*, whereas `LoginPage.jsx` and `autoSetup.js` use *"Planning, Development, and Auxiliary Services"*. |
| 2.2 | Labels and menu names clearly describe functions | 1 | Navigation menus across all six roles use descriptive names (`Job Requests`, `Preventive Calendar`, `Personnel Directory`, `Work Queue`, `Archives`). Minor inconsistency: `maintenanceNavigation.js` labels messaging `Team Messages`, while all other roles label it `Messages`; `OfficialDocuments.jsx` exposes form codes (`QF-HRM-15`) without plain-language tooltips. |
| 2.3 | Icons represent recognizable actions/functions | 0 | Uses consistent `lucide-react` icons (`Wrench`, `Printer`, `Archive`, `RotateCcw`, `Lock`, `Eye`, `Bell`, `Calendar`, `QrCode`) paired with descriptive text labels across menus, cards, and modals. |
| 2.4 | Information in a logical order based on actual user activities | 1 | `JobRequestFormOverlay.jsx` follows the natural filing sequence (Location/QR → Category & Scope → Review & Submit), and `JobRequests.jsx` follows the real endorsement chain. Minor gap: `UserManagement.jsx` places the secondary "Offices and Departments" card above the primary "Active Campus Personnel" directory table. |
| 2.5 | Date, time, measurements, and formats appropriate to intended users | 1 | Uses local Manila calendar dates (`localTodayISO()`), 12-hour AM/PM time formatting (`JobRequests.jsx`, `WorkOrderCard.jsx`), and `8:00 AM – 5:00 PM` campus office hours. Minor inconsistency: `UserManagement.jsx` formats submission dates via locale-dependent `toLocaleDateString()` while other tables display `YYYY-MM-DD`. |

### H3: User Control and Freedom

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 3.1 | Users can return to the previous page/screen | 0 | `Modal.jsx` provides an explicit `Back` button (`onBack`), `Escape` key dismissal, backdrop click close, and focus restoration; multi-step intake (`JobRequestFormOverlay.jsx`) supports stepping backward between Form and Review views. |
| 3.2 | Users can cancel an operation before completing it | 1 | Modals and confirmation dialogs provide `Cancel` / `Close` buttons, and `JobRequestFormOverlay.jsx` uses `useOfflineAutoSave` for drafts. Minor gap: closing edit modals in `UserManagement.jsx` or `SettingsPage.jsx` with unsaved changes does not warn the user before discarding unsaved edits. |
| 3.3 | Logout or exit option provided | 0 | Sign Out is consistently accessible in the navigation shell (`Sidebar.jsx`), revoking the server-side JWT via `apiLogout` (`AuthContext.jsx`) and clearing session storage cleanly. |
| 3.4 | Users can edit/update information when permitted | 1 | Requesters can revise `Returned` tickets, users can update their profile and photo in `SettingsPage.jsx`, and Super Admins can edit personnel accounts in `UserManagement.jsx`. Minor gap: requesters cannot edit a newly submitted `Pending` ticket before a supervisor acts unless it is explicitly returned for revision. |
| 3.5 | Confirmation before irreversible actions | 1 | `ConfirmDialog.jsx` guards ticket archiving, account archiving, and request submission, and `DataContext.jsx` + `Toast.jsx` provide 10-second server-backed **Undo** buttons for archives and account status toggles. Minor gap: `clearAllNotifications` permanently deletes notifications without Undo, and four template/message dialogs still use native browser `window.confirm()`. |

### H4: Consistency and Standards

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 4.1 | Consistent colors and visual styles | 1 | `index.css` defines centralized CSS tokens (`--bg-card`, `--bg-sunken`, `--status-*`, `--urgency-*`) verified by automated palette tests. Minor gap: some components still mix inline hex colors with CSS tokens, and the dark glassmorphic `LoginPage.jsx` contrasts sharply with the light interior workspace. |
| 4.2 | Buttons with similar functions have consistent designs and labels | 2 | Confirmation flows are inconsistent: `JobRequests.jsx` and `NotificationsCenter.jsx` use the styled `<ConfirmDialog>`, whereas `CommunicationBox.jsx` (line 480), `OfficialDocuments.jsx` (lines 189, 205), and `LiveDocumentCanvasEditor.jsx` (line 106) still use raw browser `window.confirm()`. |
| 4.3 | Navigation menus positioned consistently across pages | 0 | All authenticated roles share the same left `Sidebar` and `TopNavbar` shell (`App.jsx`), keeping navigation, search, notifications, and profile controls in predictable positions. |
| 4.4 | Fonts, headings, spacing, and alignments follow a consistent format | 1 | Shared Google Fonts typography, `PageHeader.jsx`, and global `.content-card` / `.data-table` classes keep structure consistent. Minor gap: extensive inline `style={{ ... }}` blocks in large views (`JobRequests.jsx`, `UserManagement.jsx`, `SettingsPage.jsx`) introduce slight padding and border-radius drift. |
| 4.5 | Follows commonly accepted interface and interaction conventions | 1 | Implements focus-trapped accessible modals (`Modal.jsx`), `Escape` to close, `Ctrl+K` global search, read-only locked tracking numbers, pagination, and Gmail-style Undo toasts. Minor gap: `adminNavigation.js` and `superAdminNavigation.js` define `fallbackBadge: 1` on `Messages`, which can display a misleading `1` badge when unread count is unavailable. |

### H5: Error Prevention

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 5.1 | Required fields clearly identified | 1 | Required inputs are marked with `*` in `JobRequestFormOverlay.jsx`, `JobRequests.jsx`, and `UserManagement.jsx`. Minor gap: forms do not include a consistent `"* Required field"` legend at the top, and optional fields are inconsistently labeled. |
| 5.2 | Validates inputs before saving/submitting | 1 | `JobRequestFormOverlay.jsx` validates supervisor assignment, location, category, urgency, scope description, and photo type/size before advancing; `JobRequests.jsx` validates schedule start/end times and technician conflicts. Minor gap: `UserManagement.jsx` edit modal and `SettingsPage.jsx` rely primarily on native HTML5 `required` attributes rather than unified inline validation summaries. |
| 5.3 | Appropriate input formats or restrictions provided | 0 | Uses `date`/`time` pickers, `LimitedTextArea` (500-word limit mirrored on server), client-side image downscaling + 8 MB file limit, cascading Building/Floor/Room selects, and non-editable system-assigned tracking numbers. |
| 5.4 | Prevents accidental duplicate submissions/records | 0 | Disables buttons during in-flight requests (`busy`/`saving`), enforces a unique `idempotency_key` on `job_requests`, enforces unique `official_tracking_no`, blocks overlapping technician bookings, and rejects duplicate user emails. |
| 5.5 | Asks for confirmation before deleting/modifying important records | 1 | `ConfirmDialog.jsx` guards archiving and request submission. Minor gap: clicking `Deactivate` / `Activate` (`toggleUserStatus`) in `UserManagement.jsx` modifies account access immediately on a single click without a pre-action confirmation dialog (relying on post-action Undo). |

### H6: Recognition Rather Than Recall

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 6.1 | Navigation options visible and easy to locate | 0 | Role-scoped sidebar menus keep all permitted modules visible with grouped sections, recognizable icons, and live badge counters. |
| 6.2 | Input fields have appropriate labels or instructions | 1 | Inputs include clear labels and realistic placeholders (e.g., `"Enter your registered email address"`, `"e.g. Office of the Registrar"`). Minor gap: the `8:00 AM – 5:00 PM` office-hours restriction is checked on submit in `JobRequestFormOverlay.jsx`; surfacing a more prominent upfront banner before filling fields after hours would prevent wasted effort. |
| 6.3 | Displays relevant information needed to complete tasks | 0 | `JobRequests.jsx` Split View shows the Request Summary, 6-step progress stepper, technician workload/conflict badges, and Official Form (`QF-PDAS-DC-01`) side-by-side; `WorkOrderCard.jsx` surfaces location, requester, contact, schedule, and verification status together. |
| 6.4 | Users can recognize available actions without memorizing commands | 0 | `stageFor()` in `JobRequests.jsx` exposes only valid workflow actions for the ticket's current stage, with disabled-button tooltips explaining prerequisites (e.g., requiring Maintenance verification before Campus Admin endorsement). |
| 6.5 | Understandable visual indicators for important functions | 1 | Color-coded `StatusBadge` and `UrgencyBadge` combine icons with text, read-only tracking numbers carry a `Lock` icon, and verified requests show green `✓` banners. Minor gap: technician availability pills (`Busy` vs `Off Duty`) in `UserManagement.jsx` lack tooltips explaining how they affect dispatch eligibility. |

### H7: Flexibility and Efficiency of Use

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 7.1 | Common tasks completed without unnecessary steps | 1 | QR code scanning auto-fills campus locations, requester/office/date fields auto-populate from profile, and Undo buttons reverse accidental archives in one click. Minor gap: `UserManagement.jsx` requires scrolling past "Offices and Departments" to reach the personnel list, and every routine ticket must pass through the pre-endorsement `For Verification` round-trip. |
| 7.2 | Search or filtering when needed | 0 | Global top-navbar search (`ticketSearch`) works across views, paired with status segmentation tabs, category/urgency filters, sorting, and Maintenance saved queue views (`Assigned`, `For Verification`, `In Progress`, `Completed`). |
| 7.3 | Frequently used functions easy to access | 1 | Primary actions (`New Request`, `Review & Assign`, `Inspect & Verify Request`, `Print / Save PDF`) are directly accessible without deep menus. Minor gap: keyboard shortcuts are limited to `Escape` and `Ctrl+K`, and there are no bulk-select actions for archiving multiple completed requests or notifications. |
| 7.4 | Efficient data entry and information retrieval | 1 | Cascading location dropdowns, QR scan auto-fill, offline draft auto-save, pagination, and CSV export speed up daily use. Minor gap: `vite build` reports a `~911 kB` main JS bundle chunk, which can slow initial page load on slower campus mobile connections. |
| 7.5 | Supports users with different levels of computer experience | 2 | Guided steppers and auto-filled fields help novices, while Split View and global search help experienced staff. However, the lack of in-app onboarding/help tooltips and dense multi-tab admin screens (`JobRequests.jsx` has 10 status tabs) can be intimidating for less computer-literate users. |

### H8: Aesthetic and Minimalist Design

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 8.1 | Information presented in an organized manner | 1 | Clean card layouts, structured 2-column Request Summary in `JobRequests.jsx`, and role-separated workspaces organize data well. Minor gap: `SettingsPage.jsx` (~1,500+ lines) and `UserManagement.jsx` (~1,550+ lines) place many distinct controls onto single long scrolling views. |
| 8.2 | Avoids unnecessary text, graphics, and interface elements | 1 | Duplicate in-page search bars and redundant tracking-number badges were removed from core views. Minor gap: `JobRequests.jsx` renders 10 horizontal status filter pills, which can wrap into multiple visually dense rows on smaller laptop screens. |
| 8.3 | Text is readable with appropriate size and contrast | 1 | Core prose uses 13–14.5px typography with strong navy/slate contrast on light cards. Minor gap: several secondary controls use `10px–11px` text (e.g., `UserManagement.jsx` `Supervisor` button at `10px` and tab badges at `10px`), reducing readability on mobile devices. |
| 8.4 | Arrangement of elements makes important information easy to identify | 1 | KPI summary cards, prominent status badges, and sticky Split View keep priority information visible. Minor gap: placing "Offices and Departments" above "Active Campus Personnel" in `UserManagement.jsx` puts a rarely used setup panel ahead of the primary directory. |
| 8.5 | Colors, images, and visual elements support the purpose of the system | 0 | Cohesive ISAT U Dumangas navy/gold institutional branding, official `QF-PDAS-DC-01` document preview, scannable QR verification codes, and clear semantic status colors. |

### H9: Help Users Recognize, Diagnose, and Recover from Errors

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 9.1 | Error messages clearly explain what went wrong | 1 | Server and client errors explain concrete causes (e.g., technician conflict message names the conflicting ticket and time slot, and verification gate explains why endorsement is blocked). Minor gap: some catch blocks in `DataContext.jsx` fall back to generic text like `'request failed.'` when network errors occur. |
| 9.2 | Error messages use understandable language instead of technical codes alone | 0 | User-facing error responses use plain English with no raw SQL errors, stack traces, or cryptic error codes (also verified by `backend/tests/errorHandling.test.js`). |
| 9.3 | Identifies fields/inputs that contain errors | 1 | `JobRequestFormOverlay.jsx` tracks field-specific errors (`location`, `category`, `urgency`, `scopeDescription`, `photo`, `immediateSupervisor`). Minor gap: `JobRequests.jsx` and `UserManagement.jsx` display a single form-level error message without highlighting the exact offending input or setting `aria-invalid="true"`. |
| 9.4 | Provides instructions on how to correct errors | 1 | Error prompts include corrective guidance (e.g., *"Please choose a different time or another available technician"* and *"Ask the Super Administrator to assign one first"*). Minor gap: the after-hours submission error does not explicitly advise the user to click **Save as Draft** to preserve their entry for the next office day. |
| 9.5 | Users can correct errors without repeating the entire process | 0 | Modals stay open on server failure (`JobRequests.jsx`), `LoginPage.jsx` preserves the entered email on failed sign-in, and `JobRequestFormOverlay.jsx` retains all form values and auto-saves drafts locally. |

### H10: Help and Documentation

| Indicator No. | Indicator | Score (0–4) | Evidence / Observation |
| --- | --- | :---: | --- |
| 10.1 | Instructions for using important functions | 2 | Short inline subtitles and stage notes exist inside forms and modals, but there are no step-by-step instructions explaining the full 6-stage approval workflow, QR location scanning, or CSM evaluation flow. |
| 10.2 | Help information is easy to locate and access | 3 | **Major gap:** None of the 6 role navigation menus (`adminNavigation.js`, `campusAdminNavigation.js`, `facultyNavigation.js`, `maintenanceNavigation.js`, `superAdminNavigation.js`, `supervisorNavigation.js`) or `TopNavbar` include a Help Center, User Guide, FAQ, or `?` Help button. Only `LoginPage.jsx` offers a passive `"Contact the PDAS office"` modal. |
| 10.3 | Guidance for completing important tasks | 2 | Basic placeholders and disabled-button tooltips exist, but complex tasks (live template editing in `OfficialDocuments.jsx`, multi-supervisor assignment in `UserManagement.jsx`, Preventive Calendar scheduling) lack contextual guidance or walkthroughs. |
| 10.4 | Instructions written in clear, understandable language | 1 | Existing inline copy and modal notes are clear and polite. Minor gap: repository documentation (`README.md`) contains outdated phrasing (*"No digital signatures"*) that conflicts with the live electronic-signature UI. |
| 10.5 | Documentation is relevant to the actual features of the system | 3 | In-app help documentation is absent, and `README.md` lags behind current system behavior (e.g., omitting the pre-endorsement `For Verification` stage, describing physical-only signatures, and not reflecting Super Admin-only user registration). |

---

## C. Evaluation Summary

| Heuristic | Total Score (Max 20) |
| --- | :---: |
| H1: Visibility of System Status | 3 |
| H2: Match Between System and Real World | 4 |
| H3: User Control and Freedom | 3 |
| H4: Consistency and Standards | 5 |
| H5: Error Prevention | 3 |
| H6: Recognition Rather Than Recall | 2 |
| H7: Flexibility and Efficiency of Use | 5 |
| H8: Aesthetic and Minimalist Design | 4 |
| H9: Help Users Recognize, Diagnose, and Recover from Errors | 3 |
| H10: Help and Documentation | 11 |
| **OVERALL TOTAL** | **43** |

### Computation
- **Overall Total Score** = `3 + 4 + 3 + 5 + 3 + 2 + 5 + 4 + 3 + 11` = **43** (out of 200 maximum)
- **Overall Mean** = `43 ÷ 50` = **0.86**

### Overall Severity Level
- **0.86 — No Problem to Low** (falls below `1.00`, indicating strong overall usability across core workflows, with minor visual/consistency issues across H1–H9 and one localized **Mild–High** priority gap in **H10: Help and Documentation**, which scored `11 / 20`, mean `2.20`).

---

## 7. Detailed Usability Problem Report

| No. | Heuristic # | Problem Identified | Recommended Improvement |
| :---: | :---: | --- | --- |
| 1 | H10 (10.2, 10.5) | **No in-app Help Center, FAQ, or role-based User Guide** exists in any of the 6 role sidebars (`adminNavigation.js`, `facultyNavigation.js`, `maintenanceNavigation.js`, `campusAdminNavigation.js`, `superAdminNavigation.js`, `supervisorNavigation.js`) or top navbar, and `README.md` is out of sync with current features (e.g., still stating *"No digital signatures"*). | Add a lightweight **Help & User Guide** drawer/page accessible from the top navbar `?` icon for all roles, containing a visual diagram of the 6-step ticket lifecycle, QR scanning instructions, and role-specific FAQs; update `README.md` to match the live system. |
| 2 | H4 (4.2) & H3 (3.5) | **Inconsistent confirmation dialogs:** `CommunicationBox.jsx` (line 480), `OfficialDocuments.jsx` (lines 189, 205), and `LiveDocumentCanvasEditor.jsx` (line 106) still use native browser `window.confirm()`, breaking visual consistency with the custom `<ConfirmDialog>` used elsewhere. | Replace all four `window.confirm()` calls with the shared `<ConfirmDialog>` component so every destructive or reset action looks and behaves consistently across desktop and mobile browsers. |
| 3 | H5 (5.5) | **Single-click account deactivation without pre-confirmation:** In `UserManagement.jsx`, clicking `Deactivate` / `Activate` (`toggleUserStatus`) immediately changes a personnel account's access without a confirmation prompt (relying only on post-action Undo). | Add a `<ConfirmDialog>` before deactivating an active account (keeping the 10-second Undo toast as a second safety net) and show a per-row loading spinner while the status update is in flight. |
| 4 | H8 (8.1, 8.4) & H2 (2.4) | **Inverted visual hierarchy and micro-sized buttons in Personnel Directory:** `UserManagement.jsx` places the secondary "Offices and Departments" management card above the primary "Active Campus Personnel" table, and renders action controls such as the `Supervisor` button and tab badges at `10px` font size. | Move "Offices and Departments" into a collapsible drawer or secondary tab in the Personnel View switcher so the personnel table appears immediately above the fold, and raise all interactive button/badge text to at least `12px`. |
| 5 | H8 (8.2) & H7 (7.5) | **Dense status filter strip on Job Requests:** `JobRequests.jsx` renders 10 horizontal pill tabs (`All`, `Pending Review`, `Under Review`, `For Verification`, `Pending Final Approval`, `Ready to Assign`, `Ongoing Work`, `On Hold`, `Returned`, `Completed`), which wraps into multiple rows on smaller screens and increases cognitive load for newer admins. | Group the status pills into a cleaner two-tier filter (e.g., primary workflow stages + a compact `More Statuses` dropdown for `On Hold`, `Returned`, `Completed`) or a horizontally scrollable tab rail with clear overflow indicators. |
| 6 | H2 (2.1, 2.2) & H4 (4.5) | **Terminology and badge inconsistencies:** `frontend/index.html` expands PDAS as *"Physical Facilities & Development Services (PDAS)"* instead of *"Planning, Development, and Auxiliary Services"*; `maintenanceNavigation.js` uses `Team Messages` instead of `Messages`; and `adminNavigation.js` / `superAdminNavigation.js` specify `fallbackBadge: 1` on `Messages`. | Standardize the official PDAS office name in `index.html`, unify the `Messages` label across all roles, and remove `fallbackBadge: 1` so unread counts always reflect real server data. |
| 7 | H1 (1.4) & H9 (9.3, 9.4) | **Silent notification-deletion errors & missing field-level error highlighting:** `deleteNotification` and `clearAllNotifications` in `DataContext.jsx` silently ignore API errors (`catch { /* best-effort */ }`), and `JobRequests.jsx` / `UserManagement.jsx` do not highlight specific invalid fields with `aria-invalid="true"`. | Surface real API errors on notification deletions instead of silently succeeding, add `aria-invalid` and red field borders to invalid inputs across admin modals, and include a *"Save as Draft"* tip in the after-hours submission message. |
| 8 | H7 (7.4) | **Large main frontend bundle (`~911 kB`):** `vite build` warns that the main `index-*.js` chunk exceeds `500 kB`, which may cause slower initial load times for faculty and maintenance staff accessing FixIT over campus mobile data. | Route-split heavy shared views and chart/PDF libraries with `React.lazy()` and `Suspense` so each role downloads only the modules it needs on initial sign-in. |

---

## 8. Guide Questions

**1. Which of Nielsen's 10 heuristics received the highest severity ratings, and why?**  
**H10 (Help and Documentation)** received the highest severity rating (`11 / 20`, mean `2.20`), followed by **H4 (Consistency and Standards)** (`5 / 20`) and **H7 (Flexibility and Efficiency of Use)** (`5 / 20`). H10 scored highest because there is no in-app Help Center, FAQ, or role-based User Guide anywhere in the six navigation menus or top navbar, leaving new users to rely solely on brief inline subtitles or contacting the PDAS office. Additionally, the repository's `README.md` documentation is out of sync with the live system (for example, stating there are no digital signatures and omitting the pre-endorsement `For Verification` stage). H4 and H7 received moderate scores mainly due to mixed confirmation patterns (`window.confirm()` vs `<ConfirmDialog>`), minor terminology drift, and a lack of onboarding or bulk-action shortcuts.

**2. Which part of the capstone system demonstrates good usability, and what makes it effective?**  
The **Job Request Review modal (`JobRequests.jsx`)** and **Job Request Intake flow (`JobRequestFormOverlay.jsx`)** demonstrate the strongest usability in FixIT. In `JobRequests.jsx`, the Split View pairs a structured 2-column Request Summary and policy-driven Decision Panel on a sticky left column with an independently scrollable Official Form (`QF-PDAS-DC-01`) preview on the right, topped by a 6-step institutional progress stepper and a read-only locked tracking number. In `JobRequestFormOverlay.jsx`, QR code auto-fill, cascading Building/Floor/Room selectors, auto-populated requester details, field-level validation, offline auto-save drafts, and duplicate-submission protection (`idempotency_key`) prevent common data-entry errors. The addition of 10-second server-backed **Undo** toasts (`Toast.jsx` + `DataContext.jsx`) also provides strong user control and freedom.

**3. What specific improvements should the development team prioritize?**  
First, the team should add a lightweight, role-aware **Help & User Guide** modal or page accessible from the top navbar so faculty, supervisors, admins, and technicians can quickly understand the 6-stage lifecycle, QR scanning, and CSM evaluation without leaving the portal. Second, they should replace all remaining native `window.confirm()` calls (`CommunicationBox.jsx`, `OfficialDocuments.jsx`, `LiveDocumentCanvasEditor.jsx`) with `<ConfirmDialog>` and add a pre-confirmation dialog before deactivating personnel accounts in `UserManagement.jsx`. Third, they should reorganize `UserManagement.jsx` so the personnel table sits above "Offices and Departments," increase `10px` micro-text to at least `12px`, and fix minor consistency details (`index.html` PDAS acronym, `fallbackBadge: 1`, and silent notification-delete catches).

**4. If you were an intended user, what changes would make your experience easier and more efficient?**  
As a faculty or staff requester, seeing an upfront **office-hours notice** with a prominent **Save as Draft** option when opening the form after 5:00 PM — plus the ability to edit a newly submitted `Pending` request before supervisor review — would save time and avoid frustration. As a PDAS Admin, grouping the 10 status filter pills in `JobRequests.jsx` more compactly and having bulk actions for archiving completed tickets or notifications would speed up daily queue management. Finally, as a Maintenance technician using a phone on campus, code-splitting the `~911 kB` main bundle for faster mobile loading and having a quick `?` help guide for the `For Verification` and flag-reporting steps would make field work noticeably smoother.

---

## Not Tested / Not Available

Because Google Chrome remote debugging (`DevToolsActivePort`) was unavailable during this session, the following live-browser runtime checks were **not tested** and were **not guessed**:
- Live visual rendering and interactive click-through of all role dashboards at `http://localhost:5000` in Chrome.
- Live mobile viewport (`375×812`) visual inspection of tap-target spacing, hamburger menu animation, and table horizontal scrolling on actual rendered pages.
- Live end-to-end browser form submission, login error rendering, and real-time network latency observation.
- Live QR code camera scanning on a physical mobile device.

## Test Records Created

- **None.** This evaluation was performed strictly read-only against the codebase; no test tickets, users, or database records were created, modified, or deleted.
