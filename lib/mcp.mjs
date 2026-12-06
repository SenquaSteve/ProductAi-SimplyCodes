// Minimal streamable-HTTP MCP client (MCP 2025-06-18), no dependencies.
// One session per server, one request per HTTP call (no JSON-RPC batches).

const PROTOCOL = '2025-06-18';

export const callLog = []; // newest last; shown in the UI's live MCP log
const LOG_MAX = 200;

function logCall(entry) {
  callLog.push(entry);
  if (callLog.length > LOG_MAX) callLog.shift();
}

// Responses come back as JSON or as an SSE stream; take the JSON-RPC message with our id.
async function readMessage(res, id) {
  const type = res.headers.get('content-type') || '';
  const body = await res.text();
  if (type.includes('text/event-stream')) {
    for (const line of body.split('\n')) {
      if (!line.startsWith('data:')) continue;
      try {
        const msg = JSON.parse(line.slice(5).trim());
        if (msg.id === id) return msg;
      } catch { /* skip keep-alives */ }
    }
    throw new Error(`No JSON-RPC reply in event stream (HTTP ${res.status})`);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

export class McpClient {
  constructor({ name, url, token }) {
    this.name = name;
    this.url = url;
    this.token = token; // read from env by the caller; never logged
    this.sessionId = null;
    this.ready = null; // in-flight or finished initialize, shared by concurrent calls
    this.nextId = 1;
  }

  headers() {
    const h = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL,
    };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (this.sessionId) h['Mcp-Session-Id'] = this.sessionId;
    return h;
  }

  // One initialize per session even when several requests arrive together.
  connect() {
    return this.ready ??= this._connect().catch(e => { this.ready = null; throw e; });
  }

  async _connect() {
    const id = this.nextId++;
    const res = await fetch(this.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        jsonrpc: '2.0', id, method: 'initialize',
        params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'gift-list-workbench', version: '0.1.0' } },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401) throw new Error(`${this.name}: unauthorized (is AXIOMS_API_KEY set?)`);
    const msg = await readMessage(res, id);
    if (msg.error) throw new Error(`${this.name} initialize: ${msg.error.message}`);
    this.sessionId = res.headers.get('mcp-session-id');
    await fetch(this.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => {}); // a slow acknowledgement must not fail the call
  }

  async rpc(method, params, retried = false) {
    await this.connect();
    const id = this.nextId++;
    const res = await fetch(this.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      // Fail well inside the 60s function limit so the caller can fall back to a cached answer.
      signal: AbortSignal.timeout(20000),
    });
    // Session expired: reconnect once.
    if ((res.status === 400 || res.status === 404) && this.sessionId && !retried) {
      const text = await res.text();
      if (/session/i.test(text)) {
        this.sessionId = null;
        this.ready = null;
        return this.rpc(method, params, true);
      }
      throw new Error(`${this.name} HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') || 5);
      const err = new Error(`${this.name}: rate_limited`);
      err.retryAfter = wait;
      throw err;
    }
    return readMessage(res, id);
  }

  // Calls a tool and returns { data, isError, text, ms }. Retries once on rate_limited.
  async callTool(tool, args, { retried = false } = {}) {
    const started = Date.now();
    let entry = { server: this.name, tool, args, at: new Date().toISOString() };
    try {
      const msg = await this.rpc('tools/call', { name: tool, arguments: args });
      if (msg.error) throw new Error(`${tool}: ${msg.error.message}`);
      const result = msg.result || {};
      const text = (result.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
      let data = result.structuredContent;
      if (data === undefined) {
        try { data = JSON.parse(text); } catch { data = null; }
      }
      const errCode = result.isError ? (data?.error?.code || data?.error || data?.reason || 'error') : null;
      const retryAfter = data?.retry_after ?? data?.error?.retry_after;
      if (result.isError && /rate_limited/.test(JSON.stringify(errCode)) && !retried) {
        const wait = Math.min(Number(retryAfter || 5), 15);
        logCall({ ...entry, ms: Date.now() - started, status: `rate_limited, retrying in ${wait}s` });
        await new Promise(r => setTimeout(r, wait * 1000));
        return this.callTool(tool, args, { retried: true });
      }
      const ms = Date.now() - started;
      logCall({ ...entry, ms, status: result.isError ? `error: ${typeof errCode === 'string' ? errCode : JSON.stringify(errCode)}` : 'ok' });
      return { data, isError: !!result.isError, text, ms };
    } catch (e) {
      if (e.retryAfter && !retried) {
        const wait = Math.min(e.retryAfter, 15);
        logCall({ ...entry, ms: Date.now() - started, status: `rate_limited, retrying in ${wait}s` });
        await new Promise(r => setTimeout(r, wait * 1000));
        return this.callTool(tool, args, { retried: true });
      }
      logCall({ ...entry, ms: Date.now() - started, status: `failed: ${e.message}` });
      throw e;
    }
  }
}
