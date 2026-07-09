/**
 * Copyright IBM Corp. 2025
 *
 * This source code is licensed under the Apache-2.0 license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Client-side API functions for contract upload.
 * Calls the POST /analyses endpoint on the backend.
 *
 * The endpoint accepted shapes:
 *   - multipart/form-data with a "file" field for file uploads
 *   - application/json { text, documentName? } for pasted-text submissions
 */

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const ACCEPTED_EXTENSIONS = ['.pdf', '.docx'];

/**
 * Validates a File object client-side before the upload is initiated (AD-05).
 *
 * @param {File} file
 * @returns {{ valid: boolean, errorCode?: string, message?: string }}
 */
export const validateFile = (file) => {
  if (!file) {
    return { valid: false, errorCode: 'no_file', message: 'No file selected.' };
  }

  const ext = '.' + file.name.split('.').pop().toLowerCase();
  if (
    !ACCEPTED_EXTENSIONS.includes(ext) ||
    !ACCEPTED_MIME_TYPES.includes(file.type)
  ) {
    return {
      valid: false,
      errorCode: 'unsupported_type',
      message: 'Only PDF and DOCX files are accepted.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      errorCode: 'file_too_large',
      message: 'File must be 20 MB or smaller.',
    };
  }

  return { valid: true };
};

/**
 * Submit a file upload to POST /api/analyses.
 *
 * @param {File} file
 * @returns {Promise<{ analysisId: string, status: string, documentName: string, submittedAt: string }>}
 */
export const submitFileUpload = async (file) => {
  const body = new FormData();
  body.append('file', file);

  const response = await fetch('/api/analyses', {
    method: 'POST',
    body,
  });

  const data = await response.json();

  if (!response.ok) {
    const err = new Error(data.message || 'Upload failed.');
    err.errorCode = data.error;
    err.status = response.status;
    throw err;
  }

  return data;
};

/**
 * Submit pasted plain text to POST /api/analyses.
 *
 * @param {{ text: string, documentName?: string }} payload
 * @returns {Promise<{ analysisId: string, status: string, documentName: string, submittedAt: string }>}
 */
export const submitTextSubmission = async ({ text, documentName }) => {
  const response = await fetch('/api/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, documentName }),
  });

  const data = await response.json();

  if (!response.ok) {
    const err = new Error(data.message || 'Submission failed.');
    err.errorCode = data.error;
    err.status = response.status;
    throw err;
  }

  return data;
};
