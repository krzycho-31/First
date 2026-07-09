'use strict';

const http = require('node:http');
const { migrate } = require('./db/migrate');
const { handlePostAnalyses } = require('./routes/analyses');
const logger = require('./logger');

// Run schema migrations before accepting any requests.
migrate();

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

const server = http.createServer((req, res) => {
  const { method, url } = req;

  // POST /analyses — contract submission (file upload or pasted text)
  if (method === 'POST' && url === '/analyses') {
    handlePostAnalyses(req, res);
    return;
  }

  // All other routes are not implemented in this slice.
  const body = JSON.stringify({ error: 'not_found', message: `${method} ${url} is not a recognised endpoint.` });
  res.writeHead(404, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
});

server.listen(PORT, () => {
  logger.info('server_started', { port: PORT });
  // Also log to stdout in plain text for operator convenience.
  // eslint-disable-next-line no-console
  console.log(`Contract Risk Assessment backend listening on port ${PORT}`);
});
