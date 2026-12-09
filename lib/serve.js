// Server HTTP sederhana: melayani file statis di public/ dan handler di api/*.
// Dipakai dev-server (lokal) dan server.js (hosting internal). Vercel TIDAK memakai ini.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

export async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
      const mod = await import(pathToFileURL(path.join(root, 'api', `${name}.js`)).href);
      return await mod.default(req, res);
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const full = path.join(root, 'public', path.normalize(file));
    if (!full.startsWith(path.join(root, 'public'))) throw new Error('forbidden');
    const data = await readFile(full);
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    if (!res.headersSent) { res.writeHead(404); res.end('Not found'); }
  }
}

export function listen(port, label = 'CRS') {
  return http.createServer(handle).listen(port, () => {
    console.log(`${label} → http://localhost:${port}  (STORAGE=${process.env.STORAGE || 'memory'})`);
  });
}
