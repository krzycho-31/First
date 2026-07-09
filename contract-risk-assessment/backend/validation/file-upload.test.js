'use strict';

/**
 * Unit tests for validation/file-upload.js
 *
 * Covers UTS-01 through UTS-12 from:
 *   delivery/specs/contract-risk-assessment/unit-test-scenarios.md
 *
 * Uses the Node.js built-in test runner (node:test + node:assert).
 * Run with: node --test validation/file-upload.test.js
 * Or via:   npm test
 *
 * These tests call validateFileMeta() and validateFileSize() directly.
 * No HTTP server, no file writes, no SQLite interaction.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validateFileMeta, validateFileSize, MAX_FILE_BYTES } = require('./file-upload');

// ---------------------------------------------------------------------------
// Constants used across tests
// ---------------------------------------------------------------------------
const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const KB = 1024;
const MB = 1024 * 1024;

// ---------------------------------------------------------------------------
// validateFileMeta — MIME type and extension checks
// ---------------------------------------------------------------------------

describe('validateFileMeta', () => {

  // UTS-01: Valid PDF file accepted
  it('UTS-01 — valid PDF (application/pdf + .pdf) passes', () => {
    const result = validateFileMeta({ mimeType: PDF_MIME, filename: 'contract.pdf' });
    assert.equal(result.ok, true);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-02: Valid DOCX file accepted
  it('UTS-02 — valid DOCX (DOCX MIME + .docx) passes', () => {
    const result = validateFileMeta({ mimeType: DOCX_MIME, filename: 'contract.docx' });
    assert.equal(result.ok, true);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-06: Unsupported MIME type (.txt) rejected
  it('UTS-06 — text/plain + .txt rejected with 415 unsupported_type', () => {
    const result = validateFileMeta({ mimeType: 'text/plain', filename: 'notes.txt' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 415);
    assert.equal(result.errorCode, 'unsupported_type');
  });

  // UTS-07: Unsupported MIME type (.png) rejected
  it('UTS-07 — image/png + .png rejected with 415 unsupported_type', () => {
    const result = validateFileMeta({ mimeType: 'image/png', filename: 'screenshot.png' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 415);
    assert.equal(result.errorCode, 'unsupported_type');
  });

  // UTS-08: Unsupported MIME type (.xlsx) rejected
  it('UTS-08 — XLSX MIME + .xlsx rejected with 415 unsupported_type', () => {
    const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const result = validateFileMeta({ mimeType: xlsxMime, filename: 'data.xlsx' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 415);
    assert.equal(result.errorCode, 'unsupported_type');
  });

  // UTS-09: Valid MIME type but unsupported extension rejected
  it('UTS-09 — application/pdf + .exe rejected with 415 unsupported_type', () => {
    const result = validateFileMeta({ mimeType: PDF_MIME, filename: 'malicious.exe' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 415);
    assert.equal(result.errorCode, 'unsupported_type');
  });

  // UTS-10: Valid extension but unsupported MIME type rejected
  it('UTS-10 — text/plain + .pdf rejected with 415 unsupported_type', () => {
    const result = validateFileMeta({ mimeType: 'text/plain', filename: 'contract.pdf' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 415);
    assert.equal(result.errorCode, 'unsupported_type');
  });

  // UTS-11: File extension is case-insensitive
  it('UTS-11 — application/pdf + .PDF (uppercase) passes', () => {
    const result = validateFileMeta({ mimeType: PDF_MIME, filename: 'CONTRACT.PDF' });
    assert.equal(result.ok, true);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-12: No file part present — validateFileMeta receives no filename
  it('UTS-12 — no filename (falsy) rejected with 400 no_file', () => {
    const result = validateFileMeta({ mimeType: PDF_MIME, filename: '' });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 400);
    assert.equal(result.errorCode, 'no_file');
  });

  // UTS-12: Explicit null filename
  it('UTS-12 — null filename rejected with 400 no_file', () => {
    const result = validateFileMeta({ mimeType: PDF_MIME, filename: null });
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 400);
    assert.equal(result.errorCode, 'no_file');
  });

});

// ---------------------------------------------------------------------------
// validateFileSize — byte count checks
// ---------------------------------------------------------------------------

describe('validateFileSize', () => {

  // UTS-01: 512 KB — well within limit
  it('UTS-01 — 512 KB passes size check', () => {
    const result = validateFileSize(512 * KB);
    assert.equal(result.ok, true);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-02: 1 MB — within limit
  it('UTS-02 — 1 MB passes size check', () => {
    const result = validateFileSize(1 * MB);
    assert.equal(result.ok, true);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-03: Exactly 20 MB — boundary, must be accepted
  it('UTS-03 — exactly 20 MB (20971520 bytes) passes size check', () => {
    const result = validateFileSize(MAX_FILE_BYTES);
    assert.equal(result.ok, true, `expected ok=true at exactly ${MAX_FILE_BYTES} bytes`);
    assert.equal(result.errorCode, undefined);
  });

  // UTS-04: 20 MB + 1 byte — one byte over, must be rejected
  it('UTS-04 — 20 MB + 1 byte (20971521 bytes) rejected with 413 file_too_large', () => {
    const result = validateFileSize(MAX_FILE_BYTES + 1);
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 413);
    assert.equal(result.errorCode, 'file_too_large');
  });

  // UTS-05: 50 MB — significantly over limit
  it('UTS-05 — 50 MB rejected with 413 file_too_large', () => {
    const result = validateFileSize(50 * MB);
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 413);
    assert.equal(result.errorCode, 'file_too_large');
  });

  // Additional boundary: 1 byte under limit (19 MB + 1023 * 1024 + 1023 bytes) — passes
  it('boundary — 1 byte under 20 MB limit passes', () => {
    const result = validateFileSize(MAX_FILE_BYTES - 1);
    assert.equal(result.ok, true);
  });

});

// ---------------------------------------------------------------------------
// MAX_FILE_BYTES export sanity check
// ---------------------------------------------------------------------------

describe('MAX_FILE_BYTES constant', () => {
  it('MAX_FILE_BYTES is exactly 20 * 1024 * 1024 (20971520)', () => {
    assert.equal(MAX_FILE_BYTES, 20 * 1024 * 1024);
  });
});
