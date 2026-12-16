# MARINE ONE by SUCOFINDO

**One Platform. One Job ID. Seamless Marine Services.**

A working prototype of an integrated marine Testing, Inspection and Certification (TIC) platform, built for a SUCOFINDO management presentation. Three applications share one data model and one Job ID per order:

| App | For | Entry |
| --- | --- | --- |
| **Command Center (CC)** | Operations, QA/QC, laboratory, finance and management, on a desktop | `#/cc` |
| **SIM Customer Portal** | Customers: request, track, download, raise issues | `#/sim` |
| **DEV Field Application** | Surveyors on a phone or tablet: *Capture in the Field. Verify with Confidence. Deliver Faster.* | `#/dev` |

Everything runs in the browser. There is no server, database, API key or paid service. The interface is available in English and Bahasa Indonesia (see [Language](#language-english-and-bahasa-indonesia)).

The presentation deck, in Bahasa Indonesia, is [docs/MarineOne-operating-model-proses-tata-kelola-v2.pptx](docs/MarineOne-operating-model-proses-tata-kelola-v2.pptx). Its four slides cover the operating model, the business process, roles and governance, and the Order Hub–ERP–SIMLAB integration scheme.

> **Prototype notice.** All customers, vessels, people, prices, laboratory results and transactions are fictional demo data. The integrations with SIMLAB, e-Certificate, ERP, the AIS feed and INATRADE are **simulated inside the browser**. Nothing connects to SUCOFINDO or government systems. Generated PDFs carry a "NOT A VALID DOCUMENT" watermark, and virtual-account numbers are marked "DEMO – DO NOT PAY".

---

## Quick start

You need Node.js 18 or newer. The prototype was developed with Node 22.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. For the production build:

```bash
npm run build
```

```bash
npm run preview
```

The preview serves the build at http://localhost:4173. On first load the app seeds its demo database in the browser (IndexedDB). After that, data persists across page refreshes until you reset it.

**Start here:** the entry page (`#/`) lets you pick an app and a persona in one click. The **Demo guide** (`#/demo`) walks through both scenarios step by step:
- each step's **Go** button signs in the right persona and opens the screen;
- it ticks steps off as the data changes;
- it shows live phone and tablet previews of the DEV app next to the Command Center.

## Modules

**Command Center** (`#/cc/…`)

| Module | Route | What works |
| --- | --- | --- |
| A1 Executive dashboard | `dashboard` | KPIs computed from the records, with period, branch and service filters. |
| A2 National operations map | `map` | Offline map with Priok, Perak, Bahodopi, Banjarmasin, Balikpapan, Bontang and East Kutai. Vessels move on a simulated AIS feed. Clicking a vessel opens its detail and jobs. |
| A3 Order Hub | `orders` | Create, edit, confirm and cancel orders. Pricing uses one tariff per unit for each service: per box (container condition, stuffing), per transfer (LPG, LNG) or per survey (all other services), then the key-account contract rate and VAT. Orders keep the ERP classification (Bidang Jasa → ERP Order Type, Kelompok Komoditi ERP, Objek Komoditi ERP). Confirming issues the Job ID and a digital work order, creates the ERP sales order and, for laboratory services, opens the SIMLAB analysis request with the same codes ([how](#erp-classification-and-the-simlab-link)). |
| A4 Vessel intelligence | `vessels` | Particulars, AIS status, survey history and the ship's constant trend. |
| A5 Dispatch | `dispatch` | Candidates without the competency, with an expired certification or on leave are blocked. The list is sorted eligible first, then no warnings, fewest active jobs and nearest (straight-line distance from home base); there is no weighted score. A 2-hour SLA countdown runs from order confirmation. The assignment appears on the surveyor's DEV app immediately. |
| A6 Survey operations | `operations` | Live check-in, checklist, EIR, damage and evidence as DEV syncs. Also: an SOS desk, the device fleet and an LS/LHV/ROI export monitor. The ROI (Report of Inspection) is signed in wet ink, not electronically: operations prints it, ticks each party's signature, uploads the scan and confirms. An ROI that is not signed yet does not hold up closing the job or the invoice. |
| A7 Laboratory / SIMLAB | `lab` | A monitor, not a laboratory system: analysis, verification and the Certificate of Analysis (COA) are done in SIMLAB. Marine One sends the analysis request and the sample registration by API, then shows the progress SIMLAB reports (received, preparation, analysis, verification, COA issued), the results and the COA. Nothing is entered here. In the demo, a labelled control plays the SIMLAB updates. For coal, the SIMLAB quality is combined with the draft-survey quantity under the same Job ID. |
| A8 QA/QC | `qa` | Approval is blocked while mandatory evidence is incomplete and, for laboratory services, until SIMLAB has issued the COA. The customer document package is consolidated here: field report (DEV), COA (SIMLAB), e-Certificate and invoice (ERP). Approving issues the e-Certificate with QR verification and releases the package to the SIM portal; a revision can be requested instead. |
| A9 Billing / ERP | `billing` | An invoice is generated automatically when a job closes (target ≤ 1 day), with a virtual account (demo), e-Faktur reference, payment recording and reminders. |
| A10 Operational excellence | `excellence` | Service-standard KPIs computed from timestamps: dispatch ≤ 2 h, same-shift evidence, same-day certificate, invoice ≤ 1 day, complaint SLA, portal share. |
| Complaints, Integrations, Settings | `complaints`, `integrations`, `settings` | Complaint desk with SLA. Integration message log with outage simulation and retry. Tariffs, surveyors, equipment, customers, and demo-data controls. |

**SIM Customer Portal** (`#/sim/…`)
- **B1 Dashboard**
- **B2 Request service:** the order appears in the Order Hub at once.
- **B3 Tracking:** the timeline runs Order Submitted → Order Confirmed → Surveyor Assigned → Inspection in Progress → Laboratory Testing (when applicable) → QA/QC Review → Certificate Issued → Invoice Issued.
- **B4 Documents & invoices**
- **B5 Complaints with SLA**

Customers see only their own orders and QA-approved documents. Below 1024 px wide (phones, tablets in portrait) the portal uses a bottom tab bar; from 1024 px the tabs sit in the header.

**DEV Field Application** (`#/dev/…`)
- Phone layout with a bottom tab bar. Tablet landscape shows split screens, with Save draft and Submit always visible.
- Home, work orders and E-Instruction.
- Safety checklist with check-in; the survey cannot start until every item is confirmed.
- Digital Container EIR with a tappable container diagram.
- Draft survey with stages, an AI draft-reading assistant (simulated) and the calculation steps.
- Coal sampling, LPG custody, stuffing, bunker, pre-loading, lashing and on/off-hire forms, plus a generic form for the other services.
- Evidence capture: camera, gallery or sample image, with annotation, timestamp, position source and SHA-256 hash.
- Vessel history (including legacy I-Marine records), and a draft-survey calculator for practice.
- Offline sync centre with an ordered upload queue, and the state of the device's storage: when it last saved, whether the browser has agreed to keep the data, and the space used.
- SOS.
- Submission with validation, a declaration, and the revision loop.

## Demo personas

Every persona is a one-click demo sign-in with no password. You can switch role from the avatar menu in any app.

| Persona | Role | Use for |
| --- | --- | --- |
| Ratna Kusumawardani | Executive management | Dashboard, map, excellence |
| Dimas Ardiansyah | Operations coordinator | Order Hub, dispatch, operations, closing jobs |
| Maria Lestari | QA/QC reviewer | Approvals and revisions |
| Dewi Puspitasari | Laboratory officer | SIMLAB progress, COA |
| Rina Marlina | Finance | Invoices and payments |
| Kevin Halim | Customer: Nusantara Shipping Logistics (Demo) | SIM portal |
| Budi Santoso | Surveyor, Tanjung Priok | Featured container survey |
| Agus Prasetyo | Surveyor, Banjarmasin | Draft survey + coal sampling |
| Rizky Maulana | Surveyor, Tanjung Priok | Revision example (MO-2027-000116) |

## Demo scenarios

The demo clock always shows **Monday 13 December 2027**, using the current time of day in WIB, so the seeded data always has a consistent "today".

### 1. Featured end-to-end flow: MO-2027-000128, Container Condition / Damage Survey

The order is for MV Nusantara Star at Tanjung Priok, container DEMU 123456-7, for Nusantara Shipping Logistics (Demo). It starts as **New Order**.

1. SIM – submit the request. Skip this step in "Order already submitted" mode.
2. CC Order Hub – review the order: customer, vessel, container, and the tariff price.
3. CC – confirm. Check the ERP classification in the dialog (suggested from the services and cargo). The digital work order is issued, and the ERP sales order is created (simulated).
4. CC Dispatch – assign a qualified surveyor within 2 hours.
5. DEV – the assignment appears on Budi's phone.
6. DEV – read the E-Instruction and accept.
7. DEV – complete the safety checklist and check in. Start stays blocked until then.
8. DEV – record the Digital Container EIR: container number (ISO 6346 format), seal, size/type, ISO code.
9. DEV – mark damage on the container diagram and attach a photo.
10. DEV – capture geo-tagged, annotated evidence.
11. Optional: DEV – go offline and watch the sync queue.
12. CC Survey Operations – follow live progress.
13. DEV – submit with validation and the declaration.
14. CC QA/QC – review with the evidence gate (compare with MO-2027-000117, which is blocked).
15. CC – approve to issue the e-Certificate with QR verification.
16. SIM – the customer sees "Certificate Issued".
17. SIM – download the certificate and verify its QR code.
18. CC – close the job. The invoice is generated automatically.
19. CC Finance – review the invoice.
20. SIM – the customer downloads the invoice PDF.

### 2. Draft survey + coal sampling: MO-2027-000126 (the evolution of I-Marine)

The job is for MV Borneo Pride at Taboneo anchorage, B/L 50,250 MT. The initial and intermediate stages are already recorded.

1. As Agus, open the job on the DEV tablet view.
2. Add the final stage; deductibles are copied from the previous stage.
3. Read the drafts with the AI assistant (simulated), then verify them manually.
4. Review the calculation steps (trim and density corrections, constant vs. vessel history, B/L difference), complete the coal sampling form, and submit.
5. The sample is registered by API to the SIMLAB analysis request that was opened at confirmation (simulated), and the ROI (Report of Inspection) becomes ready to print.
6. As Yusuf (operations, Banjarmasin), open Survey Operations → Export documents → ROI. Print it for signing, tick each party's wet-ink signature, upload the scan of the signed copy and confirm. There is no electronic signature (TTE) on the ROI.
7. Laboratory (A7): follow the progress SIMLAB reports. Analysis, verification and the COA happen in SIMLAB; in the demo, press the labelled "Simulate SIMLAB update" control for each step. The results and the COA come back under the same Job ID, and the job moves to QA/QC.
8. QA/QC checks the customer document package (field report + COA) and approves quantity and quality. The certificate is issued, the package is released to the SIM portal and the LS goes to INATRADE (simulated).
9. The dashboard and vessel history reflect the completed job.

### 3. Other things worth showing

- **Evidence gate:** MO-2027-000117 lists the missing mandatory items, and approval is refused.
- **Revision loop:** MO-2027-000116 (Rizky Maulana) carries QA comments; fix and resubmit on DEV.
- **Offline-first:** DEV → Sync centre → Offline mode. Keep working; on reconnect, items upload in their original order. A photo, report or SOS is in the device's storage before the screen confirms it, so it is still queued after the app is closed or killed and reopened.
- **SOS:** DEV → SOS sends nothing outside the app. The alert reaches CC → Survey Operations → SOS, where it is acknowledged and resolved.
- **Integration outage:** CC → Integrations → simulate an ERP or SIMLAB outage. Messages queue, and when the service is restored they are retried. With ERP or SIMLAB down, confirmation still works: the sales order and the analysis request get their numbers on restore, and the ERP order number is then sent to SIMLAB.
- **Complaints with SLA:** SIM → Support → raise a complaint; CC → Complaints → reply, or resolve (an internal note is optional). The customer sees only that the ticket is resolved, then closes or re-opens it.
- **Verification page:** `#/verify` accepts a certificate or report verification code, or an invoice number (for example `INV/MO/2027/12/00101`).

### Resetting the demo

**Reset demo data** is on the entry page (from 1024 px wide), in the Demo guide, and in CC → Settings → Demo data. It asks for confirmation and offers two starting points:
- **Order already submitted:** MO-2027-000128 waits in the Order Hub as New Order.
- **Clean start:** no featured order yet. Submitting it live from the SIM portal gives it Job ID MO-2027-000128.

The seeded data is deterministic. Job IDs, invoices, payments and laboratory results are the same whatever time of day you reset; only the timestamps move with the clock.

## Language: English and Bahasa Indonesia

Every screen can be shown in English or Bahasa Indonesia. Use the **EN | ID** switch in the header of each app and of the entry, sign-in, verification and demo-guide pages; on a phone it is under **Language** in the user menu. The browser remembers the choice (`localStorage` key `mo.lang`) and applies it to every open tab. English is the default.

Translated:
- labels, menus, buttons, statuses, table headings, messages, notifications, validation errors and empty states;
- dates, month and weekday names, durations ("2 hari 4 jam"), relative times ("5 mnt lalu") and compact amounts ("Rp 230.1 jt").

Left as they are, in both languages:
- what people type and what the demo data contains: names, companies, vessels, cargo descriptions, findings, complaint and chat messages, notes;
- codes and numbers: Job IDs, document and container numbers, ISO and SOP references, units;
- product and system names: Command Center, Order Hub, SIM, DEV, SIMLAB, ERP, e-Certificate, INATRADE;
- the titles of official documents ("Certificate of Analysis", "Report of Inspection", "Equipment Interchange Receipt") and the generated PDFs, which stay in English so that the screen matches the document;
- number notation: a point for decimals and a comma for thousands (1,234.5) in both languages.

How it works: the screens are written in English. When Indonesian is selected, `src/i18n/runtime.ts` loads the dictionary `src/i18n/id.json` (about 3,000 entries; a separate download of about 67 kB gzip that the PWA caches for offline use). It then translates the page text and the `placeholder`, `title`, `aria-label` and `alt` attributes as they appear. Entries are keyed by the exact English text. `{0}`, `{1}` mark parts that change, such as counts or names. What people type into inputs and text areas, code blocks and anything marked `data-no-translate` are left alone. Records are always stored in English, so switching language never changes saved data, a filter value or a PDF.

To translate a new string, add `"English text": "Teks Indonesia"` to `src/i18n/id.json`. A string without an entry appears in English.

## How it works

- **Virtual backend** (`src/api/`): the business rules live here, independent of the screens. They cover pricing, dispatch eligibility, the QA evidence gate, the auto-invoice, SLAs, KPIs, customer data scoping and simulated integration messages. Every write goes through one transaction function (`commit` in `src/store/db.ts`), which updates the in-memory store and writes an audit trail.
- **Persistence:** the store (zustand) is saved to IndexedDB (`marine-one-demo`).
- **Cross-tab sync:** changes are broadcast to other tabs with `BroadcastChannel`. You can open CC, SIM and DEV in separate windows and see updates appear live. One "leader" tab runs the simulated AIS feed and the SLA monitor.
- **DEV device model:** each surveyor device keeps its own work orders, drafts, evidence and upload queue. Offline mode and poor connectivity can be simulated, and the queue replays in order with SOS first.
- **Device storage:** anything put in the upload queue (photo, report, SOS, status change, draft save) is written to IndexedDB before the screen says it is saved; ordinary edits such as typing are written at most every 350 ms. If a write fails, for example because the device is full, the app shows a red warning instead of the confirmation and keeps the item in memory until the next write succeeds. If the browser cannot use IndexedDB at all (as in some private windows, or with site data blocked), the demo runs in memory only: DEV never says "saved on device" and gives the reason in the sync centre, and the other screens show a banner that nothing is kept after the tab is closed. When DEV opens it asks the browser to keep its data when space runs low (`navigator.storage.persist()`); the sync centre shows the answer and can ask again.
- **Documents:** PDFs (work order, field report, EIR, draft survey report, COA, certificate, invoice, LS/LHV/ROI export documents) are generated in the browser with jsPDF. Each carries the SUCOFINDO logo, Job ID, document number and the demo watermark; the electronically approved ones also carry a QR verification code. The ROI is a form for wet-ink signatures (one box per party, with a stamp area) and has no electronic approval line and no QR code.
- **Map:** an offline GeoJSON (`src/data/geo/region.json`) drawn with d3-geo and d3-zoom, so no tile service is needed.

```
src/
  api/        business rules (jobs, pricing, field, qa, lab, billing, complaints, kpi, access, system)
  store/      in-memory store, IndexedDB persistence, sessions, DEV device state
  data/       types, checklists, service forms, seed generator, map data
  cc/ sim/ dev/  the three applications
  pages/      entry, demo login, demo guide, verification page
  i18n/       language switch, Indonesian dictionary and the on-screen translator
  ui/         shared components (diagram, timeline, evidence, documents, toasts)
  pdf/        PDF builders
  lib/        clock, formatting, draft survey calculation, simulated hydrostatics, SHA-256
tests/e2e/    browser checks (Playwright scripts)
```

## ERP classification and the SIMLAB link

Order Hub is the orchestrator; ERP owns the classification master; SIMLAB owns the laboratory work. One Job ID and one set of ERP codes travel through all three, so an order is never re-keyed in SIMLAB.

```mermaid
sequenceDiagram
  participant OH as Order Hub (CC)
  participant ERP
  participant SL as SIMLAB
  participant DEV
  participant QA as QA/QC (CC)
  OH->>ERP: POST /sales-orders (Job ID, ERP classification, price lines)
  ERP-->>OH: ERP sales order no.
  OH->>SL: POST /analysis-requests (Job ID, ERP SO no., same ERP codes, parameters)
  SL-->>OH: SIMLAB request no.
  DEV->>SL: POST /analysis-requests/{id}/samples (sample no., seal, mass)
  SL-->>OH: webhooks: sample.received → preparation → analysis → verification
  SL-->>OH: webhook coa.issued (results, COA no.; COA PDF fetched from SIMLAB)
  OH->>QA: customer document package (field report + COA)
  QA->>OH: approve → e-Certificate, package released to the SIM portal
  OH->>ERP: invoice when the job is closed
```

- **One classification, captured once.** Bidang Jasa fills the ERP Order Type; Objek Komoditi ERP is limited to the chosen Kelompok Komoditi ERP. Orders created in the Order Hub must have it; orders from the SIM portal get it from operations in the confirmation dialog. The same four codes go to the ERP sales order and to the SIMLAB analysis request.
- **ERP first, then SIMLAB.** The SIMLAB request carries the ERP sales-order number, so that SIMLAB can link to the existing ERP order instead of opening another one.
- **Idempotent messages.** The Job ID is the idempotency key for the sales order and the analysis request, and the sample number for the sample registration, so a retry never creates a duplicate.
- **Outages.** If ERP or SIMLAB is unreachable, confirmation and field submission still go through; the messages are queued and sent on restore, the numbers are filled in, and a late ERP number is sent to SIMLAB with `PATCH /analysis-requests/{id}`.
- **Changes.** Editing a confirmed order updates both systems; adding or removing a laboratory service opens or cancels the SIMLAB request; cancelling the order cancels both.
- **Recommended for production:** synchronise the ERP master to Order Hub and SIMLAB (rather than keeping copies by hand), and run a daily reconciliation of Job ID ↔ ERP sales order ↔ SIMLAB request.

Two alternatives were considered and not chosen: routing everything through ERP (SIMLAB would wait on ERP for every order), and letting SIMLAB create the ERP order (two systems would create ERP orders, which invites duplicates). The endpoint names, payloads and webhook events above are a proposed design, not SIMLAB's or ERP's documented API, and the codes in the dropdowns are demo master data.

## What is simulated, and how the screen says so

| Area | In this prototype | Label |
| --- | --- | --- |
| SIMLAB, e-Certificate, ERP, AIS, INATRADE | Messages are written to an in-browser integration log, with latency, outages and retries | "simulated" next to every reference number and system name |
| Virtual-account payments | Fictional numbers; payments are recorded by hand in Finance | "DEMO – DO NOT PAY" |
| GPS | Uses the device's location when the browser permits it; otherwise falls back to a simulated position | "SIMULATED GPS" with the reason |
| AI draft reading | Returns a plausible suggestion from a sample image; the surveyor must verify it before applying | "Simulated AI feature" |
| Hydrostatics | Demo tables, not vessel data. The calculation follows the usual draft-survey steps (mean of means, trim corrections, density correction, deductibles) but **has not been validated against any certified procedure** | "SIMULATED demo table – not vessel data" |
| SOS | Delivered only inside Marine One: no SMS, call, radio or e-mail | "Demonstration mode" panel |
| SIMLAB progress, results and COA | The SIMLAB updates are played with a demo control; results are generated values | "Demo control" in the Laboratory screen; "Issued by SIMLAB (simulated)" on the COA |
| ERP master data | Bidang Jasa, ERP Order Type, Kelompok and Objek Komoditi ERP codes are placeholders | "Demo master data" under the fields |
| Tariffs | Per-unit tariffs from the table supplied for this demo | Note in CC → Settings → Tariffs |
| Customers, vessels, people | Fictional | Company names end in "(Demo)" |

## Known limitations

- **Verification needs the same browser.** `#/verify` looks documents up in the local database, so a QR code scanned on another device will not find them. A production system needs a server-side document registry.
- **Data is per browser.** Each browser profile keeps its own copy of the data; there is no shared multi-user backend. Clearing site data resets the demo.
- **Demo sign-in only.** Roles are enforced in the screens and in the browser-side rules layer, which is not a security boundary.
- **ISO 6346:** container numbers are checked for format only; the check digit is not validated. The featured container DEMU 123456-7 would fail a check-digit test (the computed digit is 0).
- **The SIMLAB and ERP interfaces are assumed.** The endpoints, payloads and status names were designed for this prototype; they were not taken from SIMLAB's user manual or API documentation, or from the ERP's. Map them to the real interfaces before building.
- **ERP master codes are placeholders.** The Bidang Jasa, ERP Order Type and commodity lists must be replaced by the real ERP master (the same list SIMLAB uses).
- **Tariff units were partly assumed.** The supplied table gives one price per unit but does not name the unit. Container condition and stuffing are priced per box, LPG and LNG per transfer, and every other service per survey. Cargo tally is confirmed as one price per survey. For coal sampling and liquid cargo Q&Q, the table's prices equal the earlier per-MT tariffs times 50,000 and 5,000 MT, so they are also taken as one price per survey whatever the tonnage. Orders for these three services still record the cargo quantity. The engine still supports tiers and a minimum charge, but the supplied tariffs use neither.
- **Portal share** counts orders submitted through SIM. It does not measure how many jobs customers actually track on the portal, and no target is set for it.
- **ROI signatures are recorded, not verified.** Marine One stores which wet-ink signatures operations ticked and the uploaded scan; it cannot check that a handwritten signature is genuine. The default list of signing parties (surveyor, master, shipper, buyer) is an assumption and can be edited per ROI. Scans over 1.5 MB keep only their file name in demo mode.
- **Indonesian wording has not been reviewed.** The dictionary was written for this prototype and has not been checked by a professional translator or against SUCOFINDO's own Indonesian terminology. Screens added later without dictionary entries appear in English.
- **PDF fonts:** the PDFs use the standard PDF fonts, so characters outside Western European Latin (e.g. Δ, Σ) are written out ("Delta", "Sum").
- **Keeping offline data depends on the browser.** The app asks for persistent storage, but cannot force it: Chromium decides on its own criteria (for example, whether the app is installed), and Firefox asks the user. Safari's behaviour has not been tested. Without it, the browser may delete data that is not yet synced when the device runs low on space.
- **"Killed" was simulated.** The offline check kills the Chromium tab (a renderer crash, which skips the page-closing events) right after "saved on device". An app stopped by Android or iOS on a real phone has not been tested.
- **Browser coverage:** tested only in Chromium, at 1440×900, 1024×768 and 390×844 (the DEV header also at 320–768 px wide). Safari, Firefox and physical devices have not been tested.

## Testing

```bash
npm test
```

There are 75 unit tests:
- draft survey calculation;
- seed consistency, including a check that the seed does not depend on the time of day;
- the SHA-256 fallback, checked against Node's crypto;
- pricing: every row of the tariff table, per-box and per-survey pricing, the key-account rate and VAT, and the cargo quantity that coal, liquid cargo and tally orders still require;
- dispatch candidate ordering, complaint resolution (with or without a note) and the ROI workflow;
- the DEV device storage: queued work is in storage before it is confirmed, changes made together go into one write, the queue and last save time come back after a restart, a failed write is reported rather than confirmed, nothing is confirmed when the browser has no usable storage, typing is still written in batches, and the persistent-storage request;
- the ERP classification and the SIMLAB link: required fields, matching codes on the ERP sales order and the SIMLAB request, outage queue and retry, edit and cancel sync, SIMLAB progress and the COA hand-over to QA/QC;
- the translator: exact matches, variable parts, plurals, lists, guards against wrong partial matches, and a check of every dictionary entry.

```bash
npm run typecheck
```

The browser checks in `tests/e2e/` use Playwright, which is deliberately not a project dependency. To run them, install it once:

```bash
npm i --no-save playwright
```

```bash
npx playwright install chromium
```

Start `npm run preview`, then run each check:

```bash
node tests/e2e/smoke.cjs
```

```bash
node tests/e2e/featured.cjs
```

```bash
node tests/e2e/draft-survey.cjs
```

```bash
node tests/e2e/secondary.cjs
```

```bash
node tests/e2e/offline.cjs
```

Screenshots and downloaded PDFs go to `test-results/`. Set `BASE` to test another address. The checks select elements by their English text, so run them with the language set to English (the default). Latest results:

| Check | Result |
| --- | --- |
| Smoke | 51 routes |
| Featured flow | 17 checkpoints, covering the 20 guide steps plus the blocked-approval case |
| Draft survey flow | 13 checkpoints, including the SIMLAB progress updates, the COA from SIMLAB and the customer document package |
| Secondary features | 15 checkpoints: reset, SIM order, integration outage, complaints (reply, internal resolution, close), offline SOS, verification, demo guide |
| Offline safety | 8 checkpoints: the persistent-storage request, a photo and an SOS taken offline that are still queued after the tab is killed right after the confirmation, the storage-full warning, the DEV header at 320–768 px in English and Indonesian, delivery of the recovered queue, and a browser without usable storage, where nothing is confirmed as saved |

All five passed with zero console errors.

## Deployment

- `npm run build` writes static files to `dist/`. The base path is relative and routing is hash-based, so you can host the folder on any static host or in a sub-folder (GitHub Pages, Netlify, S3, IIS, Nginx) without rewrite rules.
- Serve it over **HTTPS**. The service worker (installable PWA, offline after first load), geolocation, Web Crypto and the persistent-storage request all need a secure context; `localhost` counts as one. Over plain HTTP the app still works, but GPS falls back to the labelled simulated position, evidence hashes are computed in script, and the sync centre shows persistent storage as not available. Test the DEV offline behaviour on a phone over HTTPS for the same reason, not at a local network address over HTTP.
- Each viewer gets their own copy of the demo data. For a board presentation on one laptop, use the Demo guide's device previews, or open CC, SIM and DEV in separate windows of the same browser.

## Sources and attributions

- **SUCOFINDO name and logo:** the logo files were taken from the presentation material supplied for this project. They are trademarks of PT SUCOFINDO, used here only for this internal prototype.
- **I-Marine Banjarmasin:** the legacy records in vessel history are simulated examples inspired by the I-Marine 2023 innovation deck. They are not real survey records.
- **Map:** country outlines from Natural Earth (public domain) via the `world-atlas` package. They are pre-generated, and `npm run geo` rebuilds them.
