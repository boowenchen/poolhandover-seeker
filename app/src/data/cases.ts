import { snapshots } from './snapshots.ts';
import { backendOrigin } from '../marketOrigin.ts';

export interface PoolSnapshot {
  address: string;
  mint: string;
  symbol: string;
  name: string;
  dex: string;
  dataTimestamp: string;
  reserveUsd: number | null;
  buys: number | null;
  sells: number | null;
  volumeUsd: number | null;
  latestTradeAt: string | null;
  latestTradeSide: 'buy' | 'sell' | null;
  lastClosedMinuteAt: string | null;
  graduation?: { completed: boolean; destination: string | null; completedAt: string | null } | null;
}

export interface PoolCase {
  id: string;
  title: string;
  summary: string;
  symbol: string;
  mint: string;
  capturedAt: string;
  sourceUrl: string;
  source: string;
  provenance: 'pump-graduation' | 'observed';
  old: PoolSnapshot;
  next: PoolSnapshot;
  rpcProof?: { slot: number; signature: string; mint: string; pool: string; checkedAt: string };
}

interface Comparison {
  kind: 'mint-mismatch' | 'old-active' | 'handover' | 'unconfirmed';
  status: 'CONFIRMED' | 'DIFFERENT_MINT' | 'SPLIT_ACTIVE' | 'AMBIGUOUS';
  title: string;
  detail: string;
  signable: boolean;
}

export const cases = snapshots;

export function compare(c: PoolCase): Comparison {
  if (c.old.address === c.next.address) {
    return {kind: 'unconfirmed', status: 'AMBIGUOUS', title: 'Same pool twice', detail: 'Choose two different pool addresses.', signable: false};
  }
  if (c.old.mint !== c.mint || c.next.mint !== c.mint) {
    return {kind: 'mint-mismatch', status: 'DIFFERENT_MINT', title: 'Different mint', detail: 'These pools hold different tokens. Check the full mint addresses before handing over.', signable: false};
  }
  const incomingActive = (c.next.buys ?? 0) > 0 || (c.next.sells ?? 0) > 0;
  if ((c.old.buys ?? 0) > 0 || (c.old.sells ?? 0) > 0) {
    return incomingActive
      ? {kind: 'old-active', status: 'SPLIT_ACTIVE', title: 'Both pools trading', detail: 'Both venues traded this mint in the last hour. Keep both on watch and hold the handover.', signable: true}
      : {kind: 'old-active', status: 'AMBIGUOUS', title: 'Old pool still trading', detail: 'The outgoing venue is active. Wait for fresh evidence from both pools.', signable: true};
  }
  if (c.old.buys === 0 && c.old.sells === 0 && incomingActive) {
    if (c.old.graduation?.completed === true && c.old.graduation.destination === c.next.address) {
      return {kind: 'handover', status: 'CONFIRMED', title: 'Graduation confirmed', detail: 'The launchpad names this incoming pool. Only the new venue traded in the last hour.', signable: true};
    }
    return {kind: 'unconfirmed', status: 'AMBIGUOUS', title: 'Destination unconfirmed', detail: 'The incoming pool traded. The outgoing pool record does not confirm this destination.', signable: true};
  }
  return {kind: 'unconfirmed', status: 'AMBIGUOUS', title: 'Activity inconclusive', detail: 'The hourly counts do not establish a shift to the new pool.', signable: true};
}

type Dict = Record<string, unknown>;
const object = (v: unknown): Dict => (v && typeof v === 'object' && !Array.isArray(v)) ? v as Dict : {};
const field = (v: unknown, k: string): unknown => object(v)[k];
function asNumber(v: unknown): number | null {
  if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function count(v: unknown): number | null {
  const n = asNumber(v);
  return n !== null && Number.isSafeInteger(n) ? n : null;
}
function date(v: unknown): string | null {
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) return null;
  return new Date(v).toISOString();
}
function relation(rel: unknown, key: string): string {
  const id = field(field(field(rel, key), 'data'), 'id');
  if (typeof id !== 'string') return '';
  return key === 'dex' ? id : id.startsWith('solana_') ? id.slice(7) : '';
}

// Public keys are base58 encodings of exactly 32 bytes, including leading zero bytes.
export function validAddress(value: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const decoded: number[] = [];
  for (const ch of value) {
    let carry = alphabet.indexOf(ch);
    for (let j = 0; j < decoded.length; j++) {
      carry += decoded[j] * 58;
      decoded[j] = carry & 255;
      carry >>>= 8;
    }
    while (carry > 0) {
      decoded.push(carry & 255);
      carry >>>= 8;
    }
  }
  return decoded.length + (value.match(/^1*/)?.[0].length ?? 0) === 32;
}

interface Envelope { data: unknown; dataTimestamp: string; source: string; }
type Requester = (path: string) => Promise<Envelope>;

function requester(base: string): Requester {
  const root = backendOrigin(base);
  return async (path) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const query = path.endsWith('/ohlcv/minute') ? '?aggregate=1&limit=15' :
        /^\/pools\/[^/]+$/.test(path) ? '?include_composition=true' : '';
      const url = root ? root + path : 'https://api.geckoterminal.com/api/v2/networks/solana' + path + query;
      const res = await fetch(url, { signal: controller.signal, headers: {Accept:'application/json'} });
      if (!res.ok) throw new Error((root ? 'Market proxy' : 'GeckoTerminal') + ' returned HTTP ' + res.status + '.');
      const body = object(await res.json());
      if (!root) {
        if (body.data === null || typeof body.data !== 'object') throw new Error('GeckoTerminal returned incomplete market data.');
        return {data:body.data, dataTimestamp:new Date().toISOString(), source:'geckoterminal'};
      }
      const time = date(body.dataTimestamp);
      if (!('data' in body) || !time || body.attribution !== 'Powered by CoinGecko' || typeof body.source !== 'string') {
        throw new Error('The proxy returned an incomplete market response.');
      }
      return {data: body.data, dataTimestamp: time, source: body.source};
    } finally {
      clearTimeout(timer);
    }
  };
}

function readPool(envelope: Envelope, address: string, target: string): PoolSnapshot {
  const p = object(envelope.data);
  const attr = object(p.attributes);
  const rel = p.relationships;
  const base = relation(rel,'base_token');
  const quote = relation(rel,'quote_token');
  if (p.id !== 'solana_' + address || p.type !== 'pool' || attr.address !== address || !validAddress(base) || !validAddress(quote)) {
    throw new Error('Pool identity could not be verified.');
  }
  const quoteSide = quote === target && base !== target;
  const name = typeof attr.name === 'string' ? attr.name : '';
  const parts = name.split(' / ');
  const symbol = (quoteSide ? parts[1] : parts[0])?.trim().split(/\s/)[0] || 'Unknown';
  const hourly = object(field(attr.transactions,'h1'));
  const launch = object(attr.launchpad_details);
  const destination = launch.migrated_destination_pool_address;
  return {
    address, mint: quoteSide ? quote : base, symbol, name, dex: relation(rel,'dex') || 'Unknown',
    dataTimestamp: envelope.dataTimestamp, reserveUsd: asNumber(attr.reserve_in_usd),
    buys: count(quoteSide ? hourly.sells : hourly.buys), sells: count(quoteSide ? hourly.buys : hourly.sells),
    volumeUsd: asNumber(field(attr.volume_usd, 'h1')), latestTradeAt: null, latestTradeSide: null, lastClosedMinuteAt: null,
    graduation: !quoteSide && Object.keys(launch).length ? {
      completed:launch.completed === true, completedAt:date(launch.completed_at),
      destination:typeof destination === 'string' && validAddress(destination) ? destination : null,
    } : null,
  };
}

async function activity(request: Requester, pool: PoolSnapshot) {
  const prefix = '/pools/' + pool.address;
  const [trades, candles] = await Promise.all([
    request(prefix + '/trades').catch(() => null),
    request(prefix + '/ohlcv/minute').catch(() => null),
  ]);
  if (Array.isArray(trades?.data)) {
    const valid = trades.data.map(item => object(field(item,'attributes'))).filter(t =>
      date(t.block_timestamp) && Date.parse(String(t.block_timestamp)) <= Date.parse(pool.dataTimestamp) && !t.is_anomalous &&
      (t.from_token_address === pool.mint || t.to_token_address === pool.mint))
      .sort((a,b) => Date.parse(String(b.block_timestamp)) - Date.parse(String(a.block_timestamp)));
    if (valid.length) {
      pool.latestTradeAt = date(valid[0].block_timestamp);
      pool.latestTradeSide = valid[0].to_token_address === pool.mint ? 'buy' : 'sell';
    }
  }
  const list = field(field(candles?.data, 'attributes'),'ohlcv_list');
  if (candles && Array.isArray(list)) {
    const cutoff = Math.min(Date.parse(candles.dataTimestamp), Date.parse(pool.dataTimestamp));
    const minutes = list.filter(row => Array.isArray(row) && row.length >= 6 && Number.isSafeInteger(row[0]) && row[0] > 0 && (row[0]+60)*1000 <= cutoff).map(row => row[0] as number);
    if (minutes.length) pool.lastClosedMinuteAt = new Date(Math.max(...minutes)*1000).toISOString();
  }
}

export async function loadPair(mint: string, oldAddress: string, nextAddress: string, proxyBase: string): Promise<PoolCase> {
  if (![oldAddress,nextAddress].every(validAddress) || (mint !== '' && !validAddress(mint))) throw new Error('Enter valid Solana mint and pool addresses.');
  if (oldAddress === nextAddress) throw new Error('Choose two different pools.');
  const request = requester(proxyBase);
  const [left,right] = await Promise.all([request('/pools/' + oldAddress),request('/pools/' + nextAddress)]);
  const old = readPool(left,oldAddress,mint);
  const target = mint || old.mint;
  const next = readPool(right,nextAddress,target);
  await Promise.all([activity(request,old),activity(request,next)]);
  const known = cases.find(c => c.mint === target && c.old.address === oldAddress && c.next.address === nextAddress);
  const pumpGraduation = old.dex === 'pump-fun' && old.graduation?.completed === true && old.graduation.destination === nextAddress;
  return {
    id: known?.id ?? [target,oldAddress,nextAddress].join('-'),
    title: known?.title ?? old.symbol + ' handover',
    summary: 'Pool identities and hourly activity from the latest retrieved market records.',
    symbol: old.symbol, mint:target, old, next,
    capturedAt: new Date(Math.min(Date.parse(old.dataTimestamp), Date.parse(next.dataTimestamp))).toISOString(),
    source: left.source === right.source ? left.source : left.source + ' / ' + right.source,
    sourceUrl: known?.sourceUrl ?? 'https://www.geckoterminal.com/solana/pools/' + nextAddress,
    provenance: pumpGraduation ? 'pump-graduation' : 'observed',
  };
}

export function refreshCase(c: PoolCase, proxyBase: string): Promise<PoolCase> {
  return loadPair(c.mint, c.old.address, c.next.address, proxyBase);
}

export interface PoolChoice { address: string; name: string; dex: string }
export interface PoolIndex { pools: PoolChoice[]; dataTimestamp: string }

export async function findPoolsByMint(mint: string, proxyBase: string): Promise<PoolIndex> {
  if (!validAddress(mint)) throw new Error('Enter a valid Solana mint.');
  const response = await requester(proxyBase)('/tokens/' + mint + '/pools');
  if (!Array.isArray(response.data)) throw new Error('The proxy returned an invalid pool list.');
  const result: PoolChoice[] = [];
  for (const item of response.data) {
    const address = field(field(item,'attributes'),'address');
    if (typeof address !== 'string' || !validAddress(address)) continue;
    const pool = readPool({...response, data: item}, address, mint);
    if (pool.mint === mint) result.push({address: pool.address, name: pool.name, dex: pool.dex});
  }
  return {pools: result, dataTimestamp: response.dataTimestamp};
}
