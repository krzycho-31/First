# Implementation Plan: Contract Risk Assessment

**Status:** Draft  
**Sources:**
- [`feature-spec.md`](./feature-spec.md)
- [`architecture.md`](./architecture.md)
- [`design.md`](./design.md)

**Last updated:** 2025-07-14

---

## 1. Summary

Contract Risk Assessment is a self-contained, single-instance web tool that allows users to submit a contract (file upload or pasted text), receive an automated indemnity clause analysis, record dispositions against each finding, and export a PDF report.

The MVP scope is deliberately narrow: no external services, no authentication infrastructure, no background queues, and no real document-parsing library. The full analysis pipeline runs synchronously in response to a single HTTP request. Persistence is handled by SQLite. All disposition state lives on the server, not in the browser.

The tool delivers value to procurement managers, legal reviewers, and operations leads who need a consistent, self-serve first-pass contract review without depending on legal resources.

---

## 2. Technical Context

| Dimension | Decision | Source |
|---|---|---|
| Frontend | React single-page application | architecture §3 |
| Backend | Node.js HTTP server | architecture §3 |
| Persistence | SQLite (analyses, findings, dispositions) | AD-01 |
| File storage | Local application folder | architecture §4.9 |
| Document extraction | Simulated (no real PDF/DOCX parser) | AD-02 |
| Risk analysis | Simulated rule-based engine | AD-03 |
| PDF generation | Synchronous, in-request | AD-04 |
| Authentication | None in MVP; placeholder user identity | AD-06 |
| External services | None | architecture §2 |

The browser communicates with the Node.js backend exclusively over HTTP. It has no direct access to SQLite or the file system. The Node.js process is the single owner of all reads and writes to both storage layers.

Analysis latency must be ≤ 60 seconds for documents up to 20 pages / 10,000 words (NFR-01). PDF export must complete within 10 seconds for analyses with ≤ 50 findings (NFR-04). Both thresholds are achievable with the synchronous, in-process pipeline chosen for MVP.

---

## 3. Components and Boundaries

Nine components make up the system. The table below names each, identifies its layer, and states its single responsibility.

| Component | Layer | Responsibility |
|---|---|---|
| Contract Submission UI | Frontend | Accepts file upload or pasted text; enforces size and type rules before any request is sent |
| Analysis Results UI | Frontend | Displays findings, overall risk score, and persisted dispositions loaded from the backend |
| Disposition UI | Frontend | Renders Accept / Flag for Review / Dismiss controls; sends each change to the backend immediately |
| API Layer | Backend | Orchestrates the full pipeline; enforces server-side validation; single point of access to SQLite and the file store |
| Document Reader | Backend | Accepts a file path or plain text; returns extracted plain text and a source-location mapping |
| Risk Analyser | Backend | Identifies indemnity clauses in extracted text; produces per-finding summaries and risk levels; computes the overall worst-case score |
| PDF Generator | Backend | Assembles the full analysis record into a structured PDF; writes it to the file store; returns the file path |
| SQLite | Persistence | Stores analyses, findings, and dispositions with the durability required by NFR-05 |
| File Store | Persistence | Stores uploaded contract files and generated PDFs under stable, analysis-ID-derived paths |

**Hard boundaries:**

- The browser does not access SQLite or the file store directly. All data flows through the API Layer (architecture §2 boundary notes).
- The Document Reader has no knowledge of risk analysis.
- The Risk Analyser has no knowledge of persistence or export.
- The PDF Generator has no knowledge of HTTP. It receives a pre-assembled data payload and returns a file path.
- Disposition state is owned exclusively by SQLite. The frontend must never cache disposition state in browser storage (AD-07, NFR-05).

---

## 4. Interfaces and Integrations

### 4.1 Browser ↔ API Layer

All browser-to-backend communication is HTTP (REST-style JSON or multipart). Four interaction patterns exist:

| Interaction | Direction | Trigger |
|---|---|---|
| Contract submission | Browser → API | User submits file (multipart) or pasted text (JSON) |
| Analysis retrieval / session resume | Browser → API | Results UI loads an existing analysis by ID |
| Disposition create / update | Browser → API | User selects a disposition on a finding |
| PDF export | Browser → API | User requests an export; API streams the generated PDF |

The API Layer returns an analysis ID on successful submission. The Results UI uses that ID for all subsequent reads and the export trigger. There is no WebSocket, polling, or push mechanism; the submission response is withheld until the pipeline completes.

### 4.2 Internal Component Interfaces

| Caller | Callee | What passes in | What comes back |
|---|---|---|---|
| API Layer | Document Reader | File path (uploads) or plain-text string | Extracted plain text + source-location mapping |
| API Layer | Risk Analyser | Extracted plain text | Findings list (excerpt, location, summary, risk level) + overall score |
| API Layer | PDF Generator | Assembled analysis record (metadata + findings + active dispositions) | File path of the generated PDF |
| PDF Generator | File Store | PDF binary | — (write only) |

### 4.3 External Integrations

None. No external APIs, CDNs, queues, identity providers, or cloud storage are involved in MVP (architecture §2).

---

## 5. Data Model Summary

Four kinds of data are persisted. All live in SQLite except uploaded files and generated PDFs, which live in the file store with the analysis record as the pointer.

### Analysis

Created once per submission; never modified after the pipeline completes.

| Field | Notes |
|---|---|
| Analysis ID | Stable key used by all downstream queries and the browser URL |
| Document name | Uploaded filename or auto-generated label for pasted text (A-03) |
| Submission timestamp | Set at pipeline entry |
| Input method | File upload or pasted text |
| File path | Non-null for uploads; null for pasted text |
| Extracted text | Full output of the Document Reader |
| Overall risk score | Computed at creation; not modified afterward |

### Finding

One row per detected indemnity clause. Created during analysis; never modified.

| Field | Notes |
|---|---|
| Finding ID | Stable key used by disposition records |
| Analysis ID | Foreign key to parent analysis |
| Clause excerpt | Verbatim text of the identified clause |
| Source location | Page number (file uploads) or positional indicator (pasted text) |
| Plain-language summary | One-to-three sentence non-legal description |
| Risk level | Low, Medium, or High |
| Sequence position | Document order for consistent display |

### Disposition

One active row per finding at most. Overwritten on change (AD-08).

| Field | Notes |
|---|---|
| Disposition ID | Internal row identifier |
| Finding ID | Reference to the finding being dispositioned |
| Disposition value | Accept, Flag for Review, or Dismiss |
| User identity | Placeholder string in MVP; will be replaced when auth is introduced (OQ-04) |
| Recorded timestamp | Written on every create or overwrite |

**Overwrite model:** When a user changes a disposition, the existing row is superseded. Only the most recent disposition is active at any time (FR-06, AC-09). No disposition history accumulates in the database; the timestamp and identity on the current row provide the export audit trail.

### File Store Layout

| Category | Path convention | Authority |
|---|---|---|
| Uploaded contracts | Derived from analysis ID | Analysis record — file path field |
| Generated PDFs | Derived from analysis ID | Returned to the browser on demand; not stored in DB |

---

## 6. Key Decisions and Rationale

| # | Decision | Rationale | Spec traceability |
|---|---|---|---|
| AD-01 | SQLite as the sole persistence layer | Single-instance MVP with no concurrent multi-user write load. Eliminates infrastructure overhead without compromising the durability requirement. | NFR-05, FR-07 |
| AD-02 | Simulated document extraction | Real PDF/DOCX parsing is out of scope for MVP. Simulation satisfies the extraction contract (text + page mapping) so the rest of the pipeline can be built and validated end-to-end. | FR-01, FR-02 |
| AD-03 | Simulated rule-based risk analysis | OQ-01 (the risk rubric) is unresolved. A simulated analyser keeps the pipeline testable and deterministic while the rubric is defined. Determinism is non-negotiable given NFR-02. | FR-02–FR-05, OQ-01, NFR-02 |
| AD-04 | PDF export generated synchronously per request | ≤ 50 findings at a 10-second SLA is achievable in a single synchronous call. A background queue would add unnecessary complexity and coordination overhead. | NFR-04, AC-13 |
| AD-05 | Validation at both UI and API Layer | Defence in depth. The UI provides immediate feedback before any upload begins. The API Layer enforces the same rules for requests that bypass the browser. | NFR-03, NFR-06 |
| AD-06 | No authentication or RBAC in MVP | Authentication is explicitly out of scope. Disposition identity uses a placeholder label. The field is present in the data model and export so it can be populated when auth is introduced without a schema change. | Spec §3 Out of Scope, OQ-04 |
| AD-07 | Disposition state is server-owned | Browser cache clearing, a different browser, or a 30-day gap must not affect disposition visibility (NFR-05). Only server-side storage can satisfy this; browser storage cannot. | NFR-05, FR-07, AC-10, AC-10b |
| AD-08 | Single active disposition per finding (overwrite model) | The spec requires only the most recent disposition to be visible (FR-06, AC-09). History for the export is captured by the timestamp on each write rather than by accumulating rows. | FR-06, FR-08, AC-09 |

---

## 7. Risks and Assumptions

### 7.1 Open Questions That Block or Constrain Work

The following open questions from the feature spec require resolution before the components that depend on them can be finalised. Each has been assigned a risk identifier that matches the architecture document.

| # | Item | Blocked work | Source |
|---|---|---|---|
| R-01 | **Risk rubric undefined (OQ-01):** The criteria for Low / Medium / High risk level assignment are not specified. A keyword-based placeholder rubric is defined in design §2.5. The Risk Analyser component must be structured so only the assignment logic changes when the rubric is resolved. | Risk Analyser, AC-07 | OQ-01 |
| R-02 | **Multi-user disposition model (OQ-02):** Whether multiple users can act on the same analysis is unresolved. The current data model assumes one active disposition per finding with no conflict resolution. If shared access is required, the disposition uniqueness constraint and the API Layer logic both need revision. | Data model, Disposition UI, API Layer | OQ-02 |
| R-03 | **User identity representation (OQ-04):** The export requires a user identity label. Without authentication, the MVP uses a static placeholder. The identity field exists in the data model and the PDF content now; the placeholder value must be replaced when auth is introduced. | PDF Generator, FR-08, AC-11a, AC-11b | OQ-04 |
| R-04 | **Plain-text character limit (OQ-05):** FR-09 depends on a policy decision that has not been made. The Submission UI and API Layer validation must accommodate an optional character cap that can be activated without structural change. | Submission UI, validation rules | OQ-05 |
| R-05 | **Retention policy (OQ-03):** Analyses and files are stored indefinitely in MVP. If a retention policy is adopted, both the file store and SQLite will require cleanup logic, and the durability guarantees in FR-07 / NFR-05 will need updating. | File Store, SQLite, FR-07 | OQ-03 |

### 7.2 Assumptions

The following assumptions are carried forward from the feature spec. Each has been accepted for MVP planning purposes.

| # | Assumption | Impact if wrong |
|---|---|---|
| A-01 | Users are authenticated before accessing the submission screen. Anonymous access is not supported in v1. | If anonymous access is required, the placeholder identity model in AD-06 becomes untenable sooner. |
| A-02 | An "indemnity clause" is any clause containing "indemnif", "hold harmless", or "indemnify" (case-insensitive). Detection logic must satisfy AC-05a and AC-07 regardless of the final rubric. | If the detection definition changes, the Risk Analyser keyword rules and test fixtures change with it. |
| A-03 | "Document name" in the export means the uploaded filename for file submissions, and a user-provided or auto-generated label for pasted text. | If a separate naming step is required, the Submission UI and Analysis record both need extension. |
| A-04 | The 20-page / 10,000-word latency threshold in NFR-01 applies to extracted text content, not raw file size. | If threshold applies to raw file size, the 20 MB upload limit becomes the binding constraint and NFR-01 may be harder to satisfy. |
| A-05 | A "session" in FR-07 and NFR-05 means an authenticated user account, not a browser session. The disposition durability obligation is therefore satisfied by server-side storage regardless of browser behaviour. | If "session" means browser session, disposition persistence is already satisfied. If it means something else (e.g. device), the data model may need extension. |

### 7.3 Technical Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Simulated extraction does not cover edge cases needed for testing | Medium | Design §2.5 defines the minimum behaviour contract for the simulated Document Reader. Test fixtures should include empty contracts, contracts with no indemnity clauses, and contracts with multiple clauses at different risk levels. |
| Synchronous pipeline exceeds 60-second latency threshold under load | Low (single-user tool) | The simulated Document Reader and Risk Analyser must not introduce artificial delays. The threshold applies to the in-process pipeline, not network overhead. |
| PDF generation exceeds 10-second threshold as finding count grows | Low (capped at 50 for the SLA) | The PDF Generator is invoked synchronously. For ≤ 50 findings, synchronous generation is sufficient per AD-04. No async mechanism is needed in MVP. |
| OQ-01 (risk rubric) resolved late, requiring Risk Analyser rework | High (currently blocked) | The Risk Analyser should be structured so the risk-level assignment is isolated and replaceable. The rest of the pipeline (detection, summary, roll-up, persistence) must not be coupled to the placeholder rubric. |
| File store grows without bound (no retention policy) | Medium (deferred) | No mitigation in MVP per R-05. The risk is accepted and must be revisited when OQ-03 is resolved. |
