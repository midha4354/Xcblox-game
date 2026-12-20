// XCBLOX multiplayer server. Rooms per game mode, up to MAX players each.
// Env: PORT (set by the host), ADMIN_PASS (password that proves you are lightning_splashe).
const http = require('http');
const { WebSocketServer } = require('ws');

const MAX = 16;
const MODES = ['survival', 'arena', 'build', 'obby', 'zombie', 'xmas'];
const ADMIN_NAME = 'lightning_splashe';
const DIS = { tornado: 42, flood: 46, meteors: 38, quake: 36 };
const DKEYS = Object.keys(DIS);

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
  let n = 0; rooms.forEach(r => n += r.players.size);
  res.end('XCBLOX server is running. Players online: ' + n + '\n');
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });

const rooms = new Map(); // key -> room
let nextId = 1;

function num(v, lim) { v = +v; return Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0; }
function str(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n); }
function send(p, msg) { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
function broadcast(room, msg, exceptId) {
  const s = JSON.stringify(msg);
  room.players.forEach(p => { if (p.id !== exceptId && p.ws.readyState === 1) p.ws.send(s); });
}
function pub(p) { return { id: p.id, name: p.name, skin: p.skin, equipped: p.equipped, adm: p.adm, prem: p.prem }; }

function findRoom(mode) {
  for (const r of rooms.values()) if (r.mode === mode && r.players.size < MAX) return r;
  const r = { key: mode + '#' + (++nextId), mode, players: new Map(), round: null };
  if (mode === 'survival') r.round = { phase: 'intermission', kind: null, left: 8 };
  rooms.set(r.key, r);
  return r;
}
function uniqueName(room, name) {
  let n = name, i = 2;
  const taken = x => [...room.players.values()].some(p => p.name.toLowerCase() === x.toLowerCase());
  while (taken(n)) n = name.slice(0, 16) + '_' + (i++);
  return n;
}

wss.on('connection', (ws) => {
  const p = { id: nextId++, ws, room: null, name: '', alive: true, x: 0, y: 0, z: 0, ry: 0, hp: 100, tl: '', u: 0, hits: 0, hitT: 0, msgs: 0, msgT: Date.now(), isAlive: true };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - p.msgT > 1000) { p.msgT = now; p.msgs = 0; }
    if (++p.msgs > 60) return; // flood guard
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'join') {
      if (p.room) return;
      const mode = MODES.includes(m.mode) ? m.mode : 'survival';
      const room = findRoom(mode);
      let name = str(m.name, 20).trim() || 'Player';
      let adm = false;
      if (name.toLowerCase() === ADMIN_NAME) {
        if (process.env.ADMIN_PASS && m.apass === process.env.ADMIN_PASS) adm = true;
        else name = 'fake_' + name.slice(0, 15);
      }
      p.name = uniqueName(room, name);
      p.adm = adm; p.prem = !!m.prem;
      p.skin = /^#[0-9a-f]{6}$/i.test(m.skin) ? m.skin : '#f5cd30';
      const eq = m.equipped || {};
      p.equipped = {}; ['hat', 'face', 'back', 'hand'].forEach(s => { p.equipped[s] = eq[s] ? str(eq[s], 20) : null; });
      p.room = room; room.players.set(p.id, p);
      const others = [...room.players.values()].filter(q => q.id !== p.id).map(pub);
      send(p, { t: 'hello', id: p.id, name: p.name, adm: p.adm, room: room.key, players: others, round: room.round ? { phase: room.round.phase, kind: room.round.kind, left: room.round.left } : null });
      broadcast(room, Object.assign({ t: 'join' }, pub(p)), p.id);
      return;
    }
    const room = p.room;
    if (!room) return;

    if (m.t === 'pos') {
      p.x = num(m.x, 400); p.y = num(m.y, 400); p.z = num(m.z, 400); p.ry = num(m.ry, 10);
      p.hp = Math.max(0, Math.min(100, num(m.hp, 100))); p.alive = !!m.al; p.tl = str(m.tl, 12); p.u = num(m.u, 1e9) | 0;
    } else if (m.t === 'chat') {
      const text = str(m.text, 80).trim(); if (!text) return;
      broadcast(room, { t: 'chat', id: p.id, name: p.name, adm: p.adm, prem: p.prem, text });
    } else if (m.t === 'fx') {
      broadcast(room, { t: 'fx', id: p.id, tool: str(m.tool, 12), dx: num(m.dx, 2), dy: num(m.dy, 2), dz: num(m.dz, 2) }, p.id);
    } else if (m.t === 'hit') {
      const target = room.players.get(m.id | 0);
      if (!target || target === p || !p.alive || !target.alive) return;
      if (now - p.hitT > 1000) { p.hitT = now; p.hits = 0; }
      if (++p.hits > 20) return;                       // rate limit
      const dmg = Math.max(0, Math.min(60, num(m.dmg, 60)));
      const d = Math.hypot(p.x - target.x, p.z - target.z);
      if (d > 110 || Math.abs(p.y - target.y) > 80) return; // range check
      send(target, { t: 'dmg', a: dmg, by: p.id });
    } else if (m.t === 'died') {
      const by = room.players.has(m.by | 0) && (m.by | 0) !== p.id ? (m.by | 0) : 0;
      broadcast(room, { t: 'kill', id: p.id, by }, p.id);
    }
  });

  ws.on('close', () => {
    const room = p.room; if (!room) return;
    room.players.delete(p.id);
    if (!room.players.size) rooms.delete(room.key);
    else broadcast(room, { t: 'leave', id: p.id, name: p.name });
  });
  ws.on('error', () => {});
});

// positions: 15 times a second
setInterval(() => {
  rooms.forEach(room => {
    if (room.players.size < 2) return;
    const players = [...room.players.values()].map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, ry: p.ry, hp: p.hp, al: p.alive ? 1 : 0, tl: p.tl, u: p.u }));
    broadcast(room, { t: 'state', players });
  });
}, 66);

// Natural Disaster Survival round clock (shared by everyone in the room)
setInterval(() => {
  rooms.forEach(room => {
    const r = room.round; if (!r) return;
    r.left -= 0.25;
    if (r.left > 0) return;
    if (r.phase === 'intermission') { r.phase = 'disaster'; r.kind = DKEYS[Math.floor(Math.random() * DKEYS.length)]; r.left = DIS[r.kind]; }
    else if (r.phase === 'disaster') { r.phase = 'results'; r.left = 5; }
    else { r.phase = 'intermission'; r.kind = null; r.left = 8; }
    broadcast(room, { t: 'round', phase: r.phase, kind: r.kind, left: r.left });
  });
}, 250);

// drop dead connections
setInterval(() => {
  wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); });
}, 30000);

server.listen(process.env.PORT || 8080, () => console.log('XCBLOX server on port ' + (process.env.PORT || 8080)));
