// Gift-List Workbench: MyRegistry gift list -> Axioms truth -> SimplyCodes proof and checkout.
// Run: AXIOMS_API_KEY=... node server.mjs   (or put the key in .env, which git ignores)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpClient, callLog } from './lib/mcp.mjs';
import { resolveGiftDomain, topicForGift } from './lib/gifts.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DEFAULT_REGISTRY = Number(process.env.REGISTRY_ID || 379873); // Children's Action Network SantaCAN

// Key: environment first, then a local .env file (git-ignored). Never logged or sent to the browser.
function loadKey() {
  if (process.env.AXIOMS_API_KEY) return process.env.AXIOMS_API_KEY;
  try {
    const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
    const m = env.match(/^\s*AXIOMS_API_KEY\s*=\s*"?([^"\n]+)"?\s*$/m);
    if (m && !m[1].includes('your-axioms-key')) return m[1].trim();
  } catch { /* no .env */ }
  return null;
}
const KEY = loadKey();

// Optional shared passcode for the routes that spend the Axioms key (rate limits, daily promo cap).
// Set DEMO_PASSCODE in the host's env; the page asks for it once and sends it as x-demo-pass.
const PASSCODE = (process.env.DEMO_PASSCODE || '').trim();
const KEYED = new Set(['GET /api/truth', 'GET /api/check', 'GET /api/store', 'GET /api/codes', 'POST /api/report']);

const myregistry = new McpClient({ name: 'MyRegistry', url: 'https://mcp.myregistry.com/mcp/v2' });
const axioms = new McpClient({ name: 'Axioms', url: 'https://mcp.axioms.ai/mcp', token: KEY });
const simplycodes = new McpClient({ name: 'SimplyCodes', url: 'https://mcp.axioms.ai/mcp/deals', token: KEY });

// Disk cache: a rehearsal fallback and a guard on the daily promo cap.
// Everything served from it is labelled with cachedAt in the UI.
// On Vercel the code folder is read-only, so the cache lives in /tmp (per instance).
const CACHE_DIR = process.env.VERCEL ? '/tmp/.cache' : path.join(ROOT, '.cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });
const cacheFile = key => path.join(CACHE_DIR, key.replace(/[^a-z0-9._-]+/gi, '_') + '.json');
function readCache(key) {
  try { return JSON.parse(fs.readFileSync(cacheFile(key), 'utf8')); } catch { return null; }
}
function writeCache(key, value) {
  const entry = { cachedAt: new Date().toISOString(), value };
  fs.writeFileSync(cacheFile(key), JSON.stringify(entry, null, 2));
  return entry;
}

// Live call; on failure fall back to the last good answer, clearly marked.
// `ok` says which answers are worth keeping: only those are stored or served ahead of a live call.
async function liveOrCached(key, fn, { preferCache = false, ok = () => true } = {}) {
  if (preferCache) {
    const hit = readCache(key);
    if (hit && ok(hit.value)) return { ...hit.value, _source: 'cache', _cachedAt: hit.cachedAt };
  }
  try {
    const value = await fn();
    if (!value.isError && ok(value)) writeCache(key, value);
    return { ...value, _source: 'live' };
  } catch (e) {
    const hit = readCache(key);
    if (hit) return { ...hit.value, _source: 'cache', _cachedAt: hit.cachedAt, _liveError: e.message };
    throw e;
  }
}

let giftsById = new Map();
const STATUS_OK = v => !v.isError && v.data?.status === 'ok';

// A missing input is the caller's mistake (400), not an upstream failure (502), and never reaches an MCP tool.
class BadRequest extends Error {}
function need(q, name) {
  const v = (q.get(name) || '').trim();
  if (!v) throw new BadRequest(`${name} is required`);
  return v;
}

const routes = {
  async 'GET /api/status'() {
    return { keyLoaded: !!KEY, defaultRegistry: DEFAULT_REGISTRY, passcodeRequired: !!PASSCODE };
  },

  async 'GET /api/log'() {
    return callLog.slice(-60);
  },

  async 'GET /api/search'(q) {
    const keywords = q.get('q') || '';
    return myregistry.callTool('search_registries', { request: { keywords, registryTypes: ['GiftList'], resultCount: 10 } });
  },

  async 'GET /api/registry'(q) {
    const registryId = Number(q.get('id') || DEFAULT_REGISTRY);
    if (!Number.isInteger(registryId) || registryId <= 0) throw new BadRequest('Gift list id must be a number, like 379873.');
    const [registry, list] = await Promise.all([
      liveOrCached(`registry-${registryId}`, () => myregistry.callTool('get_registry', { registryId })),
      liveOrCached(`gifts-${registryId}`, () => myregistry.callTool('list_gifts_registry', { registryId, purchaseStatus: 'available' })),
    ]);
    if (list.isError || !Array.isArray(list.data?.data?.gifts)) throw new Error(`MyRegistry has no gift list ${registryId}.`);
    const gifts = list.data.data.gifts.map(g => ({ ...g, axioms: topicForGift(g.title) }));
    giftsById = new Map(gifts.map(g => [String(g.giftId), g]));
    return {
      registry: registry.data?.data || registry.data,
      gifts,
      source: list._source, cachedAt: list._cachedAt, ms: list.ms,
    };
  },

  async 'GET /api/domain'(q) {
    let gift = giftsById.get(q.get('giftId'));
    if (!gift && q.get('registryId') !== null) { await routes['GET /api/registry'](new URLSearchParams({ id: q.get('registryId') || '' })); gift = giftsById.get(q.get('giftId')); }
    if (!gift) { await routes['GET /api/registry'](new URLSearchParams()); gift = giftsById.get(q.get('giftId')); }
    if (!gift) throw new Error('Unknown gift; load the registry first.');
    return resolveGiftDomain(gift);
  },

  async 'GET /api/truth'(q) {
    const topic = need(q, 'topic');
    const question = q.get('question') || undefined;
    // Axioms is rate limited and a shelf's research doesn't change mid-demo: reuse a good answer.
    return liveOrCached(`consult-${topic}-${question || ''}`, () => axioms.callTool('axioms_consult', { topic, ...(question ? { question } : {}) }),
      { preferCache: true, ok: STATUS_OK });
  },

  async 'GET /api/check'(q) {
    const claim = q.get('claim');
    const checkId = q.get('checkId');
    if (!checkId && !(claim || '').trim()) throw new BadRequest('claim or checkId is required');
    const args = checkId ? { check_id: checkId } : { claim: claim.trim().slice(0, 500) };
    // A fresh claim answers pending with a check_id; the browser polls with checkId.
    return axioms.callTool('axioms_check', args);
  },

  async 'GET /api/store'(q) {
    const merchant = need(q, 'domain');
    // Free: does not count toward the promo cap.
    return liveOrCached(`verification-${merchant}`, () => simplycodes.callTool('get_merchant_verification', { merchant }));
  },

  async 'GET /api/codes'(q) {
    const merchant = need(q, 'domain');
    // Counts toward the daily promo cap: always reuse a good answer, and never pin a bad one.
    return liveOrCached(`checkout-${merchant}`, () => simplycodes.callTool('axioms_resolve_checkout', { merchant, limit: 3 }),
      { preferCache: true, ok: STATUS_OK });
  },

  async 'POST /api/report'(q, body) {
    const { merchant, code_ref, outcome } = body;
    return simplycodes.callTool('report_code_outcome', { merchant, code_ref, outcome });
  },
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

export async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const routeKey = `${req.method} ${url.pathname}`;
  const handler = routes[routeKey];
  if (handler && PASSCODE && KEYED.has(routeKey) && req.headers['x-demo-pass'] !== PASSCODE) {
    return sendJson(res, 401, { error: 'passcode required', passcode: true });
  }
  if (handler) {
    let body = {};
    if (req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      try { body = JSON.parse(raw || '{}'); } catch { return sendJson(res, 400, { error: 'bad json' }); }
    }
    try {
      sendJson(res, 200, await handler(url.searchParams, body));
    } catch (e) {
      sendJson(res, e instanceof BadRequest ? 400 : 502, { error: e.message });
    }
    return;
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(ROOT, 'public', path.normalize(file));
  if (!full.startsWith(path.join(ROOT, 'public'))) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(full)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(data);
  });
}

// Vercel imports handle() from api/index.mjs; locally we run a plain server.
if (!process.env.VERCEL) http.createServer(handle).listen(PORT, () => {
  console.log(`Gift-List Workbench on http://localhost:${PORT}`);
  console.log(KEY ? 'Axioms key loaded from environment or .env.' : 'AXIOMS_API_KEY not set: Axioms and SimplyCodes calls will fail until it is.');
});
