import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { cases } from '../src/data/cases';
import { canonical, makePayload, messageBytes, signedReceipt, verifyReceipt } from '../src/receipt';

const evidence = cases[0];
const k = nacl.sign.keyPair();
const nonce = 'ab'.repeat(16);
const time = Date.parse('2026-12-10T01:00:00Z');
const p = makePayload(evidence, bs58.encode(k.publicKey), time, nonce);
const bytes = messageBytes(p);
const sig = nacl.sign.detached(bytes, k.secretKey);
const r = signedReceipt(evidence, p, sig);

test('canonical snapshot order is stable', () => {
  assert.equal(canonical({b:2,a:[1,'two']}),canonical({a:[1,'two'],b:2}));
});
test('wire and detached signatures verify after offline JSON round trip', () => {
  assert.equal(verifyReceipt(JSON.parse(JSON.stringify(r)),time),'current');
  assert.deepEqual(signedReceipt(evidence,p,Buffer.concat([bytes,sig])),r);
});
test('expiry retains authenticity and future issuance is distinguished', () => {
  assert.equal(verifyReceipt(r,time - 1),'future');
  assert.equal(verifyReceipt(r,Date.parse(p.expiresAt)),'expired');
});
test('cross-wallet response, edited pool, edited observation, modified bytes and mutated expiry fail', () => {
  assert.throws(() => signedReceipt(evidence,p,nacl.sign.detached(bytes,nacl.sign.keyPair().secretKey)));
  const altered = Buffer.from(bytes); altered[0] ^= 1;
  assert.throws(() => signedReceipt(evidence,p,Buffer.concat([altered,sig])));
  assert.equal(verifyReceipt({...r,snapshot:{...evidence,old:{...evidence.old,reserveUsd: -1}}}),'invalid');
  for (const field of ['signer','nonce','snapshotSha512','chain','observation','oldPool','nextPool','mint','expiresAt']) {
    assert.equal(verifyReceipt({...r,payload:{...p,[field]:'changed'}}),'invalid');
  }
});
test('blocked case cannot issue a receipt', () => {
  assert.throws(() => makePayload(cases[1],bs58.encode(k.publicKey),time,nonce));
});

test('v3 offline App and CLI agree on confirmed and hold receipts, reject a relabelled or re-signed split', t => {
  const cli = fileURLToPath(new URL('../../scripts/verify-handover.cjs',import.meta.url));
  const folder = mkdtempSync(join(tmpdir(),'poolhandover-receipt-'));
  t.after(() => rmSync(folder,{recursive:true,force:true}));
  const filename = join(folder,'handover.json');
  function check(receipt: typeof r, expected: 0|1) {
    writeFileSync(filename,canonical(receipt),'utf8');
    const result = spawnSync(process.execPath,[cli,filename],{encoding:'utf8'});
    assert.equal(result.status,expected,result.stderr);
    assert.equal(verifyReceipt(receipt,time) === 'invalid',expected === 1);
    return result;
  }
  const ambiguous = {...evidence,old:{...evidence.old,graduation:null}};
  for (const [snapshot,status] of [[evidence,'CONFIRMED'],[cases[2],'SPLIT_ACTIVE'],[ambiguous,'AMBIGUOUS']] as const) {
    const payload = makePayload(snapshot,p.signer,time,nonce);
    assert.equal(payload.purpose,'PoolHandover shift receipt v3');
    assert.equal(payload.observation,status);
    const receipt = signedReceipt(snapshot,payload,nacl.sign.detached(messageBytes(payload),k.secretKey));
    assert.ok(check(receipt,0).stdout.includes(status));
    if (status === 'SPLIT_ACTIVE') {
      const labelled = {...payload,observation:'CONFIRMED'};
      assert.match(check({...receipt,payload:labelled},1).stderr,/SIGNATURE INVALID/);
      const signed = (other: typeof payload) => ({snapshot,payload:other,
        signature:Buffer.from(nacl.sign.detached(messageBytes(other),k.secretKey)).toString('base64')});
      check(signed(labelled),1);
      check(signed({...payload,purpose:'PoolHandover shift receipt v2'}),1);
      t.diagnostic('SPLIT_ACTIVE exit 0; same receipt relabelled CONFIRMED exit 1');
    }
  }
  const archived = readFileSync(new URL('../../docs/evidence/device/operator-a.json',import.meta.url),'utf8');
  const v2 = JSON.parse(archived);
  assert.equal(v2.payload.purpose,'PoolHandover shift receipt v2');
  check(v2,0);
});
