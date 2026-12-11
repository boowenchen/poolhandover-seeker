import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createProxy } from '../worker.mjs';

const address = 'So11111111111111111111111111111111111111112';
const pool = '/pools/' + address;
const token = '/tokens/' + address + '/pools';
const get = (handler, path = pool, init) => handler(new Request('https://pool.test' + path, init));
const good = () => Response.json({ data: { id: address }, included: [{ type: 'token' }], meta: { base: {} } });
const upstreamError = (code, status) => Response.json({ status: { error_code: code } }, { status });
function envelope(body) {
  assert.equal(body.attribution, 'Powered by CoinGecko');
  assert.equal(new Date(body.dataTimestamp).toISOString(), body.dataTimestamp);
}

test('four market routes preserve upstream documents and use only the public Solana origin', async () => {
  const seen = [];
  const handler = createProxy({ fetchImpl: async (url, init) => {
    seen.push(url);
    assert.deepEqual(init.headers, { Accept: 'application/json' });
    assert.equal(init.redirect, 'manual');
    assert.ok(init.signal instanceof AbortSignal);
    return good();
  } });
  for (const path of [pool, token, pool + '/ohlcv/minute', pool + '/trades']) {
    const res = await get(handler, path, { headers: { Authorization: 'unused' } });
    assert.equal(res.status, 200);
    const body = await res.json();
    envelope(body);
    assert.equal(body.source, 'geckoterminal');
    assert.equal(body.data.id, address);
    assert.equal(body.included[0].type, 'token');
    assert.deepEqual(body.meta.base, {});
  }
  const prefix = 'https://api.geckoterminal.com/api/v2/networks/solana';
  assert.deepEqual(seen, [pool + '?include=base_token,quote_token,dex', token + '?include=base_token,quote_token,dex',
    pool + '/ohlcv/minute?aggregate=1&limit=15', pool + '/trades'].map(route => prefix + route));
});

test('rejects unlisted routes, query arguments and methods before spending a call', async () => {
  let count = 0;
  const handler = createProxy({ fetchImpl: async () => { count++; return good(); } });
  for (const path of ['/pools/invalid', '/simple/price', pool + '?include=other', pool + '/ohlcv/minute?limit=61',
    pool + '/ohlcv/minute?limit=0', pool + '/ohlcv/minute?limit=5&limit=4']) {
    const res = await get(handler, path);
    assert.equal(res.status, 400);
    envelope(await res.json());
  }
  const res = await get(handler, token, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET');
  assert.equal(count, 0);
});

test('uses the Demo auth header exclusively and never returns it', async () => {
  const apiKey = randomUUID();
  const handler = createProxy({ apiKey, fetchImpl: async (url, init) => {
    assert.equal(new URL(url).hostname, 'api.coingecko.com');
    assert.equal(init.headers['x-cg-demo-api-key'], apiKey);
    assert.equal(init.headers['x-cg-pro-api-key'], undefined);
    assert.equal(url.includes(apiKey), false);
    return good();
  } });
  const body = await (await get(handler)).json();
  assert.equal(body.source, 'coingecko-demo');
  assert.equal(JSON.stringify(body).includes(apiKey), false);
});

test('official 10010 selects Analyst, 10011 selects Demo, and successive calls remember the host', async () => {
  const apiKey = randomUUID();
  const seen = [];
  const handler = createProxy({ apiKey, fetchImpl: async (url, init) => {
    const host = new URL(url).hostname;
    seen.push(host);
    assert.equal(init.headers[host.startsWith('pro-') ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'], apiKey);
    if (seen.length === 1) return upstreamError(10010, 401);
    if (seen.length === 4) return upstreamError(10011, 403);
    return good();
  } });
  const a = await (await get(handler)).json();
  assert.equal(a.source, 'coingecko-analyst');
  assert.equal((await get(handler, token)).status, 200);
  assert.equal((await (await get(handler, pool + '/trades')).json()).source, 'coingecko-demo');
  assert.deepEqual(seen, ['api.coingecko.com','pro-api.coingecko.com','pro-api.coingecko.com','pro-api.coingecko.com','api.coingecko.com']);
});

test('cache shares concurrent reads, preserves observation time and refreshes after expiry', async () => {
  let time = 1_000_000;
  let calls = 0;
  const handler = createProxy({ now: () => time, fetchImpl: async () => { calls++; return good(); } });
  const path = pool + '/ohlcv/minute';
  await Promise.all([get(handler, path), get(handler, path + '?limit=15')]);
  assert.equal(calls, 1);
  time += 59_999;
  const cached = await get(handler, path);
  assert.equal(cached.headers.get('x-poolhandover-cache'), 'HIT');
  assert.equal(Date.parse((await cached.json()).dataTimestamp), 1_000_000);
  time++;
  const refreshed = await get(handler, path);
  assert.equal(Date.parse((await refreshed.json()).dataTimestamp), time);
  assert.equal(calls, 2);
});

test('cache eviction is bounded', async () => {
  let calls = 0;
  const handler = createProxy({ cacheLimit: 1, fetchImpl: async () => { calls++; return good(); } });
  for (const path of [pool, token, pool]) await get(handler, path);
  assert.equal(calls, 3);
});

test('cache hits bypass the local rolling quota and expiry allows a later request', async () => {
  let time = 1_000_000;
  const handler = createProxy({ now: () => time, requestsPerMinute: 1, fetchImpl: async () => good() });
  assert.equal((await get(handler, pool)).status, 200);
  assert.equal((await get(handler, pool)).status, 200);
  const limited = await get(handler, token);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  envelope(await limited.json());
  time += 60_000;
  assert.equal((await get(handler, token)).status, 200);
});

test('upstream throttling cools all routes and does not retry', async () => {
  let time = 1_000_000;
  let calls = 0;
  const handler = createProxy({ now: () => time, fetchImpl: async () => ++calls === 1 ?
    new Response('', { status: 429, headers: { 'Retry-After': '12' } }) : good() });
  assert.equal((await get(handler)).headers.get('retry-after'), '12');
  time += 1000;
  assert.equal((await get(handler, token)).headers.get('retry-after'), '11');
  assert.equal(calls, 1);
  time += 11_000;
  assert.equal((await get(handler)).status, 200);
});

test('failed auth is explicit, sanitized, and never falls through to the public source', async () => {
  const apiKey = randomUUID();
  let calls = 0;
  const handler = createProxy({ apiKey, fetchImpl: async () => {
    calls++;
    return Response.json({ message: apiKey, status: { error_code: 10002 } }, { status: 401 });
  } });
  const res = await get(handler);
  assert.equal(res.status, 502);
  const body = await res.json();
  envelope(body);
  assert.equal(JSON.stringify(body).includes(apiKey), false);
  assert.equal(calls, 1);
});

test('timeout, provider errors, malformed payloads and 404s have safe envelopes; failures are not cached', async () => {
  const failures = [
    [() => { throw new DOMException('abort', 'TimeoutError'); }, 504],
    [() => { throw Error('provider diagnostics'); }, 502],
    [() => new Response('unknown', { status: 404 }), 404],
    [() => new Response('unavailable', { status: 503 }), 502],
    [() => new Response('not json'), 502],
    [() => Response.json({ data: null }), 502],
  ];
  for (const [first, status] of failures) {
    let calls = 0;
    const handler = createProxy({ fetchImpl: async () => ++calls === 1 ? first() : good() });
    const res = await get(handler);
    assert.equal(res.status, status);
    envelope(await res.json());
    assert.equal((await get(handler)).status, 200);
  }
});
