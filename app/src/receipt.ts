import { Buffer } from 'buffer';
import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { compare, validAddress, type PoolCase, type PoolSnapshot } from './data/cases';

const lifetime = 30 * 60 * 1000;

export function canonical(value: unknown): string {
  if (value === null || ['number', 'string', 'boolean'].includes(typeof value)) {
    if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Invalid number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return '{' + Object.keys(obj).filter(k => obj[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}';
  }
  throw Error('Invalid snapshot');
}

export function digest(snapshot: PoolCase): string {
  return Buffer.from(nacl.hash(Buffer.from(canonical(snapshot), 'utf8'))).toString('hex');
}

function payloadFor(snapshot: PoolCase, signer: string, now: number, nonce: string,
  observation: string, purpose: string) {
  if (bs58.decode(signer).length !== 32 || !/^[0-9a-f]{32}$/.test(nonce)) throw Error('Invalid identity');
  return {
    purpose, chain: 'solana:devnet', market: 'solana:mainnet',
    signer, mint: snapshot.mint, oldPool: snapshot.old.address, nextPool: snapshot.next.address,
    observation, capturedAt: snapshot.capturedAt, snapshotSha512: digest(snapshot),
    issuedAt: new Date(now).toISOString(), expiresAt: new Date(now + lifetime).toISOString(), nonce,
  };
}
export function makePayload(snapshot: PoolCase, signer: string, now = Date.now(),
  nonce = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16))).toString('hex')) {
  const decision = compare(snapshot);
  if (!decision.signable) throw Error('This comparison cannot be signed');
  return payloadFor(snapshot, signer, now, nonce, decision.status, 'PoolHandover shift receipt v3');
}
export type Payload = ReturnType<typeof makePayload>;
export type Receipt = {payload: Payload; snapshot: PoolCase; signature: string};
export const messageBytes = (payload: Payload) => Buffer.from(canonical(payload), 'utf8');

const validTime = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
function validPool(pool: PoolSnapshot) {
  return pool && validAddress(pool.address) && validAddress(pool.mint) &&
    [pool.symbol, pool.name, pool.dex].every(v => typeof v === 'string') && validTime(pool.dataTimestamp) &&
    [pool.reserveUsd, pool.volumeUsd].every(v => v === null || (Number.isFinite(v) && v >= 0)) &&
    [pool.buys, pool.sells].every(v => v === null || (Number.isSafeInteger(v) && v >= 0)) &&
    [pool.latestTradeAt, pool.lastClosedMinuteAt].every(v => v === null || validTime(v)) &&
    [null, 'buy', 'sell'].includes(pool.latestTradeSide);
}
export function validSnapshot(c: PoolCase): boolean {
  return !!c && [c.id,c.title,c.summary,c.symbol,c.source,c.sourceUrl].every(v => typeof v === 'string') &&
    /^https:\/\//.test(c.sourceUrl) && validTime(c.capturedAt) && validAddress(c.mint) &&
    ['observed','pump-graduation'].includes(c.provenance) && validPool(c.old) && validPool(c.next);
}

// Preserve the decision that v1 actually signed when reading an existing journal.
function historicalObservation(c: PoolCase) {
  if (c.old.address === c.next.address || c.old.mint !== c.mint || c.next.mint !== c.mint) return null;
  if ((c.old.buys ?? 0) > 0 || (c.old.sells ?? 0) > 0) return 'old-active';
  if (c.old.buys === 0 && c.old.sells === 0 && ((c.next.buys ?? 0) > 0 || (c.next.sells ?? 0) > 0)) return 'handover';
  return null;
}

export function signedReceipt(snapshot: PoolCase, payload: Payload, response: Uint8Array): Receipt {
  const bytes = messageBytes(payload);
  let signature = response;
  // Wrappers may return a detached signature or the MWA wire format (message + signature).
  if (response.length === bytes.length + nacl.sign.signatureLength) {
    if (!Buffer.from(response.subarray(0, bytes.length)).equals(bytes)) throw Error('Wallet returned another message');
    signature = response.subarray(bytes.length);
  }
  const receipt = {snapshot, payload, signature: Buffer.from(signature).toString('base64')};
  if (verifyReceipt(receipt) === 'invalid') throw Error('Wallet signature did not verify');
  return receipt;
}

export function verifyReceipt(record: Receipt, now = Date.now()): 'current'|'expired'|'future'|'invalid' {
  try {
    const p = record.payload;
    if (!validSnapshot(record.snapshot) || Object.keys(record).sort().join() !== 'payload,signature,snapshot') return 'invalid';
    if (typeof record.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(record.signature)) return 'invalid';
    const signature = Buffer.from(record.signature, 'base64');
    if (signature.toString('base64') !== record.signature) return 'invalid';
    const issued = Date.parse(p.issuedAt);
    let expected: Payload;
    if (p.purpose === 'PoolHandover shift receipt v1') {
      const observation = historicalObservation(record.snapshot);
      if (!observation) return 'invalid';
      expected = payloadFor(record.snapshot,p.signer,issued,p.nonce,observation,p.purpose);
    } else if (p.purpose === 'PoolHandover shift receipt v2') {
      const decision = compare(record.snapshot);
      if (decision.status !== 'CONFIRMED') return 'invalid';
      expected = payloadFor(record.snapshot,p.signer,issued,p.nonce,decision.status,p.purpose);
    } else if (p.purpose === 'PoolHandover shift receipt v3') {
      expected = makePayload(record.snapshot, p.signer, issued, p.nonce);
    } else return 'invalid';
    if (canonical(expected) !== canonical(p)) return 'invalid';
    if (!nacl.sign.detached.verify(messageBytes(p), signature, bs58.decode(p.signer))) return 'invalid';
    if (now < issued) return 'future';
    return now >= Date.parse(p.expiresAt) ? 'expired' : 'current';
  } catch {
    return 'invalid';
  }
}
