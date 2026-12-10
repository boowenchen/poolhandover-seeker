import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cases, compare, findPoolsByMint, loadPair, refreshCase, validAddress } from '../src/data/cases.ts';

const raw = (name: string) => JSON.parse(readFileSync(new URL('../src/data/evidence/' + name + '.json', import.meta.url), 'utf8'));
const [graduation, lookalike, split] = cases;

test('six archived pools reproduce provider identities, hourly observations and destinations', () => {
  const entries = [[graduation.old, 'liwo-old'], [graduation.next, 'liwo-new'], [lookalike.old, 'ubf-a'], [lookalike.next, 'ubf-b'], [split.old, 'bonk-orca'], [split.next, 'bonk-meteora']] as const;
  for (const [snapshot, file] of entries) {
    const original = raw(file);
    const p = original.data;
    assert.equal(snapshot.address, p.attributes.address);
    assert.equal(snapshot.mint, p.relationships.base_token.data.id.slice(7));
    assert.equal(snapshot.dex, p.relationships.dex.data.id);
    assert.equal(snapshot.reserveUsd, Number(p.attributes.reserve_in_usd));
    assert.equal(snapshot.buys, p.attributes.transactions.h1.buys);
    assert.equal(snapshot.sells, p.attributes.transactions.h1.sells);
    assert.equal(snapshot.volumeUsd, Number(p.attributes.volume_usd.h1));
    assert.equal(snapshot.dataTimestamp, new Date(original.fetchedAt).toISOString());
    const launch = p.attributes.launchpad_details;
    assert.equal(snapshot.graduation?.destination ?? null, launch?.migrated_destination_pool_address ?? null);
    if (launch?.completed) {
      assert.equal(snapshot.graduation?.completed, true);
      assert.equal(snapshot.graduation?.completedAt, launch.completed_at);
    }
  }
  const pump = raw('pump-graduation').fields;
  assert.equal(pump.complete, true);
  assert.equal(pump.mint, graduation.mint);
  assert.equal(pump.bonding_curve, graduation.old.address);
  assert.equal(pump.pump_swap_pool, graduation.next.address);
});

test('documented graduation and identical tickers with different mints produce distinct decisions', () => {
  assert.equal(compare(graduation).kind,'handover');
  assert.equal(compare(graduation).signable,true);
  assert.equal(lookalike.old.name,lookalike.next.name);
  assert.notEqual(lookalike.old.mint,lookalike.next.mint);
  assert.equal(compare(lookalike).kind,'mint-mismatch');
  assert.equal(compare(lookalike).signable,false);
  assert.equal(compare({...graduation,mint:lookalike.mint}).signable,false);
});

test('retains old-pool activity, distinguishes missing counts from zero and does not infer event provenance', () => {
  const change = (buys: number|null,sells: number|null) => ({...graduation,old:{...graduation.old,buys,sells}});
  assert.equal(compare(change(1,0)).kind,'old-active');
  assert.equal(compare(change(null,2)).kind,'old-active');
  assert.equal(compare(change(null,0)).kind,'unconfirmed');
  assert.equal(compare(change(0,null)).status,'AMBIGUOUS');
  assert.equal(compare(change(0,null)).signable,true);
  assert.equal(compare({...graduation,next:{...graduation.next,buys:0,sells:0}}).kind,'unconfirmed');
  const noDestination = {...graduation, old:{...graduation.old, graduation:null}};
  assert.equal(compare(noDestination).status,'AMBIGUOUS');
  assert.equal(compare(noDestination).signable,true);
  assert.equal(compare({...graduation,next:graduation.old}).signable,false);
});

test('three real cases and three single-field edits produce the predeclared decisions', (t) => {
  const checks = [
    [graduation, 'CONFIRMED', {...graduation,old:{...graduation.old,graduation:{...graduation.old.graduation!,destination:lookalike.next.address}}}, 'AMBIGUOUS'],
    [lookalike, 'DIFFERENT_MINT', {...lookalike,next:{...lookalike.next,mint:lookalike.mint}}, 'SPLIT_ACTIVE'],
    [split, 'SPLIT_ACTIVE', {...split,next:{...split.next,mint:lookalike.mint}}, 'DIFFERENT_MINT'],
  ] as const;
  for (const [archived, expected, edited, after] of checks) {
    assert.equal(compare(archived).status, expected);
    assert.equal(compare(archived).signable, expected !== 'DIFFERENT_MINT');
    assert.equal(compare(edited).status, after);
    assert.equal(compare(edited).signable, after !== 'DIFFERENT_MINT');
    t.diagnostic(archived.symbol + ' ' + expected + ' → edited ' + after);
  }
  const resumed = {...graduation, old:{...graduation.old,buys:1}};
  assert.equal(compare(resumed).status, 'SPLIT_ACTIVE');
  assert.equal(compare(resumed).signable, true);
  assert.equal(compare({...resumed,next:{...resumed.next,buys:0,sells:0}}).status,'AMBIGUOUS');
});

test('BONK shares one mint across two active venues, with an actual in-window trade for each', () => {
  assert.equal(split.old.mint, split.next.mint);
  assert.notEqual(split.old.address, split.next.address);
  const rows = raw('bonk-activity');
  for (const [i, pool] of [split.old,split.next].entries()) {
    const market = rows[i];
    const trade = market.row.attributes;
    assert.equal(market.pool, pool.address);
    assert.ok(market.url.endsWith('/pools/' + pool.address + '/trades'));
    assert.ok([trade.from_token_address,trade.to_token_address].includes(split.mint));
    assert.equal(trade.is_anomalous, false);
    assert.equal(pool.latestTradeAt, new Date(trade.block_timestamp).toISOString());
    const age = Date.parse(split.capturedAt) - Date.parse(trade.block_timestamp);
    assert.ok(age >= 0 && age < 3600000);
    assert.equal(pool.graduation?.destination ?? null, null);
  }
});

test('LIWO market trade matches finalized Solana RPC signature, slot, pool and mint', (t) => {
  const {market, rpc} = raw('liwo-mainnet-transaction');
  const result = rpc.response.result;
  const trade = market.row.attributes;
  const proof = graduation.rpcProof!;
  assert.equal(rpc.request.method, 'getTransaction');
  assert.equal(rpc.request.params[1].commitment, 'finalized');
  assert.equal(rpc.request.params[0], trade.tx_hash);
  assert.equal(result.transaction.signatures[0], trade.tx_hash);
  assert.equal(result.slot, trade.block_number);
  assert.equal(result.meta.err, null);
  assert.ok(market.source.endsWith('/pools/' + graduation.next.address + '/trades'));
  assert.ok(result.transaction.message.accountKeys.some((a:{pubkey:string})=>a.pubkey===graduation.next.address));
  assert.ok(result.meta.postTokenBalances.some((a:{mint:string})=>a.mint===graduation.mint));
  assert.ok([trade.from_token_address,trade.to_token_address].includes(graduation.mint));
  assert.equal(new Date(result.blockTime * 1000).toISOString(), new Date(trade.block_timestamp).toISOString());
  assert.deepEqual(proof, {slot:result.slot,signature:trade.tx_hash,mint:graduation.mint,pool:graduation.next.address,checkedAt:new Date(rpc.fetchedAt).toISOString()});
  t.diagnostic('Solana mainnet slot ' + result.slot + ' · finalized · mint and pool matched');
});

test('validates case-sensitive 32-byte Solana addresses before fetching', async () => {
  assert.equal(validAddress('1'.repeat(32)),true);
  assert.equal(validAddress('1'.repeat(33)),false);
  assert.equal(validAddress('z'.repeat(44)),false);
  assert.equal(validAddress('0'.repeat(32)),false);
  await assert.rejects(loadPair(graduation.mint,'../x',graduation.next.address,'https://example.test'));
  await assert.rejects(loadPair(graduation.mint,graduation.old.address,graduation.old.address,'https://example.test'));
});

test('proxy refresh orients quotes, filters open minutes and preserves missing and unavailable values', async (t) => {
  const old = raw('liwo-old').data;
  const next = raw('liwo-new').data;
  [next.relationships.base_token,next.relationships.quote_token] = [next.relationships.quote_token,next.relationships.base_token];
  next.attributes.name = 'SOL / LIWO';
  const ts = '2026-12-09T15:00:30Z';
  const current = Date.parse('2026-12-09T15:00:00Z')/1000;
  old.attributes.reserve_in_usd = null;
  next.attributes.transactions.h1 = {buys:4,sells:7};
  const mock = t.mock.method(globalThis,'fetch',async (url: string) => {
    const route = new URL(url).pathname;
    let data: unknown;
    if (route.endsWith('/trades')) {
      if (route.includes(graduation.old.address)) return new Response(null,{status:429});
      data = [{attributes:{block_timestamp:ts,from_token_address:graduation.mint,to_token_address:next.relationships.base_token.data.id.slice(7)}}];
    } else if (route.endsWith('/ohlcv/minute')) {
      data = {attributes:{ohlcv_list:[[current,1,1,1,1,3],[current-60,1,1,1,1,8]]}};
    } else if (route.includes('/tokens/')) {
      data=[old,next,raw('ubf-b').data];
    } else {
      data=route.endsWith(graduation.old.address) ? old : next;
    }
    return Response.json({data, dataTimestamp:ts, attribution:'Powered by CoinGecko',source:'CoinGecko Demo'});
  });
  const updated = await refreshCase(graduation,'https://example.test/');
  assert.equal(updated.source,'CoinGecko Demo');
  assert.equal(updated.old.reserveUsd,null);
  assert.equal(updated.old.latestTradeAt,null);
  assert.equal(updated.next.symbol,'LIWO');
  assert.equal(updated.next.mint,graduation.mint);
  assert.equal(updated.next.buys,7);
  assert.equal(updated.next.sells,4);
  assert.equal(updated.next.latestTradeSide,'sell');
  assert.equal(updated.next.lastClosedMinuteAt,'2026-12-09T14:59:00.000Z');
  assert.equal(mock.mock.callCount(),6);
  const options = await findPoolsByMint(graduation.mint,'https://example.test');
  assert.deepEqual(options.pools.map(p=>p.address),[graduation.old.address,graduation.next.address]);
});

test('rejects upstream identity substitution and incomplete mandatory market data',async (t) => {
  const mocked = t.mock.method(globalThis,'fetch',async () => Response.json({
    data:raw('ubf-a').data,dataTimestamp:graduation.capturedAt,attribution:'Powered by CoinGecko',source:'GeckoTerminal',
  }));
  await assert.rejects(refreshCase(graduation,'https://example.test'),/identity/);
  mocked.mock.mockImplementation(async () => new Response(null,{status:503}));
  await assert.rejects(refreshCase(graduation,'https://example.test'),/503/);
});

test('shared pool addresses infer the outgoing base mint without confusing the common SOL quote', async (t) => {
  t.mock.method(globalThis,'fetch', async (url:string) => {
    const pathname = new URL(url).pathname;
    const data = pathname.endsWith(lookalike.old.address) ? raw('ubf-a').data :
      pathname.endsWith(lookalike.next.address) ? raw('ubf-b').data : [];
    return Response.json({data, dataTimestamp:lookalike.capturedAt,attribution:'Powered by CoinGecko',source:'geckoterminal'});
  });
  const loaded = await loadPair('', lookalike.old.address, lookalike.next.address, 'https://example.test');
  assert.equal(loaded.mint, lookalike.old.mint);
  assert.equal(compare(loaded).status, 'DIFFERENT_MINT');
});

test('a graduation belongs to the launchpad base token, and a refresh must supply the destination again', async (t) => {
  const old = raw('liwo-old').data, next = raw('liwo-new').data;
  t.mock.method(globalThis,'fetch', async (url:string) => {
    const path=new URL(url).pathname;
    const data=path.endsWith(graduation.old.address) ? old : path.endsWith(graduation.next.address) ? next : [];
    return Response.json({data, dataTimestamp:graduation.capturedAt,attribution:'Powered by CoinGecko',source:'geckoterminal'});
  });
  const sol = old.relationships.quote_token.data.id.slice(7);
  const quoted = await loadPair(sol, graduation.old.address, graduation.next.address, 'https://example.test');
  assert.equal(quoted.old.mint, sol);
  assert.equal(compare(quoted).status, 'AMBIGUOUS');
  delete old.attributes.launchpad_details;
  const refreshed = compare(await refreshCase(graduation,'https://example.test'));
  assert.equal(refreshed.status,'AMBIGUOUS');
  assert.equal(refreshed.signable,true);
});

test('unconfigured review APK can read public HTTPS data, and a failed configured proxy stays visible', async (t) => {
  const calls:string[]=[];
  t.mock.method(globalThis,'fetch',async (url:string) => {
    calls.push(url);
    const u = new URL(url);
    if(u.hostname === 'example.test') return new Response(null, {status:503});
    assert.equal(u.origin,'https://api.geckoterminal.com');
    if(u.pathname.endsWith('/pools')) return Response.json({data:[raw('liwo-old').data,raw('liwo-new').data]});
    if(u.pathname.endsWith('/trades') || u.pathname.endsWith('/ohlcv/minute')) return Response.json({data:[]});
    const row=raw(u.pathname.endsWith(graduation.old.address) ? 'liwo-old' : 'liwo-new').data;
    return Response.json({data:row});
  });
  const index=await findPoolsByMint(graduation.mint,'');
  assert.equal(index.pools.length,2);
  const current=await refreshCase(graduation,'');
  assert.equal(current.source,'geckoterminal');
  assert.equal(compare(current).status,'CONFIRMED');
  const start=calls.length;
  await assert.rejects(refreshCase(graduation,'https://example.test'),/503/);
  assert.ok(calls.slice(start).every(url=>new URL(url).origin==='https://example.test'));
});
