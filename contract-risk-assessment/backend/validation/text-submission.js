'use strict';

/**
 * Validate the JSON body of a plain-text contract submission.
 *
 * The character limit (MAX_TEXT_CHARS) is conditionally enforced.
 * If the environment variable is not set, the rule is inactive.
 *
 * @param {object} body  - Parsed JSON request body
 * @returns {{ ok: boolean, statusCode?: number, errorCode?: string, message?: string }}
 */
function validateTextSubmission(body) {
  if (body == null || !('text' in body)) {
    return { ok: false, statusCode: 400, errorCode: 'missing_text', message: 'Request body must include a "text" field.' };
  }

  if (typeof body.text !== 'string' || body.text.trim().length === 0) {
    return { ok: false, statusCode: 400, errorCode: 'empty_text', message: 'The "text" field must not be empty or whitespace only.' };
  }

  const maxChars = process.env.MAX_TEXT_CHARS ? Number(process.env.MAX_TEXT_CHARS) : null;
  if (maxChars !== null && body.text.length > maxChars) {
    return {
      ok: false,
      statusCode: 413,
      errorCode: 'text_too_long',
      message: `Text exceeds the ${maxChars}-character limit.`,
    };
  }

  return { ok: true };
}

module.exports = { validateTextSubmission };
