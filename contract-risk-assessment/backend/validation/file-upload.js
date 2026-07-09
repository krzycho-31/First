'use strict';

/**
 * Allowed MIME types and their corresponding file extensions.
 * Both the MIME type AND the extension must match for a file to be accepted.
 */
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx']);

/** 20 MB in bytes */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * Validate the metadata available at the start of a multipart file part.
 *
 * @param {object} params
 * @param {string} params.mimeType    - Content-Type of the file part
 * @param {string} params.filename    - Original filename from the browser
 * @returns {{ ok: boolean, statusCode?: number, errorCode?: string, message?: string }}
 */
function validateFileMeta({ mimeType, filename }) {
  if (!filename) {
    return { ok: false, statusCode: 400, errorCode: 'no_file', message: 'No file was included in the request.' };
  }

  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();

  const mimeOk = ALLOWED_MIME_TYPES.has(mimeType);
  const extOk = ALLOWED_EXTENSIONS.has(ext);

  if (!mimeOk || !extOk) {
    return {
      ok: false,
      statusCode: 415,
      errorCode: 'unsupported_type',
      message: `Only PDF and DOCX files are accepted. Received MIME type "${mimeType}" with extension "${ext}".`,
    };
  }

  return { ok: true };
}

/**
 * Return the file extension from an original filename (lower-cased).
 *
 * @param {string} filename
 * @returns {string}  e.g. '.pdf'
 */
function getExtension(filename) {
  return filename.slice(filename.lastIndexOf('.')).toLowerCase();
}

/**
 * Validate that a byte count does not exceed the file size limit.
 *
 * This is a pure helper intended for unit testing; the route calls it as bytes
 * accumulate from the stream.
 *
 * @param {number} byteCount - Number of bytes received so far
 * @returns {{ ok: boolean, statusCode?: number, errorCode?: string, message?: string }}
 */
function validateFileSize(byteCount) {
  if (byteCount > MAX_FILE_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      errorCode: 'file_too_large',
      message: `File exceeds the 20 MB size limit.`,
    };
  }
  return { ok: true };
}

module.exports = {
  validateFileMeta,
  validateFileSize,
  getExtension,
  MAX_FILE_BYTES,
};
