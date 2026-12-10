import assert from 'node:assert/strict';

// Read-only acceptance against a running proxy. Prints public metadata only.
const origin = process.argv[2] || 'http://127.0.0.1:8787';
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
async function read(path) {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(15_000) });
  const body = await response.json();
  const count = Array.isArray(body.data) ? body.data.length :
    (body.data?.attributes?.ohlcv_list?.length ?? (body.data ? 1 : 0));
  console.log(JSON.stringify({ path, status: response.status, count, source: body.source,
    dataTimestamp: body.dataTimestamp, attribution: body.attribution }));
  assert.equal(body.attribution, 'Powered by CoinGecko');
  assert.ok(Number.isFinite(Date.parse(body.dataTimestamp)));
  assert.equal(response.status, 200);
  return body.data;
}
const pools = await read('/tokens/' + mint + '/pools');
assert.ok(pools.length);
const pool = '/pools/' + pools[0].attributes.address;
assert.ok((await read(pool)).relationships);
assert.ok(Array.isArray((await read(pool + '/ohlcv/minute')).attributes.ohlcv_list));
assert.ok(Array.isArray(await read(pool + '/trades')));
