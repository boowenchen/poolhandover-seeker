const ATTRIBUTION = 'Powered by CoinGecko';
const NETWORK = '/networks/solana';
const PROVIDERS = {
  geckoterminal: { base: 'https://api.geckoterminal.com/api/v2' },
  'coingecko-demo': { base: 'https://api.coingecko.com/api/v3/onchain', header: 'x-cg-demo-api-key' },
  'coingecko-analyst': { base: 'https://pro-api.coingecko.com/api/v3/onchain', header: 'x-cg-pro-api-key' },
};
const ADDRESS = '[1-9A-HJ-NP-Za-km-z]{32,44}';
const TOKEN_POOLS = new RegExp('^/tokens/' + ADDRESS + '/pools$');
const POOL = new RegExp('^/pools/' + ADDRESS + '(/ohlcv/minute|/trades)?$');

function canonicalRoute(url) {
  if (!TOKEN_POOLS.test(url.pathname) && !POOL.test(url.pathname)) return null;
  // Upstream arguments come from this allowlist, never from client headers or URLs.
  if (url.pathname.endsWith('/ohlcv/minute')) {
    const limit = url.searchParams.get('limit') ?? '15';
    if ([...url.searchParams.keys()].some(k => k !== 'limit') || url.searchParams.getAll('limit').length > 1 ||
        !/^[1-9]\d?$/.test(limit) || Number(limit) > 60) return null;
    return url.pathname + '?aggregate=1&limit=' + limit;
  }
  if (url.search) return null;
  return url.pathname + (url.pathname.endsWith('/trades') ? '' : '?include=base_token,quote_token,dex');
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

class ProxyError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

// A single instance handles one Node process / warm Worker isolate. No key is
// sent to GeckoTerminal. Market timestamps remain unchanged on cache hits.
export function createProxy({ apiKey = '', fetchImpl = fetch, now = Date.now,
  requestsPerMinute = 24, cacheLimit = 64 } = {}) {
  const key = apiKey.trim();
  const cache = new Map();
  const pending = new Map();
  const calls = [];
  let source = key ? 'coingecko-demo' : 'geckoterminal';
  let blockedUntil = 0;

  function spend() {
    const time = now();
    while (calls.length && calls[0] <= time - 60_000) calls.shift();
    const until = Math.max(blockedUntil, calls.length >= requestsPerMinute ? calls[0] + 60_000 : 0);
    if (until > time) {
      throw new ProxyError(429, 'Market data is rate limited.', { 'Retry-After': String(Math.ceil((until - time) / 1000)) });
    }
    calls.push(time);
  }

  async function request(route, provider, signal) {
    spend();
    const { base, header } = PROVIDERS[provider];
    const headers = { Accept: 'application/json' };
    if (header) headers[header] = key;
    return fetchImpl(base + NETWORK + route, { headers, signal, redirect: 'manual' });
  }

  async function load(route) {
    const signal = AbortSignal.timeout(12_000);
    let provider = source;
    let upstream = await request(route, provider, signal);
    if (key && [400, 401, 403].includes(upstream.status)) {
      const problem = await upstream.json().catch(() => null);
      const errorCode = Number(problem?.status?.error_code ?? problem?.error_code);
      // CoinGecko's documented wrong-base-URL codes select the matching host.
      const other = errorCode === 10010 ? 'coingecko-analyst' : errorCode === 10011 ? 'coingecko-demo' : null;
      if (other && other !== provider) {
        provider = other;
        upstream = await request(route, provider, signal);
      }
    }
    if (upstream.status === 429) {
      const seconds = Number(upstream.headers.get('retry-after'));
      const cooldown = seconds > 0 && Number.isFinite(seconds) ? Math.min(3600, Math.ceil(seconds)) : 60;
      blockedUntil = Math.max(blockedUntil, now() + cooldown * 1000);
      throw new ProxyError(429, 'Market data is rate limited.', { 'Retry-After': String(cooldown) });
    }
    if (upstream.status === 404) throw new ProxyError(404, 'Market data was not found.');
    if (!upstream.ok) throw new ProxyError(502, 'Market data provider is unavailable.');
    const payload = await upstream.json();
    if (payload?.data == null || typeof payload.data !== 'object')
      throw new ProxyError(502, 'Market data provider returned an invalid response.');
    source = provider;
    const result = { data: payload.data, dataTimestamp: new Date(now()).toISOString(), attribution: ATTRIBUTION, source };
    if (Array.isArray(payload.included)) result.included = payload.included;
    if (payload.meta && typeof payload.meta === 'object') result.meta = payload.meta;
    // Bound memory even if no entry is accessed again.
    if (!cache.has(route) && cache.size >= cacheLimit) cache.delete(cache.keys().next().value);
    cache.set(route, { result, expiresAt: now() + 60_000 });
    return result;
  }

  return async function handle(request) {
    try {
      if (request.method !== 'GET') throw new ProxyError(405, 'Use GET.', { Allow: 'GET' });
      const route = canonicalRoute(new URL(request.url));
      if (!route) throw new ProxyError(400, 'Unsupported market data request.');
      const item = cache.get(route);
      if (item && item.expiresAt > now()) return json(item.result, 200, { 'X-PoolHandover-Cache': 'HIT' });
      // Coalesce every concurrent client requesting the same uncached resource.
      if (!pending.has(route)) pending.set(route, load(route).finally(() => pending.delete(route)));
      return json(await pending.get(route), 200, { 'X-PoolHandover-Cache': 'MISS' });
    } catch (error) {
      const timeout = ['AbortError', 'TimeoutError'].includes(error?.name);
      const failure = error instanceof ProxyError ? error :
        new ProxyError(timeout ? 504 : 502, timeout ? 'Market data request timed out.' : 'Market data provider is unavailable.');
      return json({ error: failure.message, dataTimestamp: new Date(now()).toISOString(), attribution: ATTRIBUTION, source },
        failure.status, failure.headers);
    }
  };
}

let activeKey;
let handler;
export default {
  fetch(request, env) {
    if (!handler || activeKey !== env.COINGECKO_API_KEY) {
      activeKey = env.COINGECKO_API_KEY;
      handler = createProxy({ apiKey: activeKey });
    }
    return handler(request);
  },
};
