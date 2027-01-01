/*
 * Worker API for cloud sync.
 *   GET  /api/state  -> { data: { savedAt, state } | null, user }
 *   PUT  /api/state  -> body { savedAt, state }; newest savedAt wins (409 with the account copy if it is newer)
 * Everything else is served from ./public.
 *
 * Sign-in is Cloudflare Access. The signed-in email comes from the Cf-Access-Authenticated-User-Email
 * header; set ACCESS_TEAM_DOMAIN and ACCESS_AUD to also verify the Access token here.
 * On localhost, an X-Dev-User-Email header stands in for Access (local testing only).
 *
 * Data: one row per person per app in the shared D1 table `user_state`, keyed by APP_NAME.
 */

const MAX_BYTES = 500 * 1024;
const APP_NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function isLocal(url) {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
}

let jwksCache = null;
async function getKeys(team) {
  if (jwksCache && jwksCache.team === team && Date.now() - jwksCache.at < 3600000) return jwksCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  const body = await res.json();
  jwksCache = { team, at: Date.now(), keys: body.keys || [] };
  return jwksCache.keys;
}

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyAccessJwt(token, team, aud) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  const keys = await getKeys(team);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) return null;
  const audOk = Array.isArray(payload.aud) ? payload.aud.includes(aud) : payload.aud === aud;
  if (!audOk) return null;
  return (payload.email || '').toLowerCase() || null;
}

async function getUser(request, env, url) {
  if (isLocal(url)) {
    const dev = request.headers.get('X-Dev-User-Email');
    if (dev) return dev.toLowerCase();
  }
  if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!token) return null;
    try { return await verifyAccessJwt(token, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD); } catch (e) { return null; }
  }
  const email = request.headers.get('Cf-Access-Authenticated-User-Email');
  return email ? email.toLowerCase() : null;
}

let tableReady = false;
async function ensureTable(db) {
  if (tableReady) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS user_state (
       user_email TEXT NOT NULL,
       app_name   TEXT NOT NULL,
       data_json  TEXT NOT NULL,
       updated_at TEXT NOT NULL DEFAULT (datetime('now')),
       PRIMARY KEY (user_email, app_name)
     )`
  ).run();
  tableReady = true;
}

function parseStored(text) {
  try {
    const doc = JSON.parse(text);
    if (doc && typeof doc === 'object' && 'state' in doc) return { savedAt: Number(doc.savedAt) || 0, state: doc.state };
    return { savedAt: Number(doc && doc.savedAt) || 0, state: doc };
  } catch (e) { return null; }
}

async function handleApi(request, env, url) {
  if (!APP_NAME_RE.test(env.APP_NAME || '')) {
    return json({ error: 'Set the APP_NAME variable in wrangler.jsonc to a short unique name (letters, digits, - or _).' }, 500);
  }
  if (!env.DB || typeof env.DB.prepare !== 'function') {
    return json({ error: 'The D1 binding "DB" is not set up. Add it under d1_databases in wrangler.jsonc.' }, 500);
  }
  const user = await getUser(request, env, url);
  if (!user) return json({ error: 'Unauthorized', reason: 'no_access' }, 401);

  await ensureTable(env.DB);
  const app = env.APP_NAME;
  const row = await env.DB.prepare('SELECT data_json FROM user_state WHERE user_email = ? AND app_name = ?').bind(user, app).first();
  const current = row ? parseStored(row.data_json) : null;

  if (request.method === 'GET') return json({ data: current, user });

  if (request.method === 'PUT') {
    const text = await request.text();
    if (text.length > MAX_BYTES) return json({ error: 'Too large: the limit is 500 KB.' }, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({ error: 'Body must be JSON.' }, 400); }
    const savedAt = Number(body && body.savedAt);
    if (!body || !('state' in body) || !Number.isFinite(savedAt)) return json({ error: 'Send { savedAt, state }.' }, 400);
    if (current && current.state != null && current.savedAt > savedAt) return json({ error: 'The account copy is newer.', data: current, user }, 409);
    const doc = JSON.stringify({ savedAt, state: body.state });
    await env.DB.prepare(
      `INSERT INTO user_state (user_email, app_name, data_json, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(user_email, app_name) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
    ).bind(user, app, doc).run();
    return json({ ok: true, savedAt, user });
  }

  return json({ error: 'Method not allowed' }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/state') {
      try { return await handleApi(request, env, url); }
      catch (e) { return json({ error: 'Server error: ' + (e && e.message || e) }, 500); }
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  }
};
