'use strict';

const db = require('./client');

/**
 * Run schema migrations. Called once at server startup before any requests
 * are handled. Uses CREATE TABLE IF NOT EXISTS so re-running is safe.
 *
 * Only the `analyses` table is created here. The `findings` and
 * `dispositions` tables are out of scope for this slice.
 */
function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS analyses (
      id                TEXT PRIMARY KEY,
      document_name     TEXT NOT NULL,
      submitted_at      TEXT NOT NULL,
      input_method      TEXT NOT NULL,
      file_path         TEXT,
      extracted_text    TEXT,
      overall_risk_score TEXT,
      status            TEXT NOT NULL
    );
  `);
}

module.exports = { migrate };
