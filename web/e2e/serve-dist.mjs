// Serve dist-web sob /demos/invoice-automation/, como a hospedagem estática publicada.
// Sem reescrita de rotas: as rotas internas são hash (#/...), então o servidor só entrega index.html na raiz.
// Arquivo inexistente é 404 (sem fallback), para que um asset quebrado apareça nos testes.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.resolve(here, '../../dist-web');
const prefix = '/demos/invoice-automation/';
const port = Number(process.env.PORT ?? 4761);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/') { res.writeHead(302, { Location: prefix }); return res.end(); }
  if (!url.pathname.startsWith(prefix)) { res.writeHead(404); return res.end('not found'); }
  let rel = url.pathname.slice(prefix.length) || 'index.html';
  let file = path.join(root, rel);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}).listen(port, process.env.HOST ?? '127.0.0.1', () => console.log(`dist-web em http://127.0.0.1:${port}${prefix}`));
