# Design: Contract Risk Assessment

**Status:** Draft  
**Spec source:** [`feature-spec.md`](./feature-spec.md)  
**Architecture source:** [`architecture.md`](./architecture.md)  
**Last updated:** 2025-07-14  

---

## 1. High-Level Design (HLD)

### 1.1 Main User Flow

The end-to-end user journey covers five stages: contract upload, queue/processing, report viewing, and finding review with disposition.

```
┌─────────────────────────────────────────────────────────────────────┐
│ STAGE 1 — Contract Submission                                        │
│                                                                      │
│  User opens the Contract Submission UI                               │
│  └─► Chooses an input method (mutually exclusive):                   │
│        (a) Upload a PDF or DOCX file (≤ 20 MB)     [FR-01a]         │
│        (b) Paste plain contract text                [FR-01b]         │
│  └─► UI validates file size and type before sending [NFR-03, NFR-06] │
│  └─► User submits the contract for analysis                          │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ STAGE 2 — Queued Processing (synchronous in MVP)                     │
│                                                                      │
│  The browser shows a "Processing…" state                             │
│  The backend runs the pipeline:                                      │
│    Document Reader  →  Risk Analyser  →  Persist to SQLite          │
│  A single analysis ID is returned when complete                      │
│  Total latency ≤ 60 s for ≤ 20 pages / 10 000 words  [NFR-01]       │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ STAGE 3 — Report Viewing                                             │
│                                                                      │
│  Analysis Results UI loads findings for the analysis ID              │
│  Displays:                                                           │
│    • Overall risk score (worst-case roll-up: High / Medium / Low)    │
│      [FR-05, AC-06, AC-07]                                           │
│    • Per-finding list — clause excerpt, source location, plain-      │
│      language summary, risk level                [FR-02, FR-03, FR-04]│
│    • Previously recorded dispositions (loaded from backend)          │
│      [FR-07, AC-10, AC-10b]                                          │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ STAGE 4 — Finding Review (Disposition)                               │
│                                                                      │
│  For each finding the user selects a disposition:                    │
│    Accept  |  Flag for Review  |  Dismiss          [FR-06]           │
│  Each selection is saved immediately to the backend                  │
│  Only the most recent disposition is active         [AC-08, AC-09]   │
│  Dispositions survive browser close / session end  [FR-07, NFR-05]  │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ STAGE 5 — PDF Export                                                 │
│                                                                      │
│  User triggers export from the Results UI          [FR-08]           │
│  Backend assembles the full record (findings + dispositions)         │
│  PDF is generated and streamed to the browser                        │
│  Available within 10 s for ≤ 50 findings           [NFR-04, AC-13]  │
│  Report includes: document name, timestamp, user identity,           │
│  overall score, per-finding detail with disposition history          │
│  [AC-11a, AC-11b, AC-12]                                             │
└─────────────────────────────────────────────────────────────────────┘
```

---

### 1.2 Main System Flow

The sequence below maps the five user stages onto the backend components defined in the architecture.

#### 1.2.1 Contract Submission and Analysis

```
Browser (Submission UI)
  │
  │  1. User picks file or pastes text
  │  2. UI enforces size / type rules (client-side)          [NFR-03, NFR-06, AD-05]
  │
  ├─► HTTP POST ──────────────────────────────────────────► API Layer
  │     (multipart for file upload; JSON for pasted text)       │
  │                                                              │  3. Write uploaded file
  │                                                              ├────────────────────────► File Store
  │                                                              │                          (stable path saved to DB)
  │                                                              │
  │                                                              │  4. Invoke Document Reader
  │                                                              ├────────────────────────► Document Reader
  │                                                              │                             │  Simulated extraction [AD-02]
  │                                                              │                             │  Returns: plain text + page mapping
  │                                                              │◄────────────────────────────┘
  │                                                              │
  │                                                              │  5. Invoke Risk Analyser
  │                                                              ├────────────────────────► Risk Analyser
  │                                                              │                             │  Simulated analysis [AD-03]
  │                                                              │                             │  Returns: findings list + overall score
  │                                                              │◄────────────────────────────┘
  │                                                              │
  │                                                              │  6. Persist analysis + findings
  │                                                              ├────────────────────────► SQLite
  │                                                              │
  │◄── HTTP 200 (analysis ID + findings payload) ───────────────┘
  │
  │  7. Results UI renders findings and overall score
```

#### 1.2.2 Disposition Recording

```
Browser (Disposition UI)
  │
  │  1. User selects a disposition on a finding
  │
  ├─► HTTP POST/PUT (finding ID, disposition value) ──────► API Layer
  │                                                              │
  │                                                              │  2. Write / overwrite disposition row in SQLite
  │                                                              │     Records: user identity placeholder, timestamp  [AD-08]
  │                                                              ├────────────────────────► SQLite
  │                                                              │
  │◄── HTTP 200 (updated disposition state) ────────────────────┘
  │
  │  3. Disposition UI reflects the new state immediately     [AC-08, AC-09]
```

#### 1.2.3 Session Resume

```
Browser (Results UI)
  │
  │  1. User returns to a previously analysed contract (by analysis ID)
  │
  ├─► HTTP GET (analysis ID) ─────────────────────────────► API Layer
  │                                                              │
  │                                                              │  2. Read analysis + findings + active dispositions
  │                                                              ├────────────────────────► SQLite
  │                                                              │
  │◄── HTTP 200 (full analysis record with dispositions) ────────┘
  │
  │  3. Results UI renders findings with persisted dispositions   [FR-07, AC-10, AC-10b]
```

#### 1.2.4 PDF Export

```
Browser (Results UI)
  │
  │  1. User clicks "Export PDF"
  │
  ├─► HTTP GET (analysis ID) ─────────────────────────────► API Layer
  │                                                              │
  │                                                              │  2. Read full analysis record
  │                                                              ├────────────────────────► SQLite
  │                                                              │
  │                                                              │  3. Invoke PDF Generator (synchronous) [AD-04]
  │                                                              ├────────────────────────► PDF Generator
  │                                                              │                             │  Assembles report content
  │                                                              │                             │  Writes PDF to File Store
  │                                                              │                             ├───────────────► File Store
  │                                                              │                             │  Returns file path
  │                                                              │◄────────────────────────────┘
  │                                                              │
  │                                                              │  4. Stream file to browser
  │◄── PDF file stream ─────────────────────────────────────────┘
  │
  │  5. Browser downloads the PDF                              [AC-11a, AC-11b, AC-12, AC-13]
```

---

### 1.3 Component Interactions

The table below summarises which components call which others, the direction of each interaction, and its purpose.

| Caller | Callee | Direction | Purpose |
|---|---|---|---|
| Submission UI | API Layer | → request | Send contract (file or text) for analysis |
| Results UI | API Layer | → request | Fetch analysis + findings + dispositions |
| Disposition UI | API Layer | → request | Record or update a disposition |
| Results UI | API Layer | → request | Trigger PDF export |
| API Layer | File Store | → write | Persist uploaded contract file |
| API Layer | Document Reader | → invoke | Extract text and page mapping from input |
| Document Reader | API Layer | ← return | Extracted text + page mapping |
| API Layer | Risk Analyser | → invoke | Analyse extracted text for indemnity clauses |
| Risk Analyser | API Layer | ← return | Findings list + overall risk score |
| API Layer | SQLite | → read/write | Persist and retrieve analyses, findings, dispositions |
| API Layer | PDF Generator | → invoke | Generate PDF for export |
| PDF Generator | File Store | → write | Save generated PDF file |
| PDF Generator | API Layer | ← return | File path of the generated PDF |
| API Layer | Browser | ← stream | Stream PDF file for download |

**Boundary rule (from architecture):** The browser has no direct access to SQLite or the File Store. All data access routes through the API Layer.

---

### 1.4 Data Movement Across Components

#### Contract input data path

| Step | Data | From → To |
|---|---|---|
| 1 | Raw file (PDF/DOCX) or pasted text | Browser → API Layer |
| 2 | Raw file written to disk | API Layer → File Store |
| 3 | File path or raw text | API Layer → Document Reader |
| 4 | Extracted plain text + page mapping | Document Reader → API Layer |
| 5 | Extracted text | API Layer → Risk Analyser |
| 6 | Findings list (clause excerpt, location, summary, risk level) + overall score | Risk Analyser → API Layer |
| 7 | Analysis record + findings | API Layer → SQLite |
| 8 | Analysis ID + findings payload | API Layer → Browser |

#### Disposition data path

| Step | Data | From → To |
|---|---|---|
| 1 | Finding ID + disposition value | Browser → API Layer |
| 2 | Disposition row (finding ID, value, user identity placeholder, timestamp) | API Layer → SQLite |
| 3 | Updated disposition state | API Layer → Browser |

#### PDF export data path

| Step | Data | From → To |
|---|---|---|
| 1 | Analysis ID | Browser → API Layer |
| 2 | Full analysis record (metadata + findings + active dispositions) | SQLite → API Layer |
| 3 | Assembled record | API Layer → PDF Generator |
| 4 | Generated PDF file | PDF Generator → File Store |
| 5 | File path | PDF Generator → API Layer |
| 6 | PDF binary stream | API Layer → Browser |

#### Session resume data path

| Step | Data | From → To |
|---|---|---|
| 1 | Analysis ID | Browser → API Layer |
| 2 | Analysis + findings + active dispositions | SQLite → API Layer |
| 3 | Full analysis payload | API Layer → Browser |

---

### 1.5 Traceability to the Spec

The table below maps each HLD element to its originating functional requirement, non-functional requirement, or acceptance criterion.

| HLD Element | Spec References |
|---|---|
| Submission UI — file upload path (PDF / DOCX, ≤ 20 MB) | FR-01a, NFR-03, NFR-06, AC-01, AC-02, AC-03 |
| Submission UI — plain-text paste path | FR-01b, AC-04, FR-09 (pending OQ-05) |
| Document Reader — text extraction + page mapping | FR-02, AC-05a, AD-02 |
| Risk Analyser — indemnity clause detection | FR-02, AC-05a, Assumption A-02 |
| Risk Analyser — plain-language summary per finding | FR-03, AC-05b |
| Risk Analyser — per-clause risk level (Low / Medium / High) | FR-04, AC-05b, OQ-01 |
| Risk Analyser — worst-case roll-up to overall score | FR-05, AC-06, AC-07 |
| Risk Analyser — deterministic output | NFR-02, AD-03 |
| Analysis latency ≤ 60 s | NFR-01, AC-14 |
| Results UI — overall risk score display | FR-05, AC-06, AC-07 |
| Results UI — per-finding list | FR-02, FR-03, FR-04 |
| Results UI — disposition state loaded from backend on session start | FR-07, NFR-05, AC-10, AC-10b, AD-07 |
| Disposition UI — Accept / Flag for Review / Dismiss controls | FR-06, AC-08 |
| Disposition UI — immediate save, no local buffer | FR-06, AC-08 |
| Disposition UI — single active disposition (overwrite model) | FR-06, AC-09, AD-08 |
| SQLite — disposition durability (survives browser clear / different browser) | FR-07, NFR-05, AC-10, AC-10b, AD-01, AD-07 |
| PDF Generator — report content (document name, timestamp, user identity, score) | FR-08, AC-11a |
| PDF Generator — per-finding content (excerpt, summary, risk level, disposition) | FR-08, AC-11b, AC-12 |
| PDF Generator — synchronous generation, ≤ 10 s for ≤ 50 findings | NFR-04, AC-13, AD-04 |
| API Layer — 20 MB server-side check (defence in depth) | NFR-03, AD-05 |
| No authentication / placeholder user identity | AD-06, OQ-04 |

---

## 2. Low-Level Design (LLD)

**Spec source:** [`feature-spec.md`](./feature-spec.md)  
**Architecture source:** [`architecture.md`](./architecture.md)

---

### 2.1 Data Model Overview

The system persists four kinds of data. Each kind maps directly to the persistence requirements in the spec and the architectural decision to use SQLite as the sole data store (AD-01).

#### Analysis

An analysis record captures everything created by a single contract submission. It is created once and never updated after the pipeline completes.

| Field | Description | Spec traceability |
|---|---|---|
| Analysis ID | Stable unique identifier, used as the key for all downstream queries | FR-07, AC-10 |
| Document name | Uploaded filename, or a user-provided/auto-generated label for pasted text | FR-08, AC-11a, A-03 |
| Submission timestamp | When the analysis was created | FR-08, AC-11a |
| Input method | File upload or plain-text paste | FR-01 |
| File path (nullable) | Path within the File Store for uploaded files; null for pasted text | AD-02, architecture §4.9 |
| Extracted text | Full plain-text content returned by the Document Reader | AD-02 |
| Overall risk score | Low / Medium / High, computed by worst-case roll-up | FR-05, AC-06, AC-07 |

**Invariants:**
- Overall risk score must always reflect the current worst-case roll-up of all findings stored against this analysis. It is derived at analysis creation time and is not modified afterward.
- A file-upload analysis must have a non-null file path; a pasted-text analysis must have a null file path.

#### Finding

A finding is one identified indemnity clause. Findings are created during analysis and are never modified.

| Field | Description | Spec traceability |
|---|---|---|
| Finding ID | Stable unique identifier, used as the disposition key | FR-06, AC-08 |
| Analysis ID | Foreign reference to the parent analysis | — |
| Clause excerpt | Verbatim text of the identified clause | FR-02, AC-05a |
| Source location | Page number (file uploads) or position indicator (pasted text) | FR-02, AC-05a |
| Plain-language summary | Non-legal description of the obligation or risk | FR-03, AC-05b |
| Risk level | Low / Medium / High | FR-04, AC-05b |
| Sequence position | Order in which the finding appears in the document | FR-02 |

**Invariants:**
- A finding's clause excerpt, source location, summary, and risk level are set at creation time and are never updated.
- Every finding must belong to exactly one analysis.
- Source location must be a page number for file-upload analyses and a character-offset or paragraph-index indicator for pasted-text analyses.

#### Disposition

A disposition represents the most recent user decision on a single finding. The overwrite model (AD-08) means only one row per finding is active at any time.

| Field | Description | Spec traceability |
|---|---|---|
| Disposition ID | Internal identifier for the row | — |
| Finding ID | Reference to the finding being dispositioned | FR-06 |
| Disposition value | Accept, Flag for Review, or Dismiss | FR-06, AC-08 |
| User identity | Placeholder label or user-supplied name for MVP | FR-08, AC-11b, AD-06, OQ-04 |
| Recorded timestamp | When this disposition was saved | FR-08, AC-11b |

**Invariants:**
- At most one disposition row per finding is active at any time.
- When a new disposition is recorded for a finding that already has one, the previous record is superseded (see §2.2 Status Model and §2.4 Error Handling Rules for the exact overwrite behaviour).
- User identity must be stored as provided; no validation or transformation is applied in MVP.

> **Open dependency (OQ-02):** The disposition model currently assumes a single user per analysis. If multi-user access is required, the uniqueness constraint becomes (finding ID, user ID) rather than (finding ID) alone, and conflict resolution rules must be defined.

> **Open dependency (OQ-04):** User identity is a placeholder in MVP (AD-06, R-03). The field is present so the export can include it now; the value will be replaced when authentication is introduced.

#### File Store Paths

The File Store holds two categories of file. Neither category carries queryable metadata; the analysis record is the source of truth for paths.

| Category | Stored as | Referenced by |
|---|---|---|
| Uploaded contract files | Stable path derived from the analysis ID | Analysis record — file path field |
| Generated PDF exports | Stable path derived from the analysis ID | Returned to the browser on demand; not persisted in DB |

---

### 2.2 Status Model

The analysis lifecycle follows a linear progression. In the MVP synchronous model (AD-04, architecture §2) there is no queued or async state; the HTTP response is withheld until the pipeline completes.

```
[Submitted]
     │
     │  Document Reader runs
     ▼
[Extracting]
     │
     │  Risk Analyser runs
     ▼
[Analysing]
     │
     │  Results persisted to SQLite
     ▼
[Complete] ──────────────────────────────── Finding Review (any order)
     │                                            │
     │  User requests PDF export                  │  User records disposition
     ▼                                            ▼
[Exporting]                                  [Disposition saved]
     │
     ▼
[Export ready] — PDF streamed to browser
```

**State rules:**
- The browser is shown a "Processing…" state for the duration of Extracting → Analysing (HLD §1.1, Stage 2).
- No finding review or export action can be initiated until the analysis reaches Complete.
- Complete is a terminal state for the analysis record itself; findings and dispositions may continue to change within it.
- Exporting is a transient in-request state. If export fails (see §2.4), the analysis remains in Complete and the export can be retried.
- There is no Failed state in MVP. Errors surface as API responses (see §2.4); the analysis record is not written if the pipeline does not complete.

**Disposition state per finding:**

| State | Meaning | Spec traceability |
|---|---|---|
| Undispositioned | No disposition has been recorded for this finding | — |
| Accept | User has accepted the finding | FR-06, AC-08 |
| Flag for Review | User has flagged the finding for further review | FR-06, AC-08 |
| Dismiss | User has dismissed the finding | FR-06, AC-08 |

- A finding starts Undispositioned when the analysis completes.
- Any transition from one disposition state to another is valid at any time (FR-06, AC-09).
- The previous state is superseded; it is not retained as a distinct row (AD-08). The overwrite is atomic from the API consumer's perspective.

---

### 2.3 Validation Rules

Validation is applied in two layers (AD-05): the UI before the request is sent, and the API Layer as a defence-in-depth check. The UI layer provides immediate feedback; the API Layer prevents any request that bypasses the browser.

#### File Upload Validation

| Rule | Applied at | Error condition | Spec traceability |
|---|---|---|---|
| File must be present | UI + API | Request contains no file | FR-01a |
| File must be PDF or DOCX | UI + API | Extension and/or MIME type is anything other than `.pdf` / `.docx` | NFR-06, AC-03 |
| File must be ≤ 20 MB | UI + API | File size exceeds 20 MB | NFR-03, AC-02 |

- The UI checks file type and size before initiating the upload (architecture §4.1).
- The API Layer re-checks both constraints on receipt. A request that fails the API check is rejected with an error response before the Document Reader is invoked (architecture §4.4).

#### Plain-Text Paste Validation

| Rule | Applied at | Error condition | Spec traceability |
|---|---|---|---|
| Text must be non-empty | UI + API | Submission body contains empty or whitespace-only text | FR-01b |
| Character limit (if defined) | UI + API | Text length exceeds the configured limit | FR-09, OQ-05 |

> **Open dependency (OQ-05):** The character limit rule is conditional. If OQ-05 resolves to "no limit", the rule is inactive but the validation hook remains in place so it can be enabled without structural change (R-04, architecture §4.1).

#### Disposition Validation

| Rule | Applied at | Error condition | Spec traceability |
|---|---|---|---|
| Finding ID must reference an existing finding | API | Finding ID is unknown or belongs to a different analysis | FR-06 |
| Disposition value must be one of the three permitted values | API | Value is anything other than Accept, Flag for Review, or Dismiss | FR-06, AC-08 |
| Analysis must be in Complete state | API | Disposition request targets an analysis that has not completed | Status model §2.2 |

#### Export Validation

| Rule | Applied at | Error condition | Spec traceability |
|---|---|---|---|
| Analysis ID must reference an existing, complete analysis | API | Analysis is unknown or not in Complete state | FR-08 |

---

### 2.4 Error Handling Rules

These rules define what happens when a validation failure or processing failure occurs. They do not prescribe error message text; message wording is a UI concern.

#### Submission Errors

| Error condition | Response behaviour | User-visible outcome | Spec traceability |
|---|---|---|---|
| File type not PDF or DOCX | Reject before any processing; return error indicator | Message identifies accepted formats | NFR-06, AC-03 |
| File exceeds 20 MB | Reject before upload completes (UI) or before processing starts (API); return error indicator | Message states the size limit | NFR-03, AC-02 |
| Plain-text submission is empty | Reject before analysis; return error indicator | Message prompts user to provide text | FR-01b |
| Plain-text exceeds character limit (if active) | Reject before analysis; return error indicator | Message states the character limit | FR-09, AC pending OQ-05 |
| Document Reader fails | Do not create an analysis record; return a pipeline error indicator | Message indicates analysis could not be completed | AD-02 |
| Risk Analyser fails | Do not create an analysis record; return a pipeline error indicator | Message indicates analysis could not be completed | AD-03 |

**Rule:** An analysis record is only written to SQLite if the full pipeline completes successfully. Partial results must not be persisted.

#### Disposition Errors

| Error condition | Response behaviour | User-visible outcome | Spec traceability |
|---|---|---|---|
| Unknown finding ID | Return error indicator; do not write to DB | UI may show a save-failure indicator | FR-06 |
| Invalid disposition value | Return error indicator; do not write to DB | UI may show a save-failure indicator | FR-06, AC-08 |

**Rule:** Disposition saves are immediate and must not be buffered locally. If a save fails, the UI must reflect the failure and leave the previous disposition state visible (architecture §4.3, §6.3).

#### Export Errors

| Error condition | Response behaviour | User-visible outcome | Spec traceability |
|---|---|---|---|
| Unknown or incomplete analysis ID | Return error indicator | Message indicates export is unavailable | FR-08 |
| PDF Generator fails | Return error indicator; do not stream a partial file | Message indicates export failed and can be retried | NFR-04, AD-04 |

**Rule:** A partial or corrupt PDF must never be delivered to the browser. The stream must only begin after the PDF Generator confirms successful completion.

---

### 2.5 Simulated Assessment Rules

These rules define the behaviour of the Document Reader and Risk Analyser for MVP, where both components are simulated (AD-02, AD-03). They are intended to make the simulation testable and consistent with the acceptance criteria.

#### Document Reader (Simulated)

The simulated Document Reader produces a plain-text representation and a page mapping from a given input. Its output must be sufficient for the Risk Analyser to operate.

| Rule | Description | Spec traceability |
|---|---|---|
| File input produces text | For a PDF or DOCX file input, the reader returns a non-empty plain-text string | FR-02, AD-02 |
| File input produces a page mapping | The reader returns a mapping from character ranges (or paragraph indices) in the extracted text to page numbers | FR-02, AC-05a |
| Pasted text passes through | For a pasted-text input, the reader returns the input text unchanged with a positional index (e.g. paragraph numbers or character offsets) as the location mapping | FR-02, AC-05a |
| Extraction is deterministic | The same input file produces the same output text and mapping on every invocation | NFR-02 |
| Extraction does not modify text | The reader must not alter, summarise, or truncate the input; it returns all extracted text | AD-02 |

#### Risk Analyser (Simulated)

The simulated Risk Analyser operates on the extracted text and applies rule-based detection. The rubric for Low / Medium / High is unresolved (OQ-01, R-01); the rules below govern the structural behaviour that must hold regardless of the rubric chosen.

| Rule | Description | Spec traceability |
|---|---|---|
| Indemnity clause detection | The analyser identifies any clause containing the words "indemnif", "hold harmless", or "indemnification" (case-insensitive substring match) as an indemnity clause | A-02, FR-02 |
| Every detected clause becomes a finding | Each identified clause produces exactly one finding with an excerpt, source location, summary, and risk level | FR-02, FR-03, FR-04, AC-05a, AC-05b |
| Risk level assignment is deterministic | The same clause text must always produce the same risk level | NFR-02, AD-03 |
| Placeholder risk rubric | For MVP, the risk level is assigned by a fixed rule against clause characteristics (e.g. presence of "unlimited", "sole", "unconditional" keywords → High; "reasonable", "proportional" → Low; otherwise → Medium). This is a placeholder pending OQ-01 resolution (R-01) | FR-04, OQ-01 |
| Worst-case roll-up | Overall risk score = High if any finding is High; else Medium if any finding is Medium; else Low. If no findings exist, overall score = Low | FR-05, AC-06, AC-07 |
| No findings is a valid result | If no indemnity clauses are detected, the analyser returns an empty findings list and an overall score of Low | FR-05, AC-06 |
| Summary content | Each finding's plain-language summary must describe the obligation or risk in non-legal terms at one to three sentences. For MVP, the summary may be a templated string derived from the clause text | FR-03, AC-05b |
| Source location populated | Each finding's source location is taken from the page mapping returned by the Document Reader | FR-02, AC-05a |

> **Risk rubric placeholder:** The keyword-based assignment above is the MVP stand-in for the rubric pending OQ-01. When OQ-01 is resolved, only the risk-level assignment logic changes; all other rules in this section remain in effect.

---

### 2.6 Logging Rules

Logging supports diagnostics and audit without introducing new dependencies. All logging is server-side. No user-identifiable data is required in logs for MVP.

| Event | What to log | Level | Spec traceability |
|---|---|---|---|
| Contract submission received | Analysis ID (generated), input method (file/text), file size or text length | INFO | FR-01 |
| File validation rejected | Rejection reason (size / type), file metadata (size, extension) | WARN | NFR-03, NFR-06, AC-02, AC-03 |
| Document Reader started | Analysis ID, input method | DEBUG | AD-02 |
| Document Reader completed | Analysis ID, extracted text length (characters), number of pages mapped | DEBUG | AD-02 |
| Document Reader failed | Analysis ID, error description | ERROR | AD-02 |
| Risk Analyser started | Analysis ID, text length | DEBUG | AD-03 |
| Risk Analyser completed | Analysis ID, number of findings, overall risk score | INFO | FR-05 |
| Risk Analyser failed | Analysis ID, error description | ERROR | AD-03 |
| Analysis persisted | Analysis ID | INFO | AD-01 |
| Disposition recorded | Analysis ID, finding ID, new disposition value (not user identity in MVP) | INFO | FR-06, AD-08 |
| Disposition save failed | Finding ID, error description | ERROR | FR-06 |
| PDF export requested | Analysis ID | INFO | FR-08 |
| PDF Generator started | Analysis ID, number of findings | DEBUG | AD-04 |
| PDF Generator completed | Analysis ID, file path, duration (ms) | INFO | NFR-04, AD-04 |
| PDF Generator failed | Analysis ID, error description | ERROR | NFR-04 |
| PDF streamed to browser | Analysis ID | INFO | FR-08 |

**Rules:**
- Log entries must include a timestamp and the analysis ID where one exists, to allow a request to be traced end-to-end (traceability to architecture boundary notes).
- Clause text excerpts, user-supplied names, and file content must not be written to logs.
- Log level DEBUG is intended for development diagnostics and may be suppressed in production-equivalent environments without affecting correctness.
- No log rotation or retention policy is defined for MVP, consistent with OQ-03 deferral (R-05).

---

### 2.7 Traceability Summary

The table below maps each LLD section to the requirements, decisions, and open questions that drive it.

| LLD Section | Feature Spec | Architecture | Open items |
|---|---|---|---|
| §2.1 Data Model — Analysis | FR-01, FR-05, FR-07, FR-08; A-03 | AD-01, AD-02; architecture §4.8 | OQ-03 (retention), R-05 |
| §2.1 Data Model — Finding | FR-02, FR-03, FR-04; A-02 | AD-02; architecture §4.5, §4.8 | — |
| §2.1 Data Model — Disposition | FR-06, FR-07, FR-08; AC-08, AC-09, AC-10, AC-10b, AC-11b | AD-07, AD-08; architecture §4.8 | OQ-02 (multi-user), OQ-04 (identity), R-02, R-03 |
| §2.1 Data Model — File Store Paths | FR-01a, FR-08 | architecture §4.9 | OQ-03 (retention), R-05 |
| §2.2 Status Model | FR-01–FR-08; AC-06, AC-07, AC-08, AC-09 | AD-04; architecture §2, §4.4 | — |
| §2.3 Validation Rules — File Upload | NFR-03, NFR-06; AC-02, AC-03 | AD-05; architecture §4.1, §4.4 | — |
| §2.3 Validation Rules — Pasted Text | FR-01b, FR-09; AC-04 | architecture §4.1 | OQ-05, R-04 |
| §2.3 Validation Rules — Disposition | FR-06; AC-08 | architecture §4.4 | — |
| §2.3 Validation Rules — Export | FR-08 | architecture §4.4 | — |
| §2.4 Error Handling — Submission | NFR-03, NFR-06; AC-02, AC-03; FR-01 | AD-02, AD-03, AD-05 | OQ-05 |
| §2.4 Error Handling — Disposition | FR-06; AC-08 | architecture §4.3, §6.3 | — |
| §2.4 Error Handling — Export | FR-08; NFR-04 | AD-04 | — |
| §2.5 Simulated Assessment — Document Reader | FR-02; AC-05a; NFR-02 | AD-02; architecture §4.5 | R-06 (real extraction) |
| §2.5 Simulated Assessment — Risk Analyser | FR-02–FR-05; AC-05a, AC-05b, AC-06, AC-07; NFR-02; A-02 | AD-03; architecture §4.6 | OQ-01, R-01 (risk rubric) |
| §2.6 Logging Rules | FR-01–FR-08; NFR-03, NFR-04 | AD-01–AD-04; architecture boundary notes | OQ-03 (log retention), R-05 |

