/**
 * Copyright IBM Corp. 2025
 *
 * This source code is licensed under the Apache-2.0 license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Handler for POST /api/analyses.
 *
 * Proxies the multipart or JSON submission from the browser to the backend
 * API layer (Node.js server on BACKEND_URL, default http://localhost:3001).
 *
 * When the backend is not yet running this route returns a mock 200 response
 * so the frontend submission flow can be verified end-to-end independently.
 */

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3001';

/**
 * Proxy multipart and JSON POST requests through to the backend API.
 * Falls back to a mock response when the backend is unreachable, so the
 * frontend slice can be exercised without the full backend being in place.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export const postAnalyses = async (req, res) => {
  // Attempt to proxy to the real backend
  try {
    const contentType = req.headers['content-type'] || '';

    let backendResponse;

    if (contentType.includes('multipart/form-data')) {
      // Forward the raw multipart stream to the backend
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 65_000); // NFR-01: 60 s + margin

      try {
        backendResponse = await fetch(`${BACKEND_URL}/analyses`, {
          method: 'POST',
          headers: {
            'content-type': req.headers['content-type'],
            'transfer-encoding': 'chunked',
          },
          body: req, // pipe the readable stream
          duplex: 'half',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    } else {
      backendResponse = await fetch(`${BACKEND_URL}/analyses`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req.body),
      });
    }

    const data = await backendResponse.json();
    res.status(backendResponse.status).json(data);
  } catch (err) {
    // Backend not available — return a mock processing response so the
    // frontend queue display can be verified independently.
    if (
      err.code === 'ECONNREFUSED' ||
      err.name === 'AbortError' ||
      err.message?.includes('fetch failed')
    ) {
      const mockId = crypto.randomUUID();
      return res.status(200).json({
        analysisId: mockId,
        status: 'processing',
        documentName: req.headers['content-type']?.includes('multipart')
          ? '(file — backend offline)'
          : req.body?.documentName ||
            `Pasted text — ${new Date().toISOString()}`,
        submittedAt: new Date().toISOString(),
        _mock: true,
      });
    }

    console.error('POST /api/analyses proxy error:', err.message);
    res.status(500).json({
      error: 'proxy_error',
      message: 'Could not reach the analysis backend.',
    });
  }
};

export default { postAnalyses };
