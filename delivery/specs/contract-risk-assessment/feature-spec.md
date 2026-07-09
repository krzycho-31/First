# Feature Specification: Contract Risk Assessment

**Status:** Draft  
**Epic:** [`delivery/epics/contract-risk-assessment-epic.md`](../../epics/contract-risk-assessment-epic.md)  
**Last updated:** 2025-07-14  
**Owner:** <!-- TBD -->

---

## 1. Goal and Expected Outcome

Enable procurement managers, legal reviewers, and operations leads to upload or paste a contract and receive an automated risk assessment within 60 seconds. The assessment identifies indemnity clauses, provides a plain-language summary of each, assigns a risk level per clause, and derives an overall risk score using a worst-case roll-up rule.

Users can record a disposition (accept, flag for review, or dismiss) against each finding. Dispositions persist across sessions and are included in an exportable PDF summary report.

The expected outcome is a consistent, self-serve first-pass review that reduces reliance on legal resources for routine contract screening.

---

## 2. Target Users and Scenarios

| User | Scenario |
|---|---|
| **Procurement Manager** | Uploads a supplier contract before escalating to legal; needs a risk score and clause summaries to decide whether escalation is warranted. |
| **Legal Reviewer** | Pastes contract text to get an AI-assisted first pass; reviews and dispositions findings before exporting a report for sign-off. |
| **Operations Lead** | Uploads a contract before a signing deadline; needs to understand indemnity exposure without legal support. |

---

## 3. Scope and Out of Scope

### In Scope (v1)
- Contract ingestion via file upload (PDF, DOCX) or plain-text paste
- Detection and highlighting of indemnity clauses
- Plain-language summary for each flagged indemnity clause
- Per-clause risk level (Low / Medium / High)
- Overall risk score derived by worst-case roll-up: if any clause is High → overall is High; else if any clause is Medium → overall is Medium; else Low
- User dispositions per finding: Accept, Flag for Review, Dismiss
- Dispositions persisted permanently (survive page refresh and session end)
- PDF export containing: overall risk score, flagged clauses, plain-language summaries, and recorded dispositions
- Disposition history visible in the export (user identity, action, timestamp per disposition)

### Out of Scope (v1)
- Clause categories other than indemnity
- Multi-party redlining or negotiation workflows
- Integration with contract lifecycle management (CLM) systems
- Legal advice or jurisdiction-specific legal interpretation
- User-configurable clause categories or risk weights
- Inline annotation of the full contract document in the export

---

## 4. Functional Requirements

### FR-01 — Contract Ingestion
A user can submit a contract for analysis by either:
- (a) uploading a file in PDF or DOCX format up to 20 MB, or
- (b) pasting plain text into an input field.

Only one submission method is active per analysis session.

### FR-02 — Indemnity Clause Detection
The system identifies all indemnity clauses present in the submitted contract and presents them as a list of findings. Each finding references the source location of the clause — the page number for file uploads, or a visible position indicator for pasted text.

### FR-03 — Plain-Language Clause Summary
Each identified indemnity clause finding includes a plain-language summary that describes, in non-legal terms, what obligation or risk the clause creates.

### FR-04 — Per-Clause Risk Level
Each finding is assigned a risk level of Low, Medium, or High. The risk level is displayed alongside the clause summary.

### FR-05 — Overall Risk Score
The system displays a single overall risk score (Low, Medium, or High) computed as follows:
- High if one or more findings are rated High
- Medium if no findings are High but one or more are Medium
- Low if all findings are Low, or if no findings are detected

### FR-06 — User Dispositions
For each finding, an authenticated user can record exactly one disposition: **Accept**, **Flag for Review**, or **Dismiss**. A user can change their disposition at any time; only the most recent disposition is active.

### FR-07 — Disposition Persistence
Recorded dispositions are stored permanently. They are visible when the user returns to the same analysis session after closing the browser or ending their session.

> **Note:** Permanent retention is contingent on OQ-03 (retention policy). If a retention policy is adopted, this requirement and NFR-05 will need updating. Account deletion behaviour is also unresolved.

### FR-08 — PDF Export
A user can export a PDF report for any completed analysis. The report contains:
1. Document name and submission timestamp
2. User identity (name or email of the user who ran the analysis)
3. Overall risk score
4. For each finding: clause text excerpt, plain-language summary, risk level, and the most recent disposition (including the user who recorded it and the timestamp)

### FR-09 — Plain-Text Input Size Limit *(pending OQ-05)*
If a maximum character limit applies to the plain-text paste input, the system must reject submissions exceeding that limit before analysis begins and display a message stating the limit.

---

## 5. Non-Functional Requirements

| ID | Requirement | Measurable Threshold |
|---|---|---|
| NFR-01 | **Analysis latency** | Time from submission to display of the first finding (or a "no findings" result) must be ≤ 60 seconds for documents up to 20 pages / 10,000 words under normal load. |
| NFR-02 | **Risk score consistency** | Identical contract text submitted independently by two different users must produce the same set of findings and the same overall risk score ≥ 95% of the time across 100 test pairs. |
| NFR-03 | **File upload size limit** | Files larger than 20 MB must be rejected before upload completes, with a user-visible error message. |
| NFR-04 | **Export availability** | The PDF export must be available for download within 10 seconds of the user requesting it for analyses with ≤ 50 findings. |
| NFR-05 | **Disposition durability** *(validated by AC-10 and AC-10b)* | A recorded disposition must remain visible after the user clears browser cache, uses a different browser, or returns after 30 days. |
| NFR-06 | **Supported file types** | PDF and DOCX are the only accepted upload formats. Uploading any other file type must produce a clear rejection message before processing begins. |

---

## 6. Acceptance Criteria

### AC-01 — File upload accepted (FR-01a)
**Given** a user is on the contract submission screen  
**When** they upload a DOCX or PDF file ≤ 20 MB  
**Then** the system accepts the file and begins analysis without an error message

### AC-02 — Oversized file rejected (FR-01a, NFR-03)
**Given** a user attempts to upload a file larger than 20 MB  
**When** the upload is initiated  
**Then** the system rejects the file before processing begins and displays an error message stating the size limit

### AC-03 — Unsupported file type rejected (FR-01a, NFR-06)
**Given** a user attempts to upload a file that is not PDF or DOCX (e.g. .txt, .png, .xlsx)  
**When** the upload is initiated  
**Then** the system rejects the file and displays a message identifying the accepted formats

### AC-04 — Plain-text paste accepted (FR-01b)
**Given** a user pastes contract text into the input field  
**When** they submit for analysis  
**Then** the system begins analysis using the pasted text without an error message

### AC-05a — Indemnity clauses detected and located (FR-02)
**Given** a contract containing at least one indemnity clause has been submitted  
**When** analysis completes  
**Then** each indemnity clause appears as a distinct finding with its source location displayed (page number for uploads; a visible position indicator for pasted text)

### AC-05b — Finding summary and risk level (FR-03, FR-04)
**Given** a contract containing at least one indemnity clause has been submitted  
**When** analysis completes  
**Then** each finding displays a plain-language summary and a risk level of Low, Medium, or High

### AC-06 — No findings result (FR-05)
**Given** a contract containing no indemnity clauses has been submitted  
**When** analysis completes  
**Then** the system displays an overall risk score of Low and a message indicating no findings were detected

### AC-07 — Overall risk score — worst-case roll-up (FR-05)
**Given** a completed analysis where at least one finding is rated High  
**When** the user views the results  
**Then** the overall risk score displayed is High, regardless of the risk levels of other findings

**Given** a completed analysis where no findings are High but at least one is Medium  
**When** the user views the results  
**Then** the overall risk score displayed is Medium

**Given** a completed analysis where all findings are Low  
**When** the user views the results  
**Then** the overall risk score displayed is Low

### AC-08 — Disposition recorded and displayed (FR-06)
**Given** a completed analysis with at least one finding  
**When** a user selects Accept, Flag for Review, or Dismiss on a finding  
**Then** that finding immediately displays the selected disposition

### AC-09 — Disposition change (FR-06)
**Given** a finding that already has a disposition recorded  
**When** the user selects a different disposition  
**Then** the finding displays the new disposition and the previous disposition is no longer shown as active

### AC-10 — Disposition persists across sessions (FR-07, NFR-05)
**Given** a user has recorded a disposition on a finding  
**When** the user ends their session and returns to the same analysis in a new session  
**Then** the previously recorded disposition is still displayed on that finding

### AC-10b — Disposition persists across browsers and time (FR-07, NFR-05)
**Given** a user recorded a disposition 30 days ago in browser A  
**When** they open the same analysis in a different browser  
**Then** the previously recorded disposition is still displayed on that finding

### AC-11a — PDF export structural content (FR-08)
**Given** a user has completed an analysis  
**When** they request a PDF export  
**Then** the downloaded PDF contains: document name, submission timestamp, user identity, and overall risk score

### AC-11b — PDF export per-finding content (FR-08)
**Given** a user has completed an analysis and recorded at least one disposition  
**When** they request a PDF export  
**Then** for each finding the PDF contains: clause text excerpt, plain-language summary, risk level, disposition label, the identity of the user who recorded the disposition, and the disposition timestamp

### AC-12 — PDF export with no dispositions (FR-08)
**Given** a user has completed an analysis but recorded no dispositions  
**When** they request a PDF export  
**Then** the downloaded PDF contains all findings with their summaries and risk levels, and each finding's disposition column is blank or labelled "None"

### AC-13 — Export latency (FR-08, NFR-04)
**Given** a completed analysis with ≤ 50 findings  
**When** the user requests a PDF export  
**Then** the file is available for download within 10 seconds

### AC-14 — Analysis latency (NFR-01)
**Given** a contract of up to 20 pages / 10,000 words is submitted  
**When** the user submits for analysis  
**Then** the first finding (or a "no findings" result) is displayed within 60 seconds

---

## 7. Assumptions and Open Questions

### Assumptions
| # | Assumption |
|---|---|
| A-01 | Users are authenticated before accessing the contract submission screen. Anonymous access is not supported in v1. |
| A-02 | "Indemnity clause" is defined as any clause containing indemnification, hold-harmless, or indemnify language. The exact detection logic is an implementation detail but must satisfy AC-05a and AC-07. |
| A-03 | "Document name" in the export refers to the uploaded filename for file submissions, and a user-provided or auto-generated label for pasted text. |
| A-04 | The 20-page / 10,000-word threshold in NFR-01 applies to the extracted text content, not the raw file size. |
| A-05 | A "session" in FR-07 and NFR-05 means an authenticated user account, not a browser session. |

### Open Questions
| # | Question | Owner |
|---|---|---|
| OQ-01 | What constitutes a "High" vs "Medium" vs "Low" risk level for an indemnity clause? Is there a documented rubric, or is this determined by the AI model? **Blocks architecture.** | <!-- Product Owner --> |
| OQ-02 | Can multiple users act on the same analysis (e.g. legal reviewer dispositions findings that a procurement manager submitted)? If so, whose disposition takes precedence? **Blocks data model.** | <!-- Product Owner --> |
| OQ-03 | Is there a retention policy for stored analyses and dispositions? After how long, if ever, are they deleted? Impacts FR-07 and NFR-05. | <!-- Legal / Compliance --> |
| OQ-04 | What label or identifier represents "user identity" in the export — display name, email address, or employee ID? **Blocks export design.** | <!-- Product Owner --> |
| OQ-05 | Should the plain-text paste input enforce a maximum character count? If so, what is the limit? Resolving this completes FR-09. | <!-- Product Owner --> |
