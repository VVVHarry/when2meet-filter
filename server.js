'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const apiHandler = require('./api/when2meet');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/when2meet') {
    req.query = Object.fromEntries(url.searchParams.entries());
    await apiHandler(req, res);
    return;
  }

  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${filePath}`);

  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.statusCode = err.code === 'ENOENT' ? 404 : 500;
      res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.statusCode = 200;
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`When2meet Filter running at http://localhost:${PORT}`);
});
