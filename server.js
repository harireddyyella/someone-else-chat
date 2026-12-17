const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};

function adminAuthorized(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const match = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(req.headers.authorization || '');
  if (!match) return false;
  let decoded;
  try { decoded = Buffer.from(match[1], 'base64').toString('utf8'); } catch { return false; }
  const separator = decoded.indexOf(':');
  if (separator < 0 || decoded.slice(0, separator) !== 'admin') return false;
  const actual = Buffer.from(decoded.slice(separator + 1));
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && crypto.timingSafeEqual(actual, wanted);
}

function requireAdmin(req, res) {
  if (!process.env.ADMIN_PASSWORD) { res.writeHead(404, {'Cache-Control':'no-store'}).end('Not found'); return false; }
  if (!adminAuthorized(req)) {
    res.writeHead(401, {'WWW-Authenticate':'Basic realm="Someone Else admin", charset="UTF-8"','Cache-Control':'no-store'}).end('Admin login required');
    return false;
  }
  return true;
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/admin' || pathname === '/admin/') {
    if (!requireAdmin(req, res)) return;
    fs.readFile(path.join(ROOT, 'admin.html'), (err, data) => {
      if (err) { res.writeHead(500, {'Cache-Control':'no-store'}).end('Dashboard unavailable'); return; }
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'"});
      res.end(data);
    });
    return;
  }
  if (pathname === '/admin/stats') {
    if (!requireAdmin(req, res)) return;
    const participants = [...wss.clients].filter(client => client.readyState === WebSocket.OPEN && client.joined).length;
    res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify({participants, waiting: waiting.size, activeChats: peers.size / 2, updatedAt: new Date().toISOString()}));
    return;
  }
  const requested = pathname === '/' ? 'index.html' : pathname.slice(1);
  const file = path.resolve(ROOT, requested);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data:"});
    res.end(data);
  });
});

const wss = new WebSocketServer({server, maxPayload: 2048});
const waiting = new Set();
const peers = new Map();
const send = (ws, type, data={}) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({type,...data})); };

function unlink(ws, notify=true) {
  const other = peers.get(ws);
  if (!other) return;
  peers.delete(ws);
  peers.delete(other);
  if (notify) send(other, 'ended');
}

function match(ws) {
  const candidates = [...waiting].filter(candidate => candidate !== ws && candidate.readyState === WebSocket.OPEN && candidate.gender !== ws.gender);
  if (!candidates.length) {
    waiting.add(ws);
    send(ws, 'searching');
    return;
  }
  const other = candidates[Math.floor(Math.random() * candidates.length)];
  waiting.delete(other);
  waiting.delete(ws);
  peers.set(ws, other);
  peers.set(other, ws);
  send(ws, 'matched');
  send(other, 'matched');
}

wss.on('connection', ws => {
  ws.joined = false;
  ws.lastMessage = 0;
  ws.on('message', raw => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'join') {
      if (ws.joined) return;
      if (!['woman', 'man'].includes(message.gender) || message.adult !== true) {
        send(ws, 'error', {message: 'Choose Woman or Man and confirm you are 18 or older.'});
        return;
      }
      ws.gender = message.gender;
      ws.joined = true;
      match(ws);
      return;
    }
    if (!ws.joined) return;
    if (message.type === 'skip') {
      waiting.delete(ws);
      unlink(ws);
      if (ws.readyState === WebSocket.OPEN) match(ws);
      return;
    }
    if (message.type === 'leave') { waiting.delete(ws); unlink(ws); ws.joined = false; return; }
    if (message.type === 'report') { waiting.delete(ws); unlink(ws); send(ws, 'reported'); return; }
    if (message.type === 'message') {
      const now = Date.now();
      if (now - ws.lastMessage < 250) return;
      ws.lastMessage = now;
      const text = typeof message.text === 'string' ? message.text.trim().slice(0, 500) : '';
      if (!text) return;
      const other = peers.get(ws);
      if (other) send(other, 'message', {text});
    }
  });
  ws.on('close', () => { waiting.delete(ws); unlink(ws); });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Someone Else listening on port ${PORT}`));
