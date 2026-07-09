'use strict';

/**
 * Structured JSON logger.
 *
 * All log entries include a timestamp and, where available, the analysisId
 * so a request can be traced end-to-end.
 *
 * Rules (design §2.6):
 * - Clause text, file content, and file paths that include identifying
 *   information must NOT appear in log entries.
 * - User-supplied names must NOT appear in log entries.
 */

function log(level, event, fields) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...fields,
  };
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(entry));
}

const logger = {
  info: (event, fields = {}) => log('INFO', event, fields),
  warn: (event, fields = {}) => log('WARN', event, fields),
  error: (event, fields = {}) => log('ERROR', event, fields),
};

module.exports = logger;
