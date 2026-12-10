// Independent offline verifier. Uses only Node's standard library.
const fs = require('node:fs');
const {createHash, createPublicKey, verify} = require('node:crypto');
const assert = require('node:assert/strict');

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object')
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
function addressBytes(signer) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  assert.match(signer, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  let n = 0n;
  for (const c of signer) n = n * 58n + BigInt(alphabet.indexOf(c));
  const bytes = [];
  while (n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  const key = Buffer.concat([Buffer.alloc(signer.match(/^1*/)[0].length), Buffer.from(bytes)]);
  assert.equal(key.length,32);
  return key;
}
function observation(snapshot, purpose) {
  const {old, next} = snapshot;
  for (const pool of [old, next]) {
    assert.ok([pool.buys,pool.sells].every(n => n === null || Number.isSafeInteger(n) && n >= 0));
  }
  const oldActive = old.buys > 0 || old.sells > 0;
  const nextActive = next.buys > 0 || next.sells > 0;
  const moved = old.buys === 0 && old.sells === 0 && nextActive;
  if (purpose === 'PoolHandover shift receipt v1') {
    if (oldActive) return 'old-active';
    assert.ok(moved);
    return 'handover';
  }
  const confirmed = moved && old.graduation?.completed === true && old.graduation.destination === next.address;
  if (purpose === 'PoolHandover shift receipt v2') {
    assert.ok(confirmed);
    return 'CONFIRMED';
  }
  assert.equal(purpose, 'PoolHandover shift receipt v3');
  if (confirmed) return 'CONFIRMED';
  return oldActive && nextActive ? 'SPLIT_ACTIVE' : 'AMBIGUOUS';
}
function check(text) {
  let json = text;
  if (text.startsWith('PH1.')) {
    const body = Buffer.from(text.slice(4),'base64url');
    assert.equal(body.toString('base64url'),text.slice(4));json = body.toString('utf8');
  }
  const record = JSON.parse(json);
  assert.equal(canonical(record),json);
  assert.deepEqual(Object.keys(record).sort(),['payload','signature','snapshot']);
  const {snapshot:c,payload:p,signature} = record;
  assert.deepEqual(Object.keys(p).sort(), ['purpose','chain','market','signer','mint','oldPool','nextPool',
    'observation','capturedAt','snapshotSha512','issuedAt','expiresAt','nonce'].sort());
  assert.equal(p.chain,'solana:devnet'); assert.equal(p.market,'solana:mainnet');
  for (const value of [p.mint,p.oldPool,p.nextPool]) addressBytes(value);
  assert.equal(c.old.address,p.oldPool); assert.equal(c.next.address,p.nextPool); assert.notEqual(p.oldPool,p.nextPool);
  assert.equal(c.capturedAt,p.capturedAt); assert.ok([c.mint,c.old.mint,c.next.mint].every(m => m===p.mint));
  assert.equal(p.observation,observation(c,p.purpose));
  assert.match(p.nonce,/^[0-9a-f]{32}$/);
  assert.ok(Number.isFinite(Date.parse(p.capturedAt)));
  assert.equal(new Date(p.issuedAt).toISOString(),p.issuedAt);
  assert.equal(new Date(p.expiresAt).toISOString(),p.expiresAt);
  assert.equal(createHash('sha512').update(canonical(c)).digest('hex'),p.snapshotSha512);
  assert.equal(Date.parse(p.expiresAt)-Date.parse(p.issuedAt),1800000);
  const sig = Buffer.from(signature,'base64');
  assert.equal(sig.length,64);assert.equal(sig.toString('base64'),signature);
  const key = createPublicKey({format:'der',type:'spki',key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),addressBytes(p.signer)])});
  assert.ok(verify(null,Buffer.from(canonical(p)),key,sig));
  return p;
}
try {
  if (!process.argv[2]) throw Error('Missing file');
  const result=check(fs.readFileSync(process.argv[2],'utf8'));
  const hold = ['SPLIT_ACTIVE','AMBIGUOUS','old-active'].includes(result.observation);
  console.log((hold?'VERIFIED HOLD RECEIPT FROM ':'VERIFIED HANDOVER FROM ')+result.signer);
  console.log(JSON.stringify({observation:result.observation,oldPool:result.oldPool,nextPool:result.nextPool,issuedAt:result.issuedAt,
    expiresAt:result.expiresAt,snapshotSha512:result.snapshotSha512},null,2));
} catch { console.error('TAMPERED / SIGNATURE INVALID');process.exitCode=1; }
