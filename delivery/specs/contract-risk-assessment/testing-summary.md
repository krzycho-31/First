# Testing Summary: Contract Risk Assessment — File Upload Validation

**Status:** Complete  
**Lab scope:** Upload contract → save locally → create SQLite queue record → return processing status  
**Test file:** `contract-risk-assessment/backend/validation/file-upload.test.js`  
**Last updated:** 2025-07-14

---

## 1. Behaviour Tested

The unit tests exercise the server-side file upload validation logic in `validation/file-upload.js` (task T-03) in complete isolation — no HTTP server is started, no files are written to disk, and no SQLite interaction takes place.

Two exported functions are tested directly:

| Function | What it validates |
|---|---|
| `validateFileMeta({ mimeType, filename })` | MIME type is `application/pdf` or DOCX; file extension is `.pdf` or `.docx` (case-insensitive); both checks must pass; missing filename returns `no_file` |
| `validateFileSize(bytes)` | File byte count is ≤ 20 MB (20 971 520 bytes); exact boundary is accepted; one byte over is rejected |

A constant export `MAX_FILE_BYTES` is also verified to equal `20 * 1024 * 1024`.

---

## 2. Acceptance Criteria Covered

| AC | Description | Covered? |
|---|---|---|
| AC-01 — File upload accepted | Valid PDF and DOCX files ≤ 20 MB pass without error | ✅ UTS-01, UTS-02, UTS-03 |
| AC-02 — Oversized file rejected | Files > 20 MB rejected before processing with size-limit message | ✅ UTS-04, UTS-05 |
| AC-03 — Unsupported file type rejected | Non-PDF/DOCX files rejected with accepted-formats message | ✅ UTS-06, UTS-07, UTS-08, UTS-09, UTS-10, UTS-11 |
| AC-04 through AC-14 | All remaining acceptance criteria | ❌ Not in scope for this lab |

---

## 3. Unit Test Scenarios Covered

All 12 scenarios from `unit-test-scenarios.md` are implemented. The test file also adds two additional boundary cases.

| UTS ID | Description | Type | Result |
|---|---|---|---|
| UTS-01 | Valid PDF accepted (`application/pdf` + `.pdf`, 512 KB) | Positive | ✅ |
| UTS-02 | Valid DOCX accepted (DOCX MIME + `.docx`, 1 MB) | Positive | ✅ |
| UTS-03 | PDF at exactly 20 MB accepted (boundary) | Boundary | ✅ |
| UTS-04 | File 1 byte over 20 MB → 413 `file_too_large` | Negative | ✅ |
| UTS-05 | 50 MB file → 413 `file_too_large` | Negative | ✅ |
| UTS-06 | `.txt` file → 415 `unsupported_type` | Negative | ✅ |
| UTS-07 | `.png` file → 415 `unsupported_type` | Negative | ✅ |
| UTS-08 | `.xlsx` file → 415 `unsupported_type` | Negative | ✅ |
| UTS-09 | Valid MIME + unsupported extension (`.exe`) → 415 `unsupported_type` | Negative | ✅ |
| UTS-10 | Valid extension + unsupported MIME → 415 `unsupported_type` | Negative | ✅ |
| UTS-11 | Uppercase extension `.PDF` accepted (case-insensitive) | Boundary | ✅ |
| UTS-12 | No file part (empty filename / null) → 400 `no_file` | Negative | ✅ (two variants) |
| *(extra)* | 1 byte under 20 MB limit passes | Boundary | ✅ |
| *(extra)* | `MAX_FILE_BYTES` constant equals `20 * 1024 * 1024` | Sanity | ✅ |

---

## 4. What Is Intentionally Not Covered in This Lab

The following items are explicitly out of scope and have no test coverage here:

- **Plain-text submission validation** (T-04, `validation/text-submission.js`) — missing text, empty/whitespace-only text, and the conditional `MAX_TEXT_CHARS` character limit are not tested.
- **File write to the local file store** (T-05) — no actual file I/O is exercised; streaming to disk and failure paths (disk full, permission errors) are not covered.
- **SQLite schema and DB insert** (T-02, T-06) — table creation, `insertAnalysis`, and error handling on DB failure are not tested.
- **HTTP response shape** (T-07) — the `200` success payload, the consistent error JSON shape `{ error, message }`, and correct `Content-Type` header are not exercised at the HTTP layer.
- **Request-level logging** (T-08) — structured log output for `submission_received`, `validation_rejected`, and `analysis_inserted` events is not tested.
- **Integration path** — no test exercises the full `POST /analyses` request path end-to-end (multipart parsing → validation → file write → DB insert → response).
- **Indemnity clause detection, risk scoring, dispositions, PDF export** (AC-05 through AC-14) — all downstream pipeline features are entirely untested. These belong to future build slices.
- **Frontend validation** — the browser-side defence-in-depth checks (same rules, client-side) are not covered.
- **Authentication and RBAC** — no auth scenarios are tested.

---

## 5. Recommendations for Next Testing Steps

1. **Add unit tests for `validation/text-submission.js` (T-04).** Cover: missing `text` field, empty string, whitespace-only, valid body without `MAX_TEXT_CHARS`, and `MAX_TEXT_CHARS` enforced when the environment variable is set. Mirror the UTS format used here.

2. **Write an integration test for `POST /analyses` (T-07).** Start the server in-process and send real multipart and JSON requests. Verify HTTP status codes, response payload shape, and `Content-Type` header across the same scenarios already unit-tested. This closes the gap between the isolated validator tests and the actual request handler.

3. **Test the DB insert module in isolation (T-06, `db/analyses.js`).** Use an in-memory SQLite database (`":memory:"`). Verify that `insertAnalysis` writes all required fields, that `status` is `'processing'`, that `file_path` is `null` for text submissions, and that a simulated constraint error returns the expected `db_insert_failed` response without leaking details.

4. **Test the file-store write (T-05, `ingestion/file-store.js`).** Use a temporary directory. Verify the file is written at the correct path, that the returned path is absolute, and that a simulated write failure returns `500` without leaving a partial file.

5. **Add a logging integration test (T-08).** Capture stdout during a request cycle and assert that the three required log events (`submission_received`, `validation_rejected`, `analysis_inserted`) are present, well-formed JSON, and contain no sensitive fields.

6. **Establish a test runner in CI.** The tests use the Node.js built-in `node:test` runner. Confirm `npm test` is wired to `node --test` and add the test run as a required step before any merge.
