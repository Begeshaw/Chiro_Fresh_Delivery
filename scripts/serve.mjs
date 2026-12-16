import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 5173);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const BLOCKED_PREFIXES = ['/.env', '/.git', '/server/', '/supabase/'];

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    let urlPath = decodeURIComponent(reqUrl.pathname);
    if (urlPath === '/') urlPath = '/index.html';
    if (urlPath === '/login') urlPath = '/pages/login.html';
    if (urlPath === '/register') urlPath = '/pages/register.html';
    if (urlPath === '/products') urlPath = '/pages/products.html';

    if (BLOCKED_PREFIXES.some((p) => urlPath.startsWith(p))) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const resolved = path.resolve(ROOT_DIR, `.${urlPath}`);
    if (!resolved.startsWith(ROOT_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let stat = await fs.stat(resolved).catch(() => null);
    let targetFile = resolved;
    if (stat?.isDirectory()) {
      targetFile = path.join(resolved, 'index.html');
      stat = await fs.stat(targetFile).catch(() => null);
    }

    if (!stat || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 - Page Not Found</h1><p><a href="/index.html">Return to Chiro Fresh Delivery</a></p>');
      return;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const body = await fs.readFile(targetFile);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(err instanceof Error ? err.message : 'Internal server error');
  }
});

server.listen(PORT, () => {
  console.log(`Chiro Fresh Delivery static server listening on http://localhost:${PORT}`);
});
