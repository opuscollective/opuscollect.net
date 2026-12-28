// A SIMULATED Discord for local QA (never real Discord, never production). No dependencies.
// Run: node scripts/qa-sessions/mock-discord.mjs [port=8793]   (the Worker's .dev.vars: DISCORD_API_MOCK=http://127.0.0.1:<port>)
// It keeps Discord-like state in memory (guild, roles, channels with permission overwrites, invites, members, voice states)
// and answers the endpoints src/server/discord-link.ts uses, with Discord's status codes and error bodies.
// Control API for the test script under /__ctl/: reset, bot-perms, voice, member, delete-channel, fail, state,
// latency { ms } (every Discord answer takes that long), calls (what was asked, in order; { reset: true } empties the list),
// channel { id, name, user_limit, lock } (someone changes a channel inside Discord),
// intent { on } (the Presence intent, off after a reset) and presence { user, status, activities } (what Discord shows for someone).
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.argv[2] || process.env.MOCK_DISCORD_PORT || 8793);
export const GUILD = process.env.MOCK_GUILD || '800000000000000001';
export const BOT = '900000000000000099';
const BOT_ROLE = '800000000000000777';
const MUTE = 1n << 22n, SEND = 1n << 11n;
const CONNECT = 1n << 20n, MANAGE_ROLES = 1n << 28n, MOVE = 1n << 24n, ADMIN = 1n << 3n;
const ALL_BOT = String((1n << 10n) | (1n << 20n) | (1n << 4n) | (1n << 0n) | MANAGE_ROLES | MOVE | MUTE | SEND);

let S;
let nextId = 810000000000000000n;
const newId = () => String(nextId++);
function fresh() {
  S = {
    roles: [{ id: GUILD, name: '@everyone', permissions: String((1n << 10n) | (1n << 20n)) }, { id: BOT_ROLE, name: 'Opus', permissions: ALL_BOT, position: 50, managed: true, tags: { bot_id: BOT } }],
    botRoles: [BOT_ROLE], members: new Set([BOT]), channels: [], invites: [], voice: {}, fail: null, usernames: {}, intent: false, presence: {},
    held: {}, commands: [], messages: [], endpoint: null, patches: [],
    latency: S?.latency ?? 0, calls: [], renames: {},
  };
}
fresh();

const log = (m, p, s) => console.log(`${new Date().toISOString().slice(11, 19)} ${m} ${p} -> ${s}`);
const botPerms = () => {
  let p = 0n;
  for (const r of S.roles) if (r.id === GUILD || S.botRoles.includes(r.id)) p |= BigInt(r.permissions);
  return p & ADMIN ? ~0n : p;
};
const err = (code, message) => ({ code, message });
const chan = (id) => S.channels.find((c) => c.id === id);
const canConnect = (c, user) => {
  const ev = c.permission_overwrites.find((o) => o.id === GUILD);
  const me = c.permission_overwrites.find((o) => o.id === user);
  if (me && (BigInt(me.allow) & CONNECT)) return true;
  if (me && (BigInt(me.deny) & CONNECT)) return false;
  return !(ev && (BigInt(ev.deny) & CONNECT));
};
const stateOf = (u) => {
  const v = S.voice[u];
  return v ? { guild_id: GUILD, channel_id: v.channel_id, user_id: u, mute: !!v.mute, deaf: !!v.deaf, self_mute: !!v.self_mute, self_deaf: !!v.self_deaf, suppress: false } : null;
};

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const t = Buffer.concat(chunks).toString();
  if (!t) return {};
  try { return JSON.parse(t); } catch { return Object.fromEntries(new URLSearchParams(t)); }
}

async function api(method, path, body, res, auth) {
  const send = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); return status; };
  let m;
  if (method === 'GET' && path === '/applications/@me') return send(200, { id: S.app || BOT, name: 'Opus', flags: S.intent ? 1 << 13 : 0, interactions_endpoint_url: S.endpoint, ...(S.key ? { verify_key: S.key } : {}) });
  // Discord checks the address itself with a good and a bad signature; the simulation only keeps it.
  if (method === 'PATCH' && path === '/applications/@me') { S.endpoint = body.interactions_endpoint_url ?? null; return send(200, { id: BOT }); }
  if (/^\/applications\/\d+\/guilds\/\d+\/commands$/.test(path)) {
    if (method === 'GET') return send(200, S.commands);
    if (method === 'POST') { S.commands = S.commands.filter((c) => c.name !== body.name); S.commands.push(body); return send(201, body); }
  }
  // A person signing in: the code 'as-<id>[-<email>]' becomes a token for that person (an email here is one Discord confirmed; '!' before it = not confirmed).
  const as = /^Bearer mock-as-(\d+)(?:-(.+))?$/.exec(auth ?? '');
  if (method === 'GET' && path === '/users/@me' && as) return send(200, { id: as[1], username: S.usernames[as[1]] || 'user' + as[1].slice(-3), avatar: null, ...(as[2] ? { email: as[2].replace(/^!/, ''), verified: !as[2].startsWith('!') } : {}) });
  if (method === 'GET' && path === '/users/@me') return send(200, { id: BOT, username: 'Opus', bot: true });
  if ((m = path.match(/^\/users\/(\d+)$/)) && method === 'GET') return send(200, { id: m[1], username: S.usernames[m[1]] || 'user' + m[1].slice(-3), avatar: S.avatars?.[m[1]] ?? null });
  if (method === 'POST' && path === '/oauth2/token') return send(200, { access_token: String(body.code ?? '').startsWith('as-') ? 'mock-' + body.code : 'mock-token', token_type: 'Bearer' });
  if ((m = path.match(/^\/guilds\/(\d+)(\/.*)?$/))) {
    if (m[1] !== GUILD) return send(404, err(10004, 'Unknown Guild'));
    const rest = m[2] || '';
    if (rest === '' && method === 'GET') return send(200, { id: GUILD, name: 'Opus Collective (mock)', approximate_member_count: 2171, approximate_presence_count: 288, premium_subscription_count: 10, verification_level: 2 });
    if (rest === '/onboarding' && method === 'GET') return send(200, { enabled: true, mode: 0, default_channel_ids: [], prompts: S.onboarding ?? [] });
    if (rest === '/roles' && method === 'POST') {
      if (!(botPerms() & MANAGE_ROLES)) return send(403, err(50013, 'Missing Permissions'));
      const r = { id: newId(), name: String(body.name), permissions: String(body.permissions ?? '0'), position: 1, managed: false };
      S.roles.push(r); return send(200, r);
    }
    if ((m = rest.match(/^\/members\/(\d+)\/roles\/(\d+)$/))) {
      const role = S.roles.find((r) => r.id === m[2]), top = Math.max(...S.roles.filter((r) => S.botRoles.includes(r.id)).map((r) => r.position ?? 0));
      if (!S.members.has(m[1])) return send(404, err(10007, 'Unknown Member'));
      if (!role) return send(404, err(10011, 'Unknown Role'));
      if (!(botPerms() & MANAGE_ROLES) || (role.position ?? 0) >= top) return send(403, err(50013, 'Missing Permissions'));
      const h = new Set(S.held[m[1]] ?? []); if (method === 'PUT') h.add(m[2]); else h.delete(m[2]);
      S.held[m[1]] = [...h]; return send(204);
    }
    if (rest === '/channels' && method === 'GET') return send(200, S.channels);
    if (rest === '/channels' && method === 'POST') {
      const type = Number(body.type ?? 0);
      if (type === 4 || type === 2) {
        if (!(botPerms() & (1n << 4n))) return send(403, err(50013, 'Missing Permissions'));
        const c = { id: newId(), type, name: String(body.name || 'channel'), parent_id: body.parent_id ?? null, user_limit: Number(body.user_limit ?? 0), position: Number(body.position ?? 0), permission_overwrites: (body.permission_overwrites ?? []).map((o) => ({ id: String(o.id), type: Number(o.type), allow: String(o.allow ?? '0'), deny: String(o.deny ?? '0') })) };
        S.channels.push(c);
        return send(201, c);
      }
      return send(400, err(50035, 'Invalid Form Body'));
    }
    if (rest === '/roles' && method === 'GET') return send(200, S.roles);
    if (rest === '/widget.json' && method === 'GET') {
      const members = Object.entries(S.voice).map(([u, v], i) => ({ id: String(i), username: S.usernames[u] || 'user' + u.slice(-3), channel_id: v.channel_id }));
      return send(200, { id: GUILD, name: 'Opus Collective (mock)', members });
    }
    if ((m = rest.match(/^\/voice-states\/(\d+)$/)) && method === 'GET') {
      const v = stateOf(m[1]);
      return v ? send(200, v) : send(404, err(10065, 'Unknown Voice State'));
    }
    if ((m = rest.match(/^\/members\/(\d+)$/))) {
      const u = m[1];
      if (method === 'GET') {
        if (u === BOT) return send(200, { user: { id: BOT }, roles: S.botRoles });
        return S.members.has(u) ? send(200, { user: { id: u }, roles: S.held[u] ?? [] }) : send(404, err(10007, 'Unknown Member'));
      }
      if (method === 'PUT') { const had = S.members.has(u); S.members.add(u); return had ? send(204) : send(201, { user: { id: u }, roles: [] }); }
      if (method === 'PATCH') {
        if (('channel_id' in body && !(botPerms() & MOVE)) || ('mute' in body && !(botPerms() & MUTE))) return send(403, err(50013, 'Missing Permissions'));
        if (!S.members.has(u)) return send(404, err(10007, 'Unknown Member'));
        if ('mute' in body) {
          if (!S.voice[u]) return send(400, err(40032, 'Target user is not connected to voice.'));
          S.voice[u].mute = !!body.mute;
          if (!('channel_id' in body)) return send(200, { user: { id: u } });
        }
        const to = body.channel_id ?? null;
        if (to === null && !S.voice[u]) return send(400, err(40032, 'Target user is not connected to voice.'));
        if (to === null) { delete S.voice[u]; return send(200, { user: { id: u } }); }
        if (!S.voice[u]) return send(400, err(40032, 'Target user is not connected to voice.'));
        if (!chan(to)) return send(404, err(10003, 'Unknown Channel'));
        S.voice[u].channel_id = to; // a bot move succeeds even into a locked room, as in Discord
        return send(200, { user: { id: u } });
      }
    }
  }
  if ((m = path.match(/^\/channels\/(\d+)(\/.*)?$/))) {
    const c = chan(m[1]), rest = m[2] || '';
    if (!c) return send(404, err(10003, 'Unknown Channel'));
    if (rest === '' && method === 'GET') return send(200, c);
    if (rest === '' && method === 'PATCH') {
      if (!(botPerms() & (1n << 4n))) return send(403, err(50013, 'Missing Permissions'));
      // Discord lets a channel be renamed twice in ten minutes; the limit on people has no such cap.
      if (body.name !== undefined && body.name !== c.name) {
        const r = (S.renames[c.id] = (S.renames[c.id] ?? []).filter((t) => Date.now() - t < 600_000));
        if (r.length >= 2) { const wait = Math.ceil((600_000 - (Date.now() - r[0])) / 1000); res.setHeader('retry-after', String(wait)); return send(429, { message: 'You are being rate limited.', retry_after: wait, global: false }); }
        r.push(Date.now()); c.name = String(body.name);
      }
      if (body.user_limit !== undefined) { if (body.user_limit < 0 || body.user_limit > 99) return send(400, err(50035, 'Invalid Form Body')); c.user_limit = Number(body.user_limit); }
      if (body.permission_overwrites) { if (!(botPerms() & MANAGE_ROLES)) return send(403, err(50013, 'Missing Permissions')); c.permission_overwrites = body.permission_overwrites.map((o) => ({ id: String(o.id), type: Number(o.type), allow: String(o.allow ?? '0'), deny: String(o.deny ?? '0') })); }
      return send(200, c);
    }
    if (rest === '' && method === 'DELETE') {
      if (!(botPerms() & (1n << 4n))) return send(403, err(50013, 'Missing Permissions'));
      S.channels = S.channels.filter((x) => x.id !== c.id);
      for (const u of Object.keys(S.voice)) if (S.voice[u].channel_id === c.id) delete S.voice[u];
      return send(200, c);
    }
    if (rest === '/messages' && method === 'POST') {
      if (!(botPerms() & SEND)) return send(403, err(50013, 'Missing Permissions'));
       const x = { id: newId(), channel_id: c.id, ...body }; S.messages.push(x); return send(200, x); }
    if ((m = rest.match(/^\/messages\/(\d+)$/)) && method === 'PATCH') { const x = S.messages.find((y) => y.id === m[1]); if (!x) return send(404, err(10008, 'Unknown Message')); Object.assign(x, body); x.edits = (x.edits ?? 0) + 1; return send(200, x); }
    if (rest === '/invites' && method === 'POST') {
      const code = Math.random().toString(36).slice(2, 10).padEnd(8, 'x');
      S.invites.push({ code, channel_id: c.id });
      return send(200, { code, channel: { id: c.id } });
    }
    if ((m = rest.match(/^\/permissions\/(\d+)$/))) {
      if (method === 'PUT') {
        const b = botPerms();
        if (!(b & MANAGE_ROLES)) return send(403, err(50013, 'Missing Permissions'));
        const o = { id: m[1], type: Number(body.type ?? 0), allow: String(body.allow ?? '0'), deny: String(body.deny ?? '0') };
        const i = c.permission_overwrites.findIndex((x) => x.id === o.id);
        if (i >= 0) c.permission_overwrites[i] = o; else c.permission_overwrites.push(o);
        return send(204);
      }
      if (method === 'DELETE') {
        if (!(botPerms() & MANAGE_ROLES)) return send(403, err(50013, 'Missing Permissions'));
        c.permission_overwrites = c.permission_overwrites.filter((x) => x.id !== m[1]);
        return send(204);
      }
    }
  }
  return send(404, err(0, '404: Not Found'));
}

async function ctl(path, body, res) {
  const ok = (o = {}) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, ...o })); return 200; };
  if (path === '/__ctl/reset') { fresh(); return ok(); }
  if (path === '/__ctl/bot-perms') { S.roles.find((r) => r.id === BOT_ROLE).permissions = String(body.permissions); return ok(); }
  if (path === '/__ctl/member') { if (body.in) S.members.add(String(body.user)); else { S.members.delete(String(body.user)); delete S.voice[String(body.user)]; } if (body.name) S.usernames[String(body.user)] = body.name; if (body.avatar) (S.avatars ??= {})[String(body.user)] = body.avatar; return ok(); }
  if (path === '/__ctl/name') { S.usernames[String(body.user)] = String(body.name); return ok(); }
  if (path === '/__ctl/voice') {
    const u = String(body.user);
    if (body.channel == null) { delete S.voice[u]; return ok(); }
    const c = chan(String(body.channel));
    if (!c) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, reason: 'unknown-channel' })); return 200; }
    const inside = Object.values(S.voice).filter((v) => v.channel_id === c.id).length;
    if (S.voice[u]?.channel_id !== c.id && c.user_limit && inside >= c.user_limit) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, reason: 'full' })); return 200; }
    if (S.voice[u]?.channel_id !== c.id && !canConnect(c, u)) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, reason: 'locked' })); return 200; }
    S.voice[u] = { ...(S.voice[u] || {}), channel_id: c.id, ...(body.self_mute !== undefined ? { self_mute: !!body.self_mute } : {}), ...(body.self_deaf !== undefined ? { self_deaf: !!body.self_deaf } : {}) };
    return ok();
  }
  if (path === '/__ctl/key') { S.key = String(body.key); S.app = String(body.app); return ok(); } // the app's public key, for signed commands
  // seed { roles, channels, held, onboarding }: the server as a test wants it (the bot's own role stays, at the position given).
  if (path === '/__ctl/seed') { if (body.top) S.roles.find((r) => r.id === BOT_ROLE).position = body.top; for (const r of body.roles ?? []) { S.roles = S.roles.filter((x) => x.id !== r.id); S.roles.push({ managed: false, position: 1, permissions: '0', ...r }); } if (body.channels) S.channels.push(...body.channels.map((c) => ({ permission_overwrites: [], parent_id: null, ...c }))); if (body.held) Object.assign(S.held, body.held); if (body.onboarding) S.onboarding = body.onboarding; return ok(); }
  if (path === '/__ctl/intent') { S.intent = !!body.on; return ok({ intent: S.intent }); }
  if (path === '/__ctl/presence') {
    const u = String(body.user);
    if (body.status === 'offline' || !body.status) delete S.presence[u]; else S.presence[u] = { status: String(body.status), activities: Array.isArray(body.activities) ? body.activities : [] };
    S.members.add(u);
    for (const ws of GW.clients) if (ws.identified && ws.presence) gwSend(ws, { op: 0, t: 'PRESENCE_UPDATE', s: ++GW.seq, d: presenceOf(u) });
    return ok();
  }
  if (path === '/__ctl/delete-channel') { S.channels = S.channels.filter((c) => c.id !== String(body.id)); for (const u of Object.keys(S.voice)) if (S.voice[u].channel_id === String(body.id)) delete S.voice[u]; return ok(); }
  if (path === '/__ctl/server-mute') { if (S.voice[String(body.user)]) S.voice[String(body.user)].mute = !!body.on; return ok(); } // a moderator, in Discord itself
  if (path === '/__ctl/latency') { S.latency = Number(body.ms) || 0; return ok({ ms: S.latency }); }
  if (path === '/__ctl/calls') { const calls = S.calls; if (body.reset) S.calls = []; return ok({ calls }); }
  if (path === '/__ctl/channel') {
    const c = chan(String(body.id)); if (!c) return ok({ found: false });
    if (body.name !== undefined) c.name = String(body.name);
    if (body.user_limit !== undefined) c.user_limit = Number(body.user_limit);
    if (body.lock !== undefined) { c.permission_overwrites = c.permission_overwrites.filter((o) => o.id !== GUILD); if (body.lock) c.permission_overwrites.push({ id: GUILD, type: 0, allow: '0', deny: String(CONNECT) }); }
    return ok({ found: true });
  }
  if (path === '/__ctl/fail') { S.fail = body.mode || null; return ok({ mode: S.fail }); }
  if (path === '/__ctl/state') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...S, members: [...S.members], fail: S.fail })); return 200; }
  res.writeHead(404); res.end(); return 404;
}

// The Gateway (ws://127.0.0.1:<port>/gateway): Hello, Identify, READY, GUILD_CREATE with everyone in voice, heartbeat
// acks, and a VOICE_STATE_UPDATE for every change to who is in voice, however it happened (control API or a bot move).
// Control: /__ctl/gateway { close: <code> } drops every connection with that code; /__ctl/gateway {} reports counts.
const GW = { clients: new Set(), identifies: 0, presenceIdentifies: 0, asked: [], sent: {}, chans: {}, seq: 0, refuse: 0 };
const memberOf = (u) => ({ nick: null, user: { id: u, username: S.usernames[u] || 'user' + u.slice(-3), avatar: S.avatars?.[u] ?? null, bot: u === BOT } });
const voiceOf = (u) => ({ guild_id: GUILD, user_id: u, channel_id: S.voice[u]?.channel_id ?? null, ...stateOf(u), member: memberOf(u) });
const presenceOf = (u) => ({ user: { id: u }, guild_id: GUILD, status: S.presence[u]?.status ?? 'offline', activities: S.presence[u]?.activities ?? [], client_status: {} });
const gwSend = (ws, o) => { try { ws.send(JSON.stringify(o)); } catch { /* gone */ } };
function syncGateway() {
  const now = Object.fromEntries(Object.keys(S.voice).map((u) => [u, JSON.stringify(voiceOf(u))]));
  for (const u of new Set([...Object.keys(now), ...Object.keys(GW.sent)])) {
    if (now[u] === GW.sent[u]) continue;
    for (const ws of GW.clients) if (ws.identified) gwSend(ws, { op: 0, t: 'VOICE_STATE_UPDATE', s: ++GW.seq, d: voiceOf(u) });
  }
  GW.sent = now;
  const chans = Object.fromEntries(S.channels.filter((c) => c.type === 2).map((c) => [c.id, JSON.stringify({ ...c, guild_id: GUILD })]));
  for (const id of new Set([...Object.keys(chans), ...Object.keys(GW.chans)])) {
    if (chans[id] === GW.chans[id]) continue;
    const t = !chans[id] ? 'CHANNEL_DELETE' : GW.chans[id] ? 'CHANNEL_UPDATE' : 'CHANNEL_CREATE';
    for (const ws of GW.clients) if (ws.identified) gwSend(ws, { op: 0, t, s: ++GW.seq, d: JSON.parse(chans[id] ?? GW.chans[id]) });
  }
  GW.chans = chans;
}
const wss = new WebSocketServer({ noServer: true });
wss.on('connection', (ws) => {
  GW.clients.add(ws);
  gwSend(ws, { op: 10, d: { heartbeat_interval: 41250 } });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(String(raw)); } catch { return; }
    if (m.op === 1) return gwSend(ws, { op: 11 });
    if (m.op === 2) {
      GW.identifies++;
      if (GW.refuse) return ws.close(GW.refuse, 'refused');
      if (m.d?.token !== (process.env.MOCK_BOT_TOKEN || 'x')) return ws.close(4004, 'Authentication failed.');
      if (m.d?.intents !== 129 && !(m.d?.intents === 385 && S.intent)) return ws.close(4014, 'Disallowed intent(s).');
      ws.identified = true; ws.presence = m.d.intents === 385; GW.presenceIdentifies += ws.presence ? 1 : 0;
      gwSend(ws, { op: 0, t: 'READY', s: ++GW.seq, d: { v: 10, session_id: 'mock', guilds: [{ id: GUILD, unavailable: true }] } });
      const us = Object.keys(S.voice);
      gwSend(ws, { op: 0, t: 'GUILD_CREATE', s: ++GW.seq, d: { id: GUILD, channels: S.channels, voice_states: us.map((u) => ({ user_id: u, channel_id: S.voice[u].channel_id, ...stateOf(u) })), members: [memberOf(BOT), ...us.map(memberOf)], ...(ws.presence ? { presences: Object.keys(S.presence).map(presenceOf) } : {}) } });
    }
    // Request Guild Members for named users: their presence comes back only with the Presence intent.
    if (m.op === 8 && ws.identified) {
      const ids = [].concat(m.d?.user_ids ?? []).map(String), found = ids.filter((u) => S.members.has(u));
      GW.asked.push(...ids);
      gwSend(ws, { op: 0, t: 'GUILD_MEMBERS_CHUNK', s: ++GW.seq, d: { guild_id: GUILD, members: found.map(memberOf), not_found: ids.filter((u) => !S.members.has(u)), chunk_index: 0, chunk_count: 1, ...(ws.presence && m.d?.presences ? { presences: found.filter((u) => S.presence[u]).map(presenceOf) } : {}) } });
    }
  });
  ws.on('close', () => GW.clients.delete(ws));
});

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let path = u.pathname.replace(/^\/api(\/v\d+)?/, '');
  if (u.pathname.startsWith('/__ctl/')) { path = u.pathname; }
  let status = 0;
  try {
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
    if (path === '/__ctl/gateway') {
      if ('refuse' in body) GW.refuse = Number(body.refuse) || 0;
      if (body.close) for (const ws of [...GW.clients]) ws.close(Number(body.close), 'test');
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, clients: [...GW.clients].filter((w) => w.identified).length, withPresence: [...GW.clients].filter((w) => w.identified && w.presence).length, identifies: GW.identifies, presenceIdentifies: GW.presenceIdentifies, asked: GW.asked })); status = 200;
    }
    else if (path.startsWith('/__ctl/')) { status = await ctl(path, body, res); }
    else if (S.fail === 'down') { /* hang past every timeout, then drop */ await new Promise((r) => setTimeout(r, 15_000)); res.destroy(); status = 0; }
    else if (S.fail === '429') { res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '1' }); res.end(JSON.stringify({ message: 'You are being rate limited.', retry_after: 1, global: false })); status = 429; }
    else if (S.fail === '500') { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Internal Server Error' })); status = 500; }
    else { S.calls.push(`${req.method} ${path}`); if (S.latency) await new Promise((r) => setTimeout(r, S.latency)); status = await api(req.method, path, body, res, req.headers.authorization); }
  } catch (e) { try { res.writeHead(500); res.end(String(e)); } catch { /* */ } status = 500; }
  syncGateway();
  log(req.method, u.pathname, status);
});
server.on('upgrade', (req, sock, head) => { if (new URL(req.url, 'http://x').pathname === '/gateway') wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws)); else sock.destroy(); });
server.listen(PORT, '127.0.0.1', () => console.log(`mock Discord on http://127.0.0.1:${PORT} (guild ${GUILD}, bot ${BOT})`));
