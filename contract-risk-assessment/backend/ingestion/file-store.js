'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');

const fileStoreRoot = process.env.FILE_STORE_PATH
  ? path.resolve(process.env.FILE_STORE_PATH)
  : path.resolve(__dirname, '../data/files');

const uploadsDir = path.join(fileStoreRoot, 'uploads');

// Ensure the uploads directory exists at module load time.
fs.mkdirSync(uploadsDir, { recursive: true });

/**
 * Stream an uploaded file from the busboy file stream to disk.
 *
 * The file is written only after file-upload validation has passed.
 * If the write fails, the partially written file is removed before
 * the error is surfaced.
 *
 * @param {Readable} stream      - Readable stream from the busboy file event
 * @param {string}   analysisId  - UUID v4 used as the file name stem
 * @param {string}   extension   - Lower-cased file extension, e.g. '.pdf'
 * @returns {Promise<string>}    - Absolute path of the saved file
 */
async function saveUploadedFile(stream, analysisId, extension) {
  const filename = `${analysisId}${extension}`;
  const filePath = path.join(uploadsDir, filename);

  const writeStream = fs.createWriteStream(filePath);

  try {
    await pipeline(stream, writeStream);
  } catch (err) {
    // Remove the partial file so we don't leave orphaned data on disk.
    fs.unlink(filePath, () => {});
    throw err;
  }

  return filePath;
}

module.exports = { saveUploadedFile };
