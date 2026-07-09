'use strict';

const { randomUUID } = require('node:crypto');
const busboy = require('busboy');
const { validateFileMeta, validateFileSize, getExtension, MAX_FILE_BYTES } = require('../validation/file-upload');
const { validateTextSubmission } = require('../validation/text-submission');
const { saveUploadedFile } = require('../ingestion/file-store');
const { insertAnalysis } = require('../db/analyses');
const logger = require('../logger');

/**
 * Send a JSON error response.
 *
 * @param {ServerResponse} res
 * @param {number}         statusCode
 * @param {string}         errorCode
 * @param {string}         message
 */
function sendError(res, statusCode, errorCode, message) {
  const body = JSON.stringify({ error: errorCode, message });
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * Handle a multipart (file upload) submission.
 *
 * @param {IncomingMessage} req
 * @param {ServerResponse}  res
 */
function handleFileUpload(req, res) {
  const analysisId = randomUUID();
  let settled = false;   // guard against responding twice
  let filePartSeen = false; // track whether a file part arrived at all

  function finish(statusCode, body) {
    if (settled) return;
    settled = true;
    const payload = JSON.stringify(body);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    });
    res.end(payload);
  }

  let bb;
  try {
    bb = busboy({ headers: req.headers, limits: { files: 1 } });
  } catch {
    sendError(res, 400, 'bad_request', 'Malformed multipart request.');
    return;
  }

  bb.on('file', (fieldname, stream, info) => {
    filePartSeen = true;
    const { filename, mimeType } = info;

    // --- T-03: validate file metadata before writing anything ---
    const metaResult = validateFileMeta({ mimeType, filename });
    if (!metaResult.ok) {
      logger.warn('validation_rejected', {
        reason: metaResult.errorCode,
        fileExtension: filename ? filename.slice(filename.lastIndexOf('.')).toLowerCase() : null,
        fileSizeBytes: null, // size not yet known at this point
      });
      stream.resume(); // drain so busboy can clean up
      finish(metaResult.statusCode, { error: metaResult.errorCode, message: metaResult.message });
      return;
    }

    const extension = getExtension(filename);
    let byteCount = 0;
    let limitExceeded = false;

    // Track bytes; abort and reject if the limit is exceeded mid-stream.
    stream.on('data', (chunk) => {
      byteCount += chunk.length;
      if (!limitExceeded) {
        const sizeResult = validateFileSize(byteCount);
        if (!sizeResult.ok) {
          limitExceeded = true;
          stream.destroy();
          logger.warn('validation_rejected', {
            reason: sizeResult.errorCode,
            fileSizeBytes: byteCount,
            fileExtension: extension,
          });
          finish(sizeResult.statusCode, { error: sizeResult.errorCode, message: sizeResult.message });
        }
      }
    });

    // --- T-05: stream directly to disk ---
    saveUploadedFile(stream, analysisId, extension)
      .then((filePath) => {
        if (settled) return; // size-limit path already responded

        // T-08: log submission received — byte count is now final
        logger.info('submission_received', {
          analysisId,
          inputMethod: 'file',
          fileSizeBytes: byteCount,
        });

        const submittedAt = new Date().toISOString();

        // --- T-06: insert analysis record ---
        let inserted;
        try {
          inserted = insertAnalysis({
            id: analysisId,
            document_name: filename,
            submitted_at: submittedAt,
            input_method: 'file',
            file_path: filePath,
          });
        } catch (err) {
          logger.error('db_insert_failed', { analysisId, error: err.message });
          finish(500, { error: 'db_insert_failed', message: 'Failed to save the analysis record.' });
          return;
        }

        logger.info('analysis_inserted', { analysisId });

        // --- T-07: success response ---
        finish(200, {
          analysisId: inserted.id,
          status: 'processing',
          documentName: inserted.document_name,
          submittedAt: inserted.submitted_at,
        });
      })
      .catch((err) => {
        if (settled) return;
        logger.error('file_write_failed', { analysisId, error: err.message });
        finish(500, { error: 'file_write_failed', message: 'Failed to save the uploaded file.' });
      });
  });

  bb.on('filesLimit', () => {
    if (!settled) {
      sendError(res, 400, 'bad_request', 'Only one file per request is allowed.');
    }
  });

  bb.on('error', (err) => {
    if (!settled) {
      logger.error('multipart_parse_error', { analysisId, error: err.message });
      sendError(res, 400, 'bad_request', 'Failed to parse multipart request.');
    }
  });

  bb.on('finish', () => {
    // Only fire no_file if we never received a file part at all.
    // When a file part was seen, the async write chain owns the response.
    if (!filePartSeen && !settled) {
      logger.warn('validation_rejected', { reason: 'no_file', fileSizeBytes: null, fileExtension: null });
      finish(400, { error: 'no_file', message: 'No file was included in the request.' });
    }
  });

  req.pipe(bb);
}

/**
 * Handle a JSON plain-text submission.
 *
 * @param {IncomingMessage} req
 * @param {ServerResponse}  res
 * @param {object}          body  - Parsed JSON body
 */
function handleTextSubmission(req, res, body) {
  // --- T-04: validate text body ---
  const validation = validateTextSubmission(body);
  if (!validation.ok) {
    sendError(res, validation.statusCode, validation.errorCode, validation.message);
    return;
  }

  const analysisId = randomUUID();
  const submittedAt = new Date().toISOString();
  const documentName = (body.documentName && body.documentName.trim())
    ? body.documentName.trim()
    : `Pasted text — ${submittedAt}`;

  // T-08: log submission received
  logger.info('submission_received', {
    analysisId,
    inputMethod: 'text',
    textLength: body.text.length,
  });

  // --- T-06: insert analysis record ---
  let inserted;
  try {
    inserted = insertAnalysis({
      id: analysisId,
      document_name: documentName,
      submitted_at: submittedAt,
      input_method: 'text',
      file_path: null,
    });
  } catch (err) {
    logger.error('db_insert_failed', { analysisId, error: err.message });
    sendError(res, 500, 'db_insert_failed', 'Failed to save the analysis record.');
    return;
  }

  logger.info('analysis_inserted', { analysisId });

  // --- T-07: success response ---
  const payload = JSON.stringify({
    analysisId: inserted.id,
    status: 'processing',
    documentName: inserted.document_name,
    submittedAt: inserted.submitted_at,
  });
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/**
 * Route handler for POST /analyses.
 *
 * Dispatches to the file-upload or text-submission branch based on
 * the request Content-Type header.
 *
 * @param {IncomingMessage} req
 * @param {ServerResponse}  res
 */
function handlePostAnalyses(req, res) {
  const contentType = (req.headers['content-type'] || '').toLowerCase();

  if (contentType.startsWith('multipart/form-data')) {
    handleFileUpload(req, res);
    return;
  }

  if (contentType.startsWith('application/json')) {
    let rawBody = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { rawBody += chunk; });
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        sendError(res, 400, 'bad_request', 'Request body is not valid JSON.');
        return;
      }
      handleTextSubmission(req, res, body);
    });
    req.on('error', () => {
      sendError(res, 400, 'bad_request', 'Failed to read request body.');
    });
    return;
  }

  sendError(res, 415, 'unsupported_media_type', 'Content-Type must be multipart/form-data or application/json.');
}

module.exports = { handlePostAnalyses };
