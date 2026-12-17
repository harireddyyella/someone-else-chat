const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const GEO_DB = path.join(ROOT, 'region-ranges.json');
let geoTries = null;
const stateNames = { AP: 'Andhra Pradesh', TG: 'Telangana' };
function clientIp(req, ws) {
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  }
  return ws._socket.remoteAddress || '';
}
function stateFromIp(ip) {
  if (process.env.NODE_ENV !== 'production' && stateNames[process.env.DEV_GEO_REGION]) return stateNames[process.env.DEV_GEO_REGION];
  if (!geoTries || !ip) return null;
  const clean = ip.split('%')[0].toLowerCase();
  let version = 0;
  let value;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
    version = 4;
    const octets = clean.split('.').map(Number);
    if (octets.some(n => n > 255)) return null;
    value = octets.reduce((n, octet) => (n << 8n) | BigInt(octet), 0n);
  } else {
    let ipv6 = clean;
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ipv6);
    if (mapped) return stateFromIp(mapped[1]);
    if (!ipv6.includes(':')) return null;
    const halves = ipv6.split('::');
    if (halves.length > 2) return null;
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const missing = 8 - left.length - right.length;
    if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
    const parts = [...left, ...Array(missing).fill('0'), ...right];
    if (parts.some(part => !/^[0-9a-f]{1,4}$/.test(part))) return null;
    version = 6;
    value = parts.reduce((n, part) => (n << 16n) | BigInt(`0x${part}`), 0n);
  }
  let node = geoTries[version];
  let found = node.value;
  const bits = version === 4 ? 32 : 128;
  for (let depth = 0; node && depth < bits; depth++) {
    const bit = Number((value >> BigInt(bits - depth - 1)) & 1n);
    node = node.children[bit];
    if (node?.value) found = node.value;
  }
  return stateNames[found] || null;
}
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
const server = http.createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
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
function cleanName(v) { return String(v || '').trim().replace(/\s+/g,' ').slice(0,48); }
function unlink(ws, notify=true) {
  const other = peers.get(ws);
  if (!other) return;
  peers.delete(ws); peers.delete(other);
  if (notify) send(other,'ended');
}
function match(ws) {
  for (const candidate of waiting) {
    if (candidate === ws || candidate.readyState !== WebSocket.OPEN || candidate.gender === ws.gender) continue;
    waiting.delete(candidate); waiting.delete(ws);
    peers.set(ws,candidate); peers.set(candidate,ws);
    send(ws,'matched',{location:candidate.location});
    send(candidate,'matched',{location:ws.location});
    return;
  }
  waiting.add(ws); send(ws,'searching');
}
wss.on('connection', (ws, req) => {
  ws.lastMessage = 0;
  try { ws.detectedState = stateFromIp(clientIp(req, ws)); } catch { ws.detectedState = null; }
  send(ws, 'region', {state: ws.detectedState});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'join') {
      if (ws.location) return;
      const state = ws.detectedState;
      const city = cleanName(m.city);
      if (!['Andhra Pradesh','Telangana'].includes(state) || !['woman','man'].includes(m.gender) || city.length < 2 || m.adult !== true) { send(ws,'error',{message:state ? 'Choose Woman or Man, enter your town, and confirm you are 18+.' : 'We could not detect Andhra Pradesh or Telangana from this connection. Location detection can be inaccurate; please try from a supported network.'}); return; }
      ws.location = {city, state}; ws.gender = m.gender; match(ws); return;
    }
    if (!ws.location) return;
    if (m.type === 'skip') { waiting.delete(ws); unlink(ws); if (ws.readyState === WebSocket.OPEN) match(ws); return; }
    if (m.type === 'leave') { waiting.delete(ws); unlink(ws); return; }
    if (m.type === 'report') { waiting.delete(ws); unlink(ws); send(ws,'reported'); return; }
    if (m.type === 'message') {
      const now = Date.now(); if (now - ws.lastMessage < 250) return; ws.lastMessage = now;
      const text = typeof m.text === 'string' ? m.text.trim().slice(0,500) : '';
      if (!text) return;
      const other = peers.get(ws); if (other) send(other,'message',{text});
    }
  });
  ws.on('close', () => { waiting.delete(ws); unlink(ws); });
});
server.listen(PORT, '0.0.0.0', async () => {
  try {
    const data = JSON.parse(await fs.promises.readFile(GEO_DB, 'utf8'));
    geoTries = {4: {value: null, children: {}}, 6: {value: null, children: {}}};
    for (const [version, startText, prefix, state] of data.records) {
      let node = geoTries[version];
      const bits = version === 4 ? 32 : 128;
      const address = BigInt(startText);
      for (let depth = 0; depth < prefix; depth++) {
        const bit = Number((address >> BigInt(bits - depth - 1)) & 1n);
        node.children[bit] ||= {value: null, children: {}};
        node = node.children[bit];
      }
      node.value = state;
    }
    console.log(`Loaded ${data.records.length} local AP/Telangana IP prefixes from ${GEO_DB}`);
  } catch { console.warn('Regional IP data unavailable; visitors cannot be matched until the app is built with its geolocation data.'); }
  console.log(`Someone Else listening on port ${PORT}`);
});
