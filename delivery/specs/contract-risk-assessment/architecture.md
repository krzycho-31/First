# Architecture: Contract Risk Assessment

**Status:** Draft  
**Spec source:** [`delivery/specs/contract-risk-assessment/feature-spec.md`](./feature-spec.md)  
**Last updated:** 2025-07-14  

---

## 1. Purpose

This document describes the MVP architecture for the Contract Risk Assessment feature. It provides enough structural definition to begin implementation while remaining consistent with the constraints and scope established in the feature spec.

The system allows users to submit a contract (file upload or pasted text), receive an automated indemnity clause analysis, record dispositions against findings, and export a PDF report.

---

## 2. System Context

The application is a self-contained single-user-at-a-time web tool. There are no external integrations, authentication services, or background job queues in scope for MVP.

```
┌─────────────────────────────────────────────────────┐
│                    Browser (React)                   │
│  - Contract submission UI                            │
│  - Analysis results / findings view                  │
│  - Disposition controls                              │
│  - PDF export trigger                                │
└────────────────────┬────────────────────────────────┘
                     │ HTTP (REST-style JSON)
┌────────────────────▼────────────────────────────────┐
│               Backend (Node.js)                      │
│  - Contract ingestion & text extraction              │
│  - Risk analysis (simulated AI)                      │
│  - Disposition storage                               │
│  - PDF report generation                             │
└────────────────────┬────────────────────────────────┘
                     │
        ┌────────────┴────────────┐
        │                         │
┌───────▼───────┐       ┌─────────▼──────────┐
│   SQLite DB   │       │  Local File System  │
│  (analyses,   │       │  (uploaded files,   │
│  findings,    │       │   exported PDFs)    │
│  dispositions)│       └────────────────────┘
└───────────────┘
```

**Boundary notes:**
- The browser communicates with the Node.js backend only; it does not talk to the database or file system directly.
- The Node.js process owns all reads and writes to both SQLite and the local file system.
- No external services, CDNs, queues, or cloud storage are involved.

---

## 3. Major Components

| Component | Layer | Technology |
|---|---|---|
| Contract Submission UI | Frontend | React |
| Analysis Results UI | Frontend | React |
| Disposition UI | Frontend | React |
| API Layer | Backend | Node.js (HTTP server) |
| Document Reader | Backend | Node.js (simulated extraction) |
| Risk Analyser | Backend | Node.js (simulated AI) |
| PDF Generator | Backend | Node.js |
| Data Store | Persistence | SQLite |
| File Store | Persistence | Local application folder |

---

## 4. Component Responsibilities and Boundaries

### 4.1 Contract Submission UI
- Presents two mutually exclusive input paths: file upload and plain-text paste (FR-01).
- Enforces the 20 MB file size limit and PDF/DOCX type restrictions client-side before sending the request, with clear error messages (NFR-03, NFR-06, AC-02, AC-03).
- Enforces the plain-text character limit client-side if/when OQ-05 is resolved (FR-09).
- Does **not** perform any analysis or extraction logic.

### 4.2 Analysis Results UI
- Displays the overall risk score with worst-case roll-up label (FR-05).
- Displays the list of findings, each showing: clause excerpt, source location, plain-language summary, risk level (FR-02, FR-03, FR-04).
- Shows the disposition state per finding (FR-06).
- Provides the PDF export trigger (FR-08).
- Fetches and re-renders persisted dispositions on load to satisfy cross-session durability (FR-07, AC-10, AC-10b).

### 4.3 Disposition UI
- Renders Accept / Flag for Review / Dismiss controls per finding.
- Sends disposition changes to the backend immediately on selection; does not buffer locally.
- Reflects the most recent active disposition only (FR-06, AC-09).
- Does **not** own disposition state — it reads state from what the backend returns.

### 4.4 API Layer (Node.js HTTP server)
- Receives contract submissions (multipart for files, JSON for text).
- Orchestrates the Document Reader → Risk Analyser pipeline and persists the result.
- Handles disposition create/update requests.
- Handles PDF export requests by invoking the PDF Generator and returning the file.
- Enforces the 20 MB server-side size limit as a defence-in-depth check (NFR-03).
- Is the single point of entry to the data store and file store.

### 4.5 Document Reader
- Accepts a file path (for uploads) or a plain-text string.
- For PDF/DOCX files: uses a simulated extraction approach that returns representative plain text for MVP. Real document parsing is out of scope.
- Returns extracted text and, for file inputs, a page-number mapping so findings can reference source locations (FR-02, AC-05a).
- Has no knowledge of risk analysis.

### 4.6 Risk Analyser
- Receives extracted text from the Document Reader.
- Identifies indemnity clauses — any clause containing indemnification, hold-harmless, or indemnify language (spec Assumption A-02).
- For each identified clause: produces a plain-language summary and assigns a risk level of Low, Medium, or High.
- Applies the worst-case roll-up rule to produce the overall risk score (FR-05).
- For MVP, risk level assignment is simulated (rule-based or mock). The rubric for High/Medium/Low is an open question (OQ-01); the implementation must satisfy AC-07 once that rubric is defined.
- Returns a structured findings list to the API Layer.
- Has no knowledge of persistence or export.

### 4.7 PDF Generator
- Receives a fully assembled analysis record (findings + dispositions) from the API Layer.
- Renders the required report content: document name, submission timestamp, user identity, overall risk score, and per-finding details including disposition identity and timestamp (FR-08, AC-11a, AC-11b, AC-12).
- Writes the PDF to the local file store and returns the file path.
- Must complete within the 10-second export latency threshold for ≤ 50 findings (NFR-04, AC-13).
- Has no knowledge of HTTP or the database.

### 4.8 Data Store (SQLite)
- Stores analyses (submission metadata, extracted text, findings) and dispositions.
- Dispositions are stored with the acting user's identity and a timestamp to support the export history requirement (FR-08, AC-11b).
- Only one disposition per finding is active at any time; the data model must support overwriting or superseding previous dispositions (FR-06, AC-09).
- Provides the durability required by NFR-05 and AC-10b independently of browser state.

### 4.9 File Store (Local application folder)
- Stores uploaded contract files under a stable path referenced by the analysis record.
- Stores generated PDF exports.
- No automatic cleanup is implemented in MVP; retention policy (OQ-03) will drive any future cleanup logic.

---

## 5. Data Flow

### 5.1 Contract Submission and Analysis

```
User submits contract (file or text)
        │
        ▼
[Submission UI] — validates size/type → rejects early if invalid
        │ HTTP POST (multipart or JSON)
        ▼
[API Layer] — writes file to File Store (if upload)
        │
        ▼
[Document Reader] — extracts text + page mapping
        │
        ▼
[Risk Analyser] — produces findings list + overall score
        │
        ▼
[API Layer] — persists analysis + findings to SQLite
        │ HTTP response (analysis ID + findings)
        ▼
[Results UI] — renders findings and overall score
```

### 5.2 Disposition Recording

```
User selects a disposition on a finding
        │ HTTP POST/PUT (finding ID, disposition value)
        ▼
[API Layer] — writes/updates disposition in SQLite
             (user identity, timestamp recorded)
        │ HTTP response (updated disposition)
        ▼
[Disposition UI] — updates displayed disposition state
```

### 5.3 Session Resume (Persistence)

```
User returns to a previously analysed contract
        │ HTTP GET (analysis ID)
        ▼
[API Layer] — reads analysis + findings + active dispositions from SQLite
        │ HTTP response
        ▼
[Results UI] — renders findings with previously recorded dispositions
              (satisfies FR-07, NFR-05, AC-10, AC-10b)
```

### 5.4 PDF Export

```
User requests PDF export
        │ HTTP GET (analysis ID)
        ▼
[API Layer] — reads full analysis record from SQLite
        │
        ▼
[PDF Generator] — assembles report, writes PDF to File Store
        │ returns file path
        ▼
[API Layer] — streams file to browser
        │
        ▼
Browser — downloads PDF
```

---

## 6. Cross-Cutting Requirements

### 6.1 Analysis Latency (NFR-01)
The pipeline from submission to first finding display must complete within 60 seconds for documents up to 20 pages / 10,000 words. The simulated Document Reader and Risk Analyser must be designed to not introduce artificial delays that would breach this threshold.

### 6.2 Risk Score Consistency (NFR-02)
The Risk Analyser must be deterministic: identical input text must produce identical findings and the same overall score ≥ 95% of the time. This rules out any non-deterministic sampling in the analysis logic for MVP.

### 6.3 Disposition Durability (NFR-05)
All disposition state is owned by SQLite, not the browser. The frontend must load disposition state from the backend on every session start and must not cache dispositions in browser storage.

### 6.4 Export Latency (NFR-04)
PDF generation must complete within 10 seconds for analyses with ≤ 50 findings. The PDF Generator must operate synchronously within the request cycle for MVP; no background job or polling is needed at this scale.

### 6.5 Error Visibility
File validation errors (size, type) and text limit violations must produce user-visible messages before any processing begins (AC-02, AC-03, FR-09). The UI components own the display of these messages; the API Layer provides a secondary enforcement point.

---

## 7. Key Architecture Decisions

| # | Decision | Rationale | Spec Traceability |
|---|---|---|---|
| AD-01 | SQLite as the sole persistence layer | Sufficient for single-instance MVP; no concurrent multi-user write load expected. Avoids infrastructure overhead. | NFR-05, FR-07 |
| AD-02 | Simulated document extraction (no real PDF/DOCX parsing library) | Real document intelligence is out of scope for MVP. Simulation satisfies the extraction contract so the rest of the pipeline can be built and tested. | FR-01, FR-02 |
| AD-03 | Simulated AI risk analysis (rule-based or mock output) | OQ-01 (the risk rubric) is unresolved. A simulated analyser allows the full pipeline to be validated end-to-end while the rubric is defined. | FR-02–FR-05, OQ-01 |
| AD-04 | PDF export generated synchronously per request | ≤ 50 findings at 10-second SLA is achievable synchronously. A background job queue would add unnecessary complexity. | NFR-04, AC-13 |
| AD-05 | File size and type validation at both UI and API Layer | Defence in depth. The UI provides immediate feedback; the API Layer prevents malformed requests from bypassing the browser. | NFR-03, NFR-06 |
| AD-06 | No authentication or RBAC in MVP | Explicitly excluded from MVP constraints. Disposition ownership ("user identity") will use a placeholder or a simple name/label field. Impacts OQ-04. | Spec Section 3 Out of Scope, OQ-04 |
| AD-07 | Disposition state is server-owned, not browser-owned | Browser cache and session clearing must not affect disposition visibility (AC-10b). Only SQLite can satisfy this. | NFR-05, FR-07 |
| AD-08 | Single active disposition per finding (overwrite model) | The spec requires only the most recent disposition to be active (FR-06, AC-09). History for the export is captured via timestamp on each write, not by accumulating rows. | FR-06, FR-08, AC-09 |

---

## 8. Assumptions and Decisions for Human Review

The following items carry open questions or deferred decisions from the feature spec that will affect implementation. These must be resolved before the relevant components can be fully built.

| # | Item | Impact | Source |
|---|---|---|---|
| R-01 | **Risk rubric undefined (OQ-01):** The criteria for Low / Medium / High risk level assignment are not specified. The Risk Analyser will use a placeholder rubric for MVP. The real rubric must be defined and substituted before production use. | Risk Analyser logic, AC-07, NFR-02 | OQ-01 |
| R-02 | **Multi-user disposition model (OQ-02):** The spec does not resolve whether multiple users can disposition the same analysis. The MVP data model assumes a single active disposition per finding with no user-conflict resolution. If shared access is required, the disposition model needs revision. | Data Store, Disposition UI | OQ-02 |
| R-03 | **User identity representation (OQ-04):** The export requires a user identity label (FR-08). Without authentication, the MVP will use a static placeholder (e.g. "Current User") or prompt for a name. This must be replaced when identity is properly resolved. | PDF Generator, FR-08, AC-11a, AC-11b | OQ-04 |
| R-04 | **Plain-text character limit (OQ-05):** FR-09 is pending a decision on whether a character cap applies. The Submission UI component should be built to accept an optional limit that can be activated without structural change. | Submission UI, FR-09 | OQ-05 |
| R-05 | **Retention policy (OQ-03):** Analyses and files are stored indefinitely in MVP. If a retention policy is adopted, both the File Store and SQLite will require cleanup logic and FR-07 / NFR-05 will need updating. | File Store, Data Store, FR-07, NFR-05 | OQ-03 |
| R-06 | **Real document extraction:** The Document Reader is simulated for MVP. Replacing it with real PDF/DOCX parsing is a distinct technical decision that will require library selection, character encoding handling, and updated source-location mapping. | Document Reader, FR-02, AC-05a | AD-02 |
