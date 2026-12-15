import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestGet as getBus } from '../functions/api/bus.js';
import { onRequestPost as postAuth } from '../functions/api/auth.js';
import { onRequestPost as postSeats } from '../functions/api/seats.js';
import { onRequestPut as putMeta } from '../functions/api/meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const KV_FILE = path.join(ROOT, '.local-kv.json');
const PORT = Number(process.env.PORT || 8788);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const localKV = {
  async get(key, type) {
    try {
      const raw = await fs.readFile(KV_FILE, 'utf8');
      const map = JSON.parse(raw);
      const value = map[key] ?? null;
      if (!value) return null;
      return type === 'json' ? JSON.parse(value) : value;
    } catch {
      return null;
    }
  },
  async put(key, value) {
    let map = {};
    try {
      map = JSON.parse(await fs.readFile(KV_FILE, 'utf8'));
    } catch {
      map = {};
    }
    map[key] = typeof value === 'string' ? value : JSON.stringify(value);
    await fs.writeFile(KV_FILE, JSON.stringify(map, null, 2), 'utf8');
  },
};

const env = {
  BUS_KV: localKV,
  HOST_PIN: process.env.HOST_PIN || '1234',
};

async function toWebRequest(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
  const url = `http://localhost:${PORT}${req.url}`;
  return new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
}

async function sendWebResponse(res, webRes) {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => res.setHeader(key, value));
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath === '/api/bus' && req.method === 'GET') {
    return sendWebResponse(res, await getBus({ request: await toWebRequest(req), env }));
  }
  if (reqPath === '/api/auth' && req.method === 'POST') {
    return sendWebResponse(res, await postAuth({ request: await toWebRequest(req), env }));
  }
  if (reqPath === '/api/seats' && req.method === 'POST') {
    return sendWebResponse(res, await postSeats({ request: await toWebRequest(req), env }));
  }
  if (reqPath === '/api/meta' && req.method === 'PUT') {
    return sendWebResponse(res, await putMeta({ request: await toWebRequest(req), env }));
  }

  const safeRel = path.normalize(reqPath === '/' ? '/index.html' : reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safeRel);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    res.setHeader('content-type', MIME_TYPES[ext] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  console.log(`Wedding Bus local server running at http://localhost:${PORT}`);
  console.log(`Host PIN: ${env.HOST_PIN} (persisted in .local-kv.json)`);
});
