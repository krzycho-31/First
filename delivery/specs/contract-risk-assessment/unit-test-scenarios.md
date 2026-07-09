# Unit Test Scenarios: File Upload Validation

**Status:** Draft  
**Build slice:** Upload contract → save locally → create SQLite queue record → return processing status  
**Module under test:** `validation/file-upload.js`  
**Task reference:** T-03  
**Last updated:** 2025-07-14

---

## Scope

These scenarios cover server-side file upload validation only. They test the validator function/middleware in isolation — no HTTP server, no file writes, no SQLite interaction.

**Out of scope:** SQLite persistence, full upload-to-queue integration, UI behaviour, report generation, finding review, authentication, RBAC, and real document parsing.

---

## Acceptance Criteria Mapping

| AC | Requirement | NFR |
|---|---|---|
| AC-01 | PDF and DOCX files ≤ 20 MB are accepted | — |
| AC-02 | Files larger than 20 MB are rejected before processing | NFR-03 |
| AC-03 | Files that are not PDF or DOCX are rejected | NFR-06 |

---

## Scenarios

---

### UTS-01 — Valid PDF file accepted

| Field | Value |
|---|---|
| **Scenario ID** | UTS-01 |
| **Source AC** | AC-01 |
| **Type** | Positive |
| **Input** | File part with MIME type `application/pdf`, extension `.pdf`, size 512 KB |
| **Expected result** | Validator passes without error; no error code returned |

---

### UTS-02 — Valid DOCX file accepted

| Field | Value |
|---|---|
| **Scenario ID** | UTS-02 |
| **Source AC** | AC-01 |
| **Type** | Positive |
| **Input** | File part with MIME type `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, extension `.docx`, size 1 MB |
| **Expected result** | Validator passes without error; no error code returned |

---

### UTS-03 — PDF at exactly 20 MB accepted

| Field | Value |
|---|---|
| **Scenario ID** | UTS-03 |
| **Source AC** | AC-01, AC-02 |
| **Type** | Boundary |
| **Input** | File part with MIME type `application/pdf`, extension `.pdf`, size exactly 20 971 520 bytes (20 × 1 024 × 1 024) |
| **Expected result** | Validator passes without error; no error code returned |

---

### UTS-04 — File exceeds 20 MB rejected

| Field | Value |
|---|---|
| **Scenario ID** | UTS-04 |
| **Source AC** | AC-02 |
| **NFR reference** | NFR-03 |
| **Type** | Negative |
| **Input** | File part with MIME type `application/pdf`, extension `.pdf`, size 20 971 521 bytes (20 MB + 1 byte) |
| **Expected result** | Validator rejects with HTTP 413 and error code `"file_too_large"` |

---

### UTS-05 — Significantly oversized file rejected

| Field | Value |
|---|---|
| **Scenario ID** | UTS-05 |
| **Source AC** | AC-02 |
| **NFR reference** | NFR-03 |
| **Type** | Negative |
| **Input** | File part with MIME type `application/pdf`, extension `.pdf`, size 50 MB |
| **Expected result** | Validator rejects with HTTP 413 and error code `"file_too_large"` |

---

### UTS-06 — Unsupported MIME type rejected (.txt)

| Field | Value |
|---|---|
| **Scenario ID** | UTS-06 |
| **Source AC** | AC-03 |
| **NFR reference** | NFR-06 |
| **Type** | Negative |
| **Input** | File part with MIME type `text/plain`, extension `.txt`, size 10 KB |
| **Expected result** | Validator rejects with HTTP 415 and error code `"unsupported_type"` |

---

### UTS-07 — Unsupported MIME type rejected (.png)

| Field | Value |
|---|---|
| **Scenario ID** | UTS-07 |
| **Source AC** | AC-03 |
| **NFR reference** | NFR-06 |
| **Type** | Negative |
| **Input** | File part with MIME type `image/png`, extension `.png`, size 200 KB |
| **Expected result** | Validator rejects with HTTP 415 and error code `"unsupported_type"` |

---

### UTS-08 — Unsupported MIME type rejected (.xlsx)

| Field | Value |
|---|---|
| **Scenario ID** | UTS-08 |
| **Source AC** | AC-03 |
| **NFR reference** | NFR-06 |
| **Type** | Negative |
| **Input** | File part with MIME type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, extension `.xlsx`, size 80 KB |
| **Expected result** | Validator rejects with HTTP 415 and error code `"unsupported_type"` |

---

### UTS-09 — Valid MIME type but unsupported extension rejected

| Field | Value |
|---|---|
| **Scenario ID** | UTS-09 |
| **Source AC** | AC-03 |
| **NFR reference** | NFR-06 |
| **Type** | Negative |
| **Input** | File part with MIME type `application/pdf`, extension `.exe`, size 100 KB |
| **Expected result** | Validator rejects with HTTP 415 and error code `"unsupported_type"` |
| **Note** | T-03 requires both MIME type and extension to pass; extension mismatch alone is sufficient for rejection |

---

### UTS-10 — Valid extension but unsupported MIME type rejected

| Field | Value |
|---|---|
| **Scenario ID** | UTS-10 |
| **Source AC** | AC-03 |
| **NFR reference** | NFR-06 |
| **Type** | Negative |
| **Input** | File part with MIME type `text/plain`, extension `.pdf`, size 10 KB |
| **Expected result** | Validator rejects with HTTP 415 and error code `"unsupported_type"` |
| **Note** | T-03 requires both MIME type and extension to pass; MIME mismatch alone is sufficient for rejection |

---

### UTS-11 — File extension is case-insensitive

| Field | Value |
|---|---|
| **Scenario ID** | UTS-11 |
| **Source AC** | AC-01 |
| **Type** | Boundary |
| **Input** | File part with MIME type `application/pdf`, extension `.PDF` (uppercase), size 300 KB |
| **Expected result** | Validator passes without error; extension check is case-insensitive per T-03 |

---

### UTS-12 — No file part present

| Field | Value |
|---|---|
| **Scenario ID** | UTS-12 |
| **Source AC** | AC-01 (absence of a valid submission) |
| **Type** | Negative |
| **Input** | Multipart request with no file part |
| **Expected result** | Validator rejects with HTTP 400 and error code `"no_file"` |

---

## Summary Table

| ID | Description | Type | Expected HTTP | Error Code |
|---|---|---|---|---|
| UTS-01 | Valid PDF accepted | Positive | — (pass) | — |
| UTS-02 | Valid DOCX accepted | Positive | — (pass) | — |
| UTS-03 | PDF at exactly 20 MB accepted | Boundary | — (pass) | — |
| UTS-04 | File 1 byte over 20 MB rejected | Negative | 413 | `file_too_large` |
| UTS-05 | 50 MB file rejected | Negative | 413 | `file_too_large` |
| UTS-06 | `.txt` file rejected | Negative | 415 | `unsupported_type` |
| UTS-07 | `.png` file rejected | Negative | 415 | `unsupported_type` |
| UTS-08 | `.xlsx` file rejected | Negative | 415 | `unsupported_type` |
| UTS-09 | Valid MIME + unsupported extension rejected | Negative | 415 | `unsupported_type` |
| UTS-10 | Valid extension + unsupported MIME rejected | Negative | 415 | `unsupported_type` |
| UTS-11 | Uppercase extension `.PDF` accepted | Boundary | — (pass) | — |
| UTS-12 | No file part present | Negative | 400 | `no_file` |
