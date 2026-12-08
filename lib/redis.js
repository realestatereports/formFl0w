// lib/redis.js - your Upstash Redis database, through its REST API with plain fetch().
// Works with either set of variable names Vercel's Upstash integration creates.

function config() {
  return {
    url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
  };
}

const isConfigured = () => Boolean(config().url && config().token);

async function redis(command) {
  const { url, token } = config();
  if (!url || !token) {
    throw Object.assign(new Error('The database isn\'t connected. In Vercel, open your project -> Storage, connect an Upstash Redis database, then redeploy.'), { status: 500 });
  }
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
  } catch (e) {
    throw Object.assign(new Error('Could not reach the database. Please try again.'), { status: 502 });
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (!res.ok || (data && data.error)) throw Object.assign(new Error(`Database error: ${(data && data.error) || res.status}`), { status: 502 });
  return data ? data.result : null;
}

async function getJson(key) {
  const raw = await redis(['GET', key]);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

const setJson = (key, value) => redis(['SET', key, JSON.stringify(value)]);

/** Counts something per visitor; returns true if they are over the limit. */
async function overLimit(key, max, seconds) {
  const n = Number(await redis(['INCR', key]));
  if (n === 1) await redis(['EXPIRE', key, String(seconds)]);
  return n > max;
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return fwd ? String(fwd).split(',')[0].trim() : (req.socket && req.socket.remoteAddress) || 'unknown';
}

function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}

module.exports = { redis, getJson, setJson, overLimit, clientIp, readBody, isConfigured };
