'use strict';

/**
 * Self-contained smoke-test for the POST /analyses endpoint.
 * Starts the server in-process, runs several requests via http.request,
 * then exits.  No test framework required.
 */

// Ensure a clean, temporary DB for this run.
process.env.DB_PATH = require('node:path').resolve(__dirname, 'data/_smoke.db');
process.env.FILE_STORE_PATH = require('node:path').resolve(__dirname, 'data/files');
process.env.PORT = '3099';

const http = require('node:http');
const fs = require('node:fs');

// ---- helpers ---------------------------------------------------------------

function request(options, body) {
  return new Promise((resolve) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', (e) => resolve({ error: e.message }));
    if (body) req.write(body);
    req.end();
  });
}

function assert(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    console.error(`  FAIL  ${label} — ${detail}`);
    process.exitCode = 1;
  }
}

// ---- start server ----------------------------------------------------------

// Import after env vars are set.
require('./server'); // starts listening on port 3099

// Give server a tick to bind.
setTimeout(async () => {
  const HOST = 'localhost';
  const PORT = 3099;

  console.log('\n=== Smoke tests ===\n');

  // ------------------------------------------------------------------
  // 1. Valid text submission
  // ------------------------------------------------------------------
  {
    const payload = JSON.stringify({ text: 'This contract includes an indemnify clause.', documentName: 'Smoke Test' });
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    assert('Valid text → 200', r.status === 200, `got ${r.status}`);
    assert('Valid text → analysisId is UUID', typeof r.body.analysisId === 'string' && r.body.analysisId.length === 36, JSON.stringify(r.body));
    assert('Valid text → status = processing', r.body.status === 'processing', JSON.stringify(r.body));
    assert('Valid text → documentName matches', r.body.documentName === 'Smoke Test', JSON.stringify(r.body));
    assert('Valid text → submittedAt is ISO', /^\d{4}-\d{2}-\d{2}T/.test(r.body.submittedAt), JSON.stringify(r.body));
  }

  // ------------------------------------------------------------------
  // 2. Empty text → 400 empty_text
  // ------------------------------------------------------------------
  {
    const payload = JSON.stringify({ text: '   ' });
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    assert('Empty text → 400', r.status === 400, `got ${r.status}`);
    assert('Empty text → error = empty_text', r.body.error === 'empty_text', JSON.stringify(r.body));
  }

  // ------------------------------------------------------------------
  // 3. Missing text field → 400 missing_text
  // ------------------------------------------------------------------
  {
    const payload = JSON.stringify({ documentName: 'no text field' });
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    assert('Missing text → 400', r.status === 400, `got ${r.status}`);
    assert('Missing text → error = missing_text', r.body.error === 'missing_text', JSON.stringify(r.body));
  }

  // ------------------------------------------------------------------
  // 4. MAX_TEXT_CHARS enforcement
  // ------------------------------------------------------------------
  {
    process.env.MAX_TEXT_CHARS = '20';
    const payload = JSON.stringify({ text: 'a'.repeat(21) });
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    assert('MAX_TEXT_CHARS exceeded → 413', r.status === 413, `got ${r.status}`);
    assert('MAX_TEXT_CHARS exceeded → error = text_too_long', r.body.error === 'text_too_long', JSON.stringify(r.body));
    delete process.env.MAX_TEXT_CHARS;
  }

  // ------------------------------------------------------------------
  // 5. No text limit when MAX_TEXT_CHARS unset
  // ------------------------------------------------------------------
  {
    const bigText = 'indemnify '.repeat(200); // 2000 chars, no limit set
    const payload = JSON.stringify({ text: bigText });
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    assert('No char limit → 200', r.status === 200, `got ${r.status}`);
  }

  // ------------------------------------------------------------------
  // 6. File upload — no file part → 400 no_file
  // ------------------------------------------------------------------
  {
    const boundary = '----TestBoundary1234';
    // A multipart body with no file part
    const body = `--${boundary}--\r\n`;
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }, body);
    assert('No file part → 400', r.status === 400, `got ${r.status}`);
    assert('No file part → error = no_file', r.body.error === 'no_file', JSON.stringify(r.body));
  }

  // ------------------------------------------------------------------
  // 7. File upload — unsupported type (.txt) → 415 unsupported_type
  // ------------------------------------------------------------------
  {
    const boundary = '----TestBoundary5678';
    const fileContent = 'This is a plain text file.';
    const body =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="contract.txt"\r\n` +
      `Content-Type: text/plain\r\n\r\n` +
      `${fileContent}\r\n` +
      `--${boundary}--\r\n`;
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }, body);
    assert('TXT file → 415', r.status === 415, `got ${r.status}`);
    assert('TXT file → error = unsupported_type', r.body.error === 'unsupported_type', JSON.stringify(r.body));
  }

  // ------------------------------------------------------------------
  // 8. File upload — valid PDF → 200 with analysisId
  // ------------------------------------------------------------------
  {
    const boundary = '----TestBoundaryPDF';
    const pdfBytes = '%PDF-1.4 fake pdf content for smoke test';
    const body =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="contract.pdf"\r\n` +
      `Content-Type: application/pdf\r\n\r\n` +
      `${pdfBytes}\r\n` +
      `--${boundary}--\r\n`;
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }, body);
    assert('Valid PDF → 200', r.status === 200, `got ${r.status}`);
    assert('Valid PDF → analysisId present', typeof r.body.analysisId === 'string', JSON.stringify(r.body));
    assert('Valid PDF → status = processing', r.body.status === 'processing', JSON.stringify(r.body));
    assert('Valid PDF → documentName = contract.pdf', r.body.documentName === 'contract.pdf', JSON.stringify(r.body));

    // Confirm the row is in SQLite
    const db = require('./db/client');
    const row = db.prepare('SELECT * FROM analyses WHERE id = ?').get(r.body.analysisId);
    assert('Valid PDF → row in SQLite', row !== undefined, 'no row found');
    assert('Valid PDF → status = processing in DB', row && row.status === 'processing', row ? row.status : 'no row');
    assert('Valid PDF → file_path non-null in DB', row && row.file_path !== null, row ? row.file_path : 'no row');
    assert('Valid PDF → input_method = file in DB', row && row.input_method === 'file', row ? row.input_method : 'no row');
  }

  // ------------------------------------------------------------------
  // 9. File upload — oversized file → 413 file_too_large
  // ------------------------------------------------------------------
  {
    const boundary = '----TestBoundaryBIG';
    // 21 MB of content
    const bigContent = 'x'.repeat(21 * 1024 * 1024);
    const header =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="big.pdf"\r\n` +
      `Content-Type: application/pdf\r\n\r\n`;
    const footer = `\r\n--${boundary}--\r\n`;
    const fullBody = header + bigContent + footer;
    const r = await request({
      host: HOST, port: PORT, path: '/analyses', method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': Buffer.byteLength(fullBody),
      },
    }, fullBody);
    assert('Oversized PDF → 413', r.status === 413, `got ${r.status}`);
    assert('Oversized PDF → error = file_too_large', r.body.error === 'file_too_large', JSON.stringify(r.body));
  }

  console.log('\n=== Done ===\n');

  // Clean up temp DB
  try { fs.unlinkSync(process.env.DB_PATH); } catch {}

  process.exit(process.exitCode || 0);
}, 300);
