'use strict';

const db = require('./client');

/**
 * Insert a new analysis record with status = 'processing'.
 *
 * @param {object} record
 * @param {string} record.id              - UUID v4
 * @param {string} record.document_name
 * @param {string} record.submitted_at    - ISO 8601 timestamp
 * @param {string} record.input_method    - 'file' | 'text'
 * @param {string|null} record.file_path  - null for text submissions
 * @returns {object} The record that was inserted
 */
function insertAnalysis(record) {
  const stmt = db.prepare(`
    INSERT INTO analyses
      (id, document_name, submitted_at, input_method,
       file_path, extracted_text, overall_risk_score, status)
    VALUES
      (:id, :document_name, :submitted_at, :input_method,
       :file_path, NULL, NULL, 'processing')
  `);

  stmt.run({
    id: record.id,
    document_name: record.document_name,
    submitted_at: record.submitted_at,
    input_method: record.input_method,
    file_path: record.file_path ?? null,
  });

  return record;
}

module.exports = { insertAnalysis };
