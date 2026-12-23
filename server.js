'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 0) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = value;
  }
}

const ROOT = __dirname;
loadEnv(path.join(ROOT, '.env'));
// Render supplies PORT and requires the server to bind to 0.0.0.0.
// For local-only development, set HOST=127.0.0.1 in your .env file.
const PORT = Number(process.env.PORT || 10000);
const HOST = process.env.HOST || '0.0.0.0';
const API_KEY = process.env.MAIL7_API_KEY || '';
const DATA_FILE = path.join(ROOT, 'data.json');
const PUBLIC_DIR = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

let inboxes = {};
try { if (fs.existsSync(DATA_FILE)) inboxes = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { inboxes = {}; }
function saveData() {
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(inboxes, null, 2), { mode: 0o600 });
  fs.renameSync(temp, DATA_FILE);
}
function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 20_000) reject(new Error('Anfrage zu groß.')); });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('Ungültiges JSON.')); }
    });
    req.on('error', reject);
  });
}
async function mail7(pathname, options = {}) {
  if (!API_KEY) throw Object.assign(new Error('Bitte trage zuerst deinen Mail7-API-Key in die .env-Datei ein.'), { status: 503 });
  const response = await fetch(`https://api.mail7.app/v1${pathname}`, {
    ...options,
    headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
    signal: AbortSignal.timeout(20_000)
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `Mail7 antwortete mit HTTP ${response.status}.`;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}
function getInbox(localId) {
  if (!/^[a-f0-9-]{36}$/i.test(localId || '') || !inboxes[localId]) return null;
  return inboxes[localId];
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  if (req.method === 'GET' && pathname === '/api/health') {
    return json(res, 200, { ok: true, configured: Boolean(API_KEY) });
  }
  try {
    if (req.method === 'POST' && pathname === '/api/inboxes') {
      const created = await mail7('/inboxes', { method: 'POST', body: JSON.stringify({ kind: 'temp' }) });
      if (!created.id || !created.address) throw new Error('Mail7 hat keine gültige Inbox zurückgegeben.');
      const localId = crypto.randomUUID();
      inboxes[localId] = { id: created.id, address: created.address, created_at: created.created_at || new Date().toISOString(), expires_at: created.expires_at || null };
      saveData();
      return json(res, 201, { id: localId, address: created.address, created_at: inboxes[localId].created_at, expires_at: inboxes[localId].expires_at });
    }
    if (req.method === 'GET' && pathname === '/api/inboxes') {
      const list = Object.entries(inboxes).map(([id, item]) => ({ id, address: item.address, created_at: item.created_at, expires_at: item.expires_at }));
      return json(res, 200, { inboxes: list });
    }
    const messagesMatch = pathname.match(/^\/api\/inboxes\/([a-f0-9-]{36})\/messages$/i);
    if (req.method === 'GET' && messagesMatch) {
      const inbox = getInbox(messagesMatch[1]);
      if (!inbox) return json(res, 404, { error: 'Diese Inbox wurde nicht gefunden.' });
      const data = await mail7(`/inboxes/${encodeURIComponent(inbox.id)}/messages?limit=50`);
      return json(res, 200, { messages: data.messages || [] });
    }
    const messageMatch = pathname.match(/^\/api\/inboxes\/([a-f0-9-]{36})\/messages\/([a-zA-Z0-9_-]+)$/i);
    if (req.method === 'GET' && messageMatch) {
      const inbox = getInbox(messageMatch[1]);
      if (!inbox) return json(res, 404, { error: 'Diese Inbox wurde nicht gefunden.' });
      const message = await mail7(`/messages/${encodeURIComponent(messageMatch[2])}`);
      if (message.inbox_id !== inbox.id) return json(res, 404, { error: 'Nachricht gehört nicht zu dieser Inbox.' });
      return json(res, 200, { message });
    }
    const inboxMatch = pathname.match(/^\/api\/inboxes\/([a-f0-9-]{36})$/i);
    if (req.method === 'DELETE' && inboxMatch) {
      const localId = inboxMatch[1];
      const inbox = getInbox(localId);
      if (!inbox) return json(res, 404, { error: 'Diese Inbox wurde nicht gefunden.' });
      await mail7(`/inboxes/${encodeURIComponent(inbox.id)}`, { method: 'DELETE' });
      delete inboxes[localId]; saveData();
      return json(res, 200, { ok: true });
    }
    if (pathname.startsWith('/api/')) return json(res, 404, { error: 'API-Endpunkt nicht gefunden.' });
  } catch (error) {
    const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 502;
    return json(res, status, { error: error.message || 'Ein unerwarteter Fehler ist aufgetreten.' });
  }

  // Static files
  let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname.replace(/^\/+/, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'Nicht erlaubt.' });
  fs.readFile(filePath, (error, content) => {
    if (error) return json(res, 404, { error: 'Datei nicht gefunden.' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(content);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`\nMail7 TempMail läuft: http://${HOST}:${PORT}`);
  if (!API_KEY) console.log('Noch nicht eingerichtet: MAIL7_API_KEY in .env eintragen.');
  console.log('Zum Beenden: Ctrl + C\n');
});
