# Project: Indian eCourts Case Status Tracker & Notification System

## Overview

Build a full-stack web application that allows Indian litigants to register their court cases, automatically monitors case status from the eCourts government portal, and sends notifications (WhatsApp/Email/Push) whenever there is a change — new hearing date, order uploaded, status changed, etc.

The primary target user is an ordinary Indian citizen involved in civil litigation (partition suits, property disputes, probate matters, title suits) who currently has to manually visit https://services.ecourts.gov.in, navigate multiple dropdowns, solve a captcha, and check status — often multiple times a week for cases that span years or decades.

---

## The eCourts Portal: Complete Technical Reference

### Portal URL & Version

- **Base URL:** `https://services.ecourts.gov.in/ecourtindia_v6/`
- **Portal Version:** v6 (bilingual)
- **Maintained by:** National Informatics Centre (NIC), Ministry of Electronics & IT, Government of India
- **Backend:** PHP (PHPSESSID cookies), server-side rendered HTML
- **Captcha System:** Securimage PHP library (`/vendor/securimage/securimage_show.php`)

### Portal Structure — Search Entry Points

The portal provides these search pathways (all require captcha):

| Search Type | URL Path | Required Fields | Optional Fields |
|---|---|---|---|
| **CNR Number** | `/?p=home/index` | 16-char alphanumeric CNR (e.g., WBMD020012342012) | — |
| **Case Number** | `/?p=casestatus/index` (tab: Case Number) | State, District, Court Complex, Establishment, Case Type (dropdown), Case Number (integer), Year (4-digit) | — |
| **Party Name** | `/?p=casestatus/index` (tab: Party Name) | State, District, Court Complex, Establishment, Party Name (min 3 chars), Year | Status: Pending/Disposed/Both |
| **Filing Number** | `/?p=casestatus/index` (tab: Filing Number) | State, District, Court Complex, Establishment, Case Type, Filing Number, Year | — |
| **Advocate** | `/?p=casestatus/index` (tab: Advocate) | State, District, Court Complex, Establishment, Advocate Name OR Bar Code | Status: Pending/Disposed/Both |
| **FIR Number** | `/?p=casestatus/index` (tab: FIR Number) | State, District, Court Complex, Establishment, Police Station, FIR Number, Year | Status: Pending/Disposed/Both |
| **Act Type** | `/?p=casestatus/index` (tab: Act) | State, District, Court Complex, Establishment, Act Type (searchable dropdown), Under Section | Status: Pending/Disposed |
| **Case Type** | `/?p=casestatus/index` (tab: Case Type) | State, District, Court Complex, Establishment, Case Type (dropdown), Year | Status: Pending/Disposed |
| **Court Orders** | `/?p=courtorder/index` | Similar structure | — |
| **Cause List** | `/?p=cause_list/index` | Similar structure + date | — |

### Critical: The Cascading Dropdown System

The Case Status page has a **4-level cascading dropdown** that MUST be filled in order before any search tab becomes active:

```
Step 1: Select State         → e.g., "West Bengal"
Step 2: Select District      → e.g., "Paschim Medinipur" (loaded via AJAX after state selection)
Step 3: Select Court Complex → e.g., "Medinipur" (loaded via AJAX after district selection)  
Step 4: Select Establishment → e.g., specific court (loaded via AJAX after court complex selection)
```

Each dropdown triggers an AJAX POST request to fetch the options for the next level. The dropdown values are numeric IDs internal to the eCourts system (not human-readable names). These IDs vary by court and must be discovered dynamically or pre-mapped.

Only after all 4 dropdowns are selected do the search tabs (Party Name, Case Number, Filing Number, etc.) become active/visible.

### The Captcha Mechanism

- **Type:** Securimage PHP captcha — server-side generated image
- **Characters:** 5 alphanumeric characters (mixed case letters and digits)
- **Image URL:** `https://services.ecourts.gov.in/ecourtindia_v6/vendor/securimage/securimage_show.php?{random_float}`
- **Session binding:** The captcha answer is tied to the PHP session (PHPSESSID cookie). The captcha image request and the form submission MUST use the same session.
- **Audio captcha:** Also available (accessibility feature)
- **Difficulty:** RELATIVELY LOW — no distortion, no overlapping characters, no reCAPTCHA/hCaptcha. Standard OCR (Tesseract) achieves 60-70% accuracy. A custom-trained CNN model can achieve 85-95%.
- **Retry strategy:** On captcha failure, request a new captcha image (same session) and retry. The portal does not implement rate limiting or IP blocking for reasonable request volumes.

### HTTP Request Flow (What the Browser Does)

Here is the exact sequence of HTTP requests when a user searches for a case by Case Number:

```
1. GET  /ecourtindia_v6/?p=casestatus/index
   → Returns HTML with empty dropdowns, sets PHPSESSID cookie
   
2. POST /ecourtindia_v6/?p=casestatus/fillState  (or similar AJAX endpoint)
   → Payload: none (or lang param)
   → Returns: JSON/HTML list of states with state_code values
   
3. POST /ecourtindia_v6/?p=casestatus/fillDistrict  
   → Payload: state_code=XX
   → Returns: JSON/HTML list of districts with dist_code values
   
4. POST /ecourtindia_v6/?p=casestatus/fillCourtComplex
   → Payload: state_code=XX&dist_code=YY
   → Returns: JSON/HTML list of court complexes
   
5. POST /ecourtindia_v6/?p=casestatus/fillEstablishment
   → Payload: state_code=XX&dist_code=YY&court_complex_code=ZZ
   → Returns: JSON/HTML list of establishments
   
6. POST /ecourtindia_v6/?p=casestatus/fillCaseType
   → Payload: state_code=XX&dist_code=YY&court_complex_code=ZZ&est_code=WW
   → Returns: JSON/HTML list of case types (e.g., "CS - Civil Suit", "TS - Title Suit")
   
7. GET  /vendor/securimage/securimage_show.php?{random}
   → Returns: captcha image (PNG)
   → MUST use same PHPSESSID cookie
   
8. POST /ecourtindia_v6/?p=casestatus/searchByCaseNumber  (or similar)
   → Payload: state_code, dist_code, court_complex_code, est_code, 
              case_type, case_no=28, year=2012, captcha=XXXXX
   → Headers: same PHPSESSID cookie
   → Returns: HTML with case list (may have multiple matches)
   
9. POST /ecourtindia_v6/?p=casestatus/viewCaseHistory  (or similar — triggered by clicking "View" button)
   → Payload: case identifier (CNR or internal ID from step 8 results)
   → Returns: HTML with full case details
```

**IMPORTANT:** The exact AJAX endpoint URLs, parameter names, and response formats need to be discovered by inspecting the portal's JavaScript source code or by monitoring network requests in browser DevTools. The URLs above are approximations based on the portal's URL pattern (`?p=controller/method`). Use Playwright's network interception to capture the exact requests.

### Response Data Structure (Case Details Page)

When you successfully query a case, the response HTML contains these sections:

```
CASE DETAILS:
├── Case Type & Number (e.g., "T.S./28/2012")  
├── Filing Number
├── Filing Date
├── Registration Number
├── Registration Date  
├── CNR Number (unique 16-char identifier, e.g., WBMD020012342012)
├── First Hearing Date
├── Next Hearing Date  ← KEY: This is what users care about most
├── Case Stage          ← KEY: e.g., "Evidence", "Arguments", "Judgment"
├── Court Number and Judge
├── Decision Date (if disposed)
├── Case Disposition (if disposed)
│
├── PETITIONER/PLAINTIFF AND ADVOCATE
│   ├── Party 1 name + Advocate name
│   ├── Party 2 name + Advocate name
│   └── ...
│
├── RESPONDENT/DEFENDANT AND ADVOCATE  
│   ├── Party 1 name + Advocate name
│   ├── Party 2 name + Advocate name
│   └── ...
│
├── ACTS
│   ├── Act 1 + Under Section
│   └── ...
│
├── CASE HISTORY (table of all hearing dates)
│   ├── Row: Judge | Business Date | Hearing Date | Purpose
│   ├── Row: ...
│   └── Row: (most recent hearing)
│
├── ORDERS (if any)
│   ├── Order Date | Order Details (link to PDF)
│   └── ...
│
├── FIR DETAILS (criminal cases only)
│
└── INTERLOCUTORY APPLICATION (IA) DETAILS (if any)
    ├── IA Number | IA Status | IA Filing Date
    └── ...
```

### Test Case for Development

Use this real case for testing during development:

- **Case:** T.S. No. 28 of 2012 (Title Suit — a partition suit)
- **Court:** District Court, Paschim Medinipur, West Bengal
- **State:** West Bengal
- **District:** Paschim Medinipur  
- **Case Type:** T.S. (Title Suit)
- **Case Number:** 28
- **Year:** 2012
- **Status:** This is a long-running civil partition suit (filed 2012, likely still pending)

---

## Technical Architecture

### Tech Stack

- **Backend:** Node.js with TypeScript
- **Database:** PostgreSQL with Prisma ORM
- **Scraping Engine:** Playwright (headless Chromium) for browser automation
- **Captcha Solving:** Tesseract.js (OCR) as primary, with retry logic. Optionally, integrate a trained CNN model or 2Captcha API as fallback.
- **Job Queue:** BullMQ with Redis for scheduling periodic case status checks
- **Notifications:** WhatsApp Business API (via Twilio or direct Meta API), Email (Nodemailer/SES), Web Push (web-push library)
- **Frontend:** Next.js (React) with Tailwind CSS
- **Auth:** NextAuth.js or simple JWT-based auth (phone number + OTP for Indian users)
- **Hosting:** VPS (DigitalOcean/Hetzner) or AWS EC2 — NOT serverless (Playwright needs persistent browser instances)
- **Language/Currency:** Support Hindi and English. All pricing in INR (₹).

### Database Schema (Prisma)

```prisma
model User {
  id            String    @id @default(cuid())
  phone         String    @unique  // Indian phone number (primary identifier)
  email         String?
  name          String?
  whatsappOptIn Boolean   @default(true)
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  cases         TrackedCase[]
  notifications Notification[]
}

model TrackedCase {
  id                String    @id @default(cuid())
  userId            String
  user              User      @relation(fields: [userId], references: [id])
  
  // eCourts identifiers
  cnrNumber         String?   @unique  // 16-char CNR (e.g., WBMD020012342012)
  stateCode         String
  districtCode      String
  courtComplexCode  String
  establishmentCode String
  caseType          String    // e.g., "T.S.", "C.S.", "Crl.A."
  caseNumber        Int
  caseYear          Int
  
  // Human-readable info
  stateName         String
  districtName      String
  courtName         String
  caseTitle         String?   // e.g., "Sanjay Mishra vs. Others"
  
  // Current status (updated by scraper)
  currentStage      String?   // e.g., "Evidence", "Arguments"
  nextHearingDate   DateTime?
  lastHearingDate   DateTime?
  judgeName         String?
  courtNumber       String?
  decisionDate      DateTime?
  caseDisposition   String?   // null if pending
  
  // Metadata
  lastCheckedAt     DateTime?
  lastChangedAt     DateTime?
  checkFrequency    String    @default("DAILY") // DAILY, TWICE_DAILY, WEEKLY
  isActive          Boolean   @default(true)
  
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  
  parties           Party[]
  hearings          Hearing[]
  orders            Order[]
  ias               InterlocutoryApplication[]
  statusChanges     StatusChange[]
  notifications     Notification[]
  
  @@index([userId])
  @@index([nextHearingDate])
  @@index([lastCheckedAt])
}

model Party {
  id          String      @id @default(cuid())
  caseId      String
  case        TrackedCase @relation(fields: [caseId], references: [id])
  name        String
  role        String      // PETITIONER, RESPONDENT, PLAINTIFF, DEFENDANT
  advocateName String?
  partyIndex  Int         // order in the list
  
  @@index([caseId])
}

model Hearing {
  id            String      @id @default(cuid())
  caseId        String
  case          TrackedCase @relation(fields: [caseId], references: [id])
  judgeName     String?
  businessDate  DateTime
  hearingDate   DateTime
  purpose       String      // e.g., "Evidence", "Argument", "Order"
  
  @@unique([caseId, hearingDate, purpose])
  @@index([caseId])
}

model Order {
  id          String      @id @default(cuid())
  caseId      String
  case        TrackedCase @relation(fields: [caseId], references: [id])
  orderDate   DateTime
  orderDetails String?
  pdfUrl      String?     // URL or local path to downloaded PDF
  
  @@unique([caseId, orderDate])
  @@index([caseId])
}

model InterlocutoryApplication {
  id          String      @id @default(cuid())
  caseId      String
  case        TrackedCase @relation(fields: [caseId], references: [id])
  iaNumber    String
  iaStatus    String      // Pending, Disposed
  filingDate  DateTime?
  
  @@index([caseId])
}

model StatusChange {
  id          String      @id @default(cuid())
  caseId      String
  case        TrackedCase @relation(fields: [caseId], references: [id])
  changeType  String      // HEARING_DATE_CHANGED, NEW_ORDER, STAGE_CHANGED, CASE_DISPOSED, NEW_IA
  oldValue    String?
  newValue    String?
  detectedAt  DateTime    @default(now())
  
  @@index([caseId])
  @@index([detectedAt])
}

model Notification {
  id          String      @id @default(cuid())
  userId      String
  user        User        @relation(fields: [userId], references: [id])
  caseId      String?
  case        TrackedCase? @relation(fields: [caseId], references: [id])
  channel     String      // WHATSAPP, EMAIL, PUSH, SMS
  type        String      // HEARING_REMINDER, STATUS_CHANGE, NEW_ORDER, WEEKLY_SUMMARY
  content     String
  sentAt      DateTime?
  status      String      @default("PENDING") // PENDING, SENT, FAILED
  
  @@index([userId])
  @@index([status])
}

model CourtMetadata {
  id                String  @id @default(cuid())
  stateCode         String
  stateName         String
  districtCode      String
  districtName      String
  courtComplexCode  String
  courtComplexName  String
  establishmentCode String?
  establishmentName String?
  caseTypes         Json?   // Array of {code, label} for this court
  
  @@unique([stateCode, districtCode, courtComplexCode, establishmentCode])
  @@index([stateCode])
}
```

### Core Modules

#### 1. Scraper Engine (`/src/scraper/`)

```
scraper/
├── browser-manager.ts     // Manages Playwright browser pool (singleton pattern)
├── session-manager.ts     // Handles PHP sessions, cookies, session rotation
├── captcha-solver.ts      // Tesseract.js OCR + retry logic + optional fallbacks
├── ecourts-client.ts      // Main client: navigates portal, fills forms, extracts data
├── html-parser.ts         // Cheerio-based parser for case details HTML
├── dropdown-resolver.ts   // Resolves state/district/court codes via cascading AJAX calls
└── types.ts               // TypeScript interfaces for scraped data
```

**Key implementation details for the scraper:**

a) **Browser Manager:** Launch a single Playwright Chromium instance at startup. Reuse it across scraping jobs. If the browser crashes, auto-restart. Do NOT launch a new browser per request — that's too expensive.

b) **Session Manager:** 
   - Create a new browser context (incognito) for each scraping session
   - Extract and store PHPSESSID from cookies
   - Rotate sessions periodically (the portal may invalidate long-lived sessions)
   - Share sessions within a scraping batch but not across batches

c) **Captcha Solver (Critical Path):**
   ```typescript
   async function solveCaptcha(page: Page): Promise<string> {
     // 1. Locate the captcha image element
     // 2. Take a screenshot of just the captcha element (or fetch the image URL)
     // 3. Preprocess: convert to grayscale, increase contrast, binarize
     // 4. Run Tesseract.js with settings optimized for the eCourts captcha:
     //    - Character whitelist: ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789
     //    - PSM: 7 (treat as single text line)
     // 5. Clean result: trim whitespace, ensure exactly 5 characters
     // 6. Return the captcha text
   }
   ```
   
   **Retry strategy:**
   - Attempt captcha up to 5 times per query
   - On each failure, click the captcha image to refresh it (or reload the captcha URL)
   - If Tesseract fails 5 times consecutively, log and skip (do not block the queue)
   - Track captcha success rate in metrics

d) **eCourts Client — The main scraping flow:**
   ```typescript
   async function fetchCaseStatus(caseParams: CaseQuery): Promise<CaseData | null> {
     const page = await browserManager.getPage();
     try {
       // Step 1: Navigate to Case Status page
       await page.goto('https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index');
       
       // Step 2: Fill cascading dropdowns (state → district → court complex → establishment)
       await selectDropdown(page, '#state_code', caseParams.stateCode);
       await page.waitForSelector('#dist_code option:not([value=""])'); // Wait for AJAX
       await selectDropdown(page, '#dist_code', caseParams.districtCode);
       await page.waitForSelector('#court_complex_code option:not([value=""])');
       await selectDropdown(page, '#court_complex_code', caseParams.courtComplexCode);
       await page.waitForSelector('#est_code option:not([value=""])');
       await selectDropdown(page, '#est_code', caseParams.establishmentCode);
       
       // Step 3: Click "Case Number" tab
       await page.click('[tab for case number search]'); // Find the exact selector
       
       // Step 4: Wait for case type dropdown to populate, then fill form
       await page.waitForSelector('#case_type option:not([value=""])');
       await selectDropdown(page, '#case_type', caseParams.caseTypeCode);
       await page.fill('#case_no', String(caseParams.caseNumber));
       await page.fill('#year', String(caseParams.caseYear));
       
       // Step 5: Solve captcha (with retries)
       let solved = false;
       for (let attempt = 0; attempt < 5; attempt++) {
         const captchaText = await solveCaptcha(page);
         await page.fill('#captcha', captchaText);
         await page.click('#go_btn'); // Submit
         
         // Check if captcha was accepted (look for error message or results)
         const errorVisible = await page.isVisible('.captcha-error');
         if (!errorVisible) { solved = true; break; }
         
         // Refresh captcha for next attempt
         await page.click('#captcha_image'); // or reload the securimage URL
         await page.waitForTimeout(500);
       }
       if (!solved) return null;
       
       // Step 6: Parse the results list (may have multiple cases)
       // Click "View" button on the matching case
       await page.click('.view-btn'); // Find exact selector from results table
       
       // Step 7: Parse the full case details HTML
       const html = await page.content();
       return parseCaseDetailsHTML(html);
       
     } finally {
       await page.close();
     }
   }
   ```

e) **HTML Parser:** Use Cheerio to parse the case details page. The portal renders data in HTML tables with specific structure. Map table rows to structured data objects. Key things to extract:
   - Case stage, next hearing date, decision date
   - All parties (petitioners/plaintiffs and respondents/defendants) with advocates
   - Complete hearing history table
   - Orders with PDF download links
   - IA details

f) **Dropdown Resolver:** Pre-populate the `CourtMetadata` table by crawling the cascading dropdowns once. Store state codes, district codes, court complex codes, establishment codes, and case type mappings. This avoids rediscovering them on every scrape.

#### 2. Job Queue & Scheduler (`/src/jobs/`)

```
jobs/
├── queue.ts              // BullMQ queue configuration
├── case-check.job.ts     // Worker: check single case status
├── batch-scheduler.ts    // Cron: schedule all active cases for checking
├── notification.job.ts   // Worker: send notification via appropriate channel
└── court-metadata.job.ts // Worker: refresh court dropdown metadata
```

**Scheduling logic:**
- Run a cron job every 6 hours that enqueues all active tracked cases
- Spread jobs over the 6-hour window to avoid hammering eCourts (e.g., 500 cases = 1 every ~43 seconds)
- Each job: fetch current status → compare with stored status → if changed, create StatusChange record and enqueue notification
- Respect eCourts servers: maximum 1 concurrent scraping request, minimum 10-second delay between requests

**Change detection:**
```typescript
function detectChanges(stored: TrackedCase, fresh: CaseData): StatusChange[] {
  const changes: StatusChange[] = [];
  
  if (stored.nextHearingDate !== fresh.nextHearingDate) {
    changes.push({ type: 'HEARING_DATE_CHANGED', oldValue: stored.nextHearingDate, newValue: fresh.nextHearingDate });
  }
  if (stored.currentStage !== fresh.currentStage) {
    changes.push({ type: 'STAGE_CHANGED', oldValue: stored.currentStage, newValue: fresh.currentStage });
  }
  if (!stored.decisionDate && fresh.decisionDate) {
    changes.push({ type: 'CASE_DISPOSED', newValue: fresh.decisionDate });
  }
  // Check for new orders (compare order count or latest order date)
  // Check for new IAs
  
  return changes;
}
```

#### 3. Notification System (`/src/notifications/`)

```
notifications/
├── whatsapp.ts    // WhatsApp Business API integration
├── email.ts       // Email via Nodemailer/SES
├── push.ts        // Web push notifications
├── templates.ts   // Message templates (Hindi + English)
└── scheduler.ts   // Hearing reminders (3 days before, 1 day before)
```

**WhatsApp message template example (Hindi):**
```
🏛️ केस अपडेट: T.S. 28/2012
📅 अगली तारीख: 15 अप्रैल 2026
📋 स्टेज: साक्ष्य (Evidence)
👨‍⚖️ न्यायाधीश: [Judge Name]

पिछली तारीख 10 मार्च 2026 थी।
```

**WhatsApp message template example (English):**
```
🏛️ Case Update: T.S. 28/2012
📅 Next Hearing: April 15, 2026
📋 Stage: Evidence
👨‍⚖️ Judge: [Judge Name]

Previous hearing was on March 10, 2026.
```

#### 4. Frontend (`/src/app/` — Next.js)

**Pages:**
- `/` — Landing page (explain value prop, signup CTA)
- `/login` — Phone number + OTP login
- `/dashboard` — List of tracked cases with current status summary
- `/case/[id]` — Detailed case view: timeline of hearings, orders, parties, documents
- `/case/add` — Add new case to track (cascading dropdowns mirroring eCourts, or CNR number input)
- `/settings` — Notification preferences, language, subscription management
- `/pricing` — Subscription plans

**Dashboard card for each case:**
```
┌─────────────────────────────────────────┐
│ T.S. 28/2012 — Paschim Medinipur        │
│ Sanjay Mishra vs. Others                 │
│                                          │
│ 📅 Next Hearing: April 15, 2026          │
│ 📋 Stage: Evidence                       │
│ 👨‍⚖️ Judge: [Name], Court No. [X]         │
│ 🔄 Last checked: 2 hours ago             │
│                                          │
│ [View Details]  [Hearing History]         │
└─────────────────────────────────────────┘
```

---

## Project Structure

```
ecourts-tracker/
├── prisma/
│   └── schema.prisma
├── src/
│   ├── scraper/
│   │   ├── browser-manager.ts
│   │   ├── session-manager.ts
│   │   ├── captcha-solver.ts
│   │   ├── ecourts-client.ts
│   │   ├── html-parser.ts
│   │   ├── dropdown-resolver.ts
│   │   └── types.ts
│   ├── jobs/
│   │   ├── queue.ts
│   │   ├── case-check.job.ts
│   │   ├── batch-scheduler.ts
│   │   ├── notification.job.ts
│   │   └── court-metadata.job.ts
│   ├── notifications/
│   │   ├── whatsapp.ts
│   │   ├── email.ts
│   │   ├── push.ts
│   │   ├── templates.ts
│   │   └── scheduler.ts
│   ├── api/                    # Next.js API routes
│   │   ├── auth/
│   │   ├── cases/
│   │   ├── notifications/
│   │   └── webhooks/
│   ├── app/                    # Next.js pages
│   │   ├── page.tsx            # Landing
│   │   ├── dashboard/
│   │   ├── case/
│   │   ├── login/
│   │   ├── settings/
│   │   └── pricing/
│   ├── lib/
│   │   ├── prisma.ts
│   │   ├── redis.ts
│   │   └── auth.ts
│   └── config/
│       ├── ecourts.ts          # Court codes, URLs, selectors
│       └── constants.ts
├── scripts/
│   ├── seed-court-metadata.ts  # One-time: crawl and store all court codes
│   └── test-scraper.ts         # Manual test script
├── docker-compose.yml          # PostgreSQL + Redis
├── package.json
├── tsconfig.json
└── .env.example
```

---

## Implementation Order (Build Phases)

### Phase 1: Core Scraper (Week 1-2)
1. Set up Playwright with headless Chromium
2. Implement captcha solver with Tesseract.js
3. Build the full eCourts navigation flow (dropdowns → search → parse)
4. Test against T.S. 28/2012, Paschim Medinipur
5. Build HTML parser to extract structured case data
6. Store results in PostgreSQL via Prisma

### Phase 2: Job Queue & Change Detection (Week 2-3)
1. Set up BullMQ + Redis
2. Implement periodic case checking with rate limiting
3. Build change detection logic
4. Store status changes with history

### Phase 3: Notification System (Week 3)
1. WhatsApp Business API integration
2. Email notifications
3. Hearing reminder scheduler (3-day and 1-day reminders)
4. Bilingual message templates (Hindi + English)

### Phase 4: Frontend (Week 3-4)
1. Next.js app with phone OTP login
2. Dashboard with case status cards
3. Case detail page with hearing timeline
4. "Add case" form with cascading dropdowns
5. Settings/notification preferences

### Phase 5: Productization (Week 4+)
1. Subscription/payment (Razorpay integration)
2. Pricing tiers (Free: 1 case, Basic ₹299/mo: 5 cases, Pro ₹599/mo: unlimited)
3. Landing page
4. Error monitoring and alerting

---

## Critical Implementation Notes

### Respecting eCourts Servers
- Maximum 1 concurrent request to eCourts at any time
- Minimum 10-second delay between requests
- Do NOT parallelize scraping
- Implement exponential backoff on 5xx errors
- Run scraping jobs during off-peak hours (late night IST)

### Captcha Solving Tips
- The eCourts securimage captcha is simple: 5 chars, minimal distortion, solid background
- Preprocessing pipeline: grayscale → threshold (Otsu) → invert if needed → resize to 3x
- Tesseract config: `--psm 7 -c tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789`
- Track success rate and tune threshold if below 60%
- Future improvement: collect 500+ captcha images, label them, train a small CNN (PyTorch/ONNX) for 90%+ accuracy

### Selector Discovery
The exact CSS selectors and AJAX endpoints on eCourts must be discovered by:
1. Opening Chrome DevTools → Network tab → recording while navigating the portal
2. Inspecting the portal's JavaScript source (particularly jQuery AJAX calls)
3. The portal uses jQuery extensively — look for `$.ajax()`, `$.post()`, `$.get()` calls
4. Form field IDs/names can be found in the HTML source of the Case Status page

### Known eCourts Quirks
- The portal goes down frequently, especially during business hours
- Different court establishments may have different HTML structures for case details
- Some older cases may have incomplete data
- The portal sometimes returns session-expired errors — handle by creating a fresh session
- Case type codes are NOT standardized across courts (T.S. might be code "5" in one court and "12" in another)
- The portal uses `v4_bilingual` and `v6` URL patterns — v6 is the current version

### Data Privacy & Legal
- Store only case data that is already publicly available on eCourts
- Do not store Aadhaar numbers, phone numbers of parties (only names as displayed on portal)
- Comply with India's DPDP Act for user data (phone numbers, emails)
- Add clear Terms of Service disclaiming legal advice
- The scraping itself is of publicly available government data — but be respectful of server load