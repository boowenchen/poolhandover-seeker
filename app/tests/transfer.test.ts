import { test } from 'node:test';
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { cases } from '../src/data/cases';
import { canonical, digest, makePayload, messageBytes, signedReceipt, verifyReceipt } from '../src/receipt';
import { exportReceipt, importReceipt } from '../src/transfer';
import { sharedInput, matchSnapshot, backendOrigin } from '../src/inbound';

const [liwo, ubf] = cases;
const clock = Date.parse('2026-12-10T03:15:00Z');
const receipts = [1, 2].map(i => {
  const keys = nacl.sign.keyPair();
  const payload = makePayload(liwo, bs58.encode(keys.publicKey), clock, String(i).repeat(32));
  return signedReceipt(liwo, payload, nacl.sign.detached(messageBytes(payload), keys.secretKey));
});

test('two independently issued handovers verify from JSON and compact text without a journal', () => {
  for (const receipt of receipts) {
    for (const format of ['json', 'compact'] as const) {
      const wire = exportReceipt(receipt, format);
      assert.deepEqual(importReceipt(wire, clock), { receipt, validity: 'current' });
      assert.equal(importReceipt(wire, clock + 1800000).validity, 'expired');
    }
  }
});

test('changed pools, timestamp, signature, transport characters and envelope fields all fail import', () => {
  const [r] = receipts;
  const json = exportReceipt(r, 'json');
  const compact = exportReceipt(r, 'compact');
  for (const invalid of [
    json.replace(liwo.old.address, ubf.old.address),
    json.replace(r.payload.issuedAt, '2026-12-10T03:15:01.000Z'),
    canonical({...r, signature: r.signature + '='}), canonical({...r, note: 'unsigned'}),
    compact.slice(0, -8) + 'x', compact + '=', json + ' ', json.replace('{', '{ '),
  ]) assert.throws(() => importReceipt(invalid, clock), /TAMPERED \/ SIGNATURE INVALID/);
});

test('an archived old-active v1 observation still verifies after the v3 hold decision change', () => {
  const keys=nacl.sign.keyPair(), signer=bs58.encode(keys.publicKey);
  const oldPair={...liwo,old:{...liwo.old,buys:1}};
  const basis=makePayload(liwo,signer,clock,'e'.repeat(32));
  const payload={...basis,purpose:'PoolHandover shift receipt v1',observation:'old-active',snapshotSha512:digest(oldPair)};
  const signature=Buffer.from(nacl.sign.detached(messageBytes(payload),keys.secretKey)).toString('base64');
  assert.equal(verifyReceipt({payload,signature,snapshot:oldPair},clock),'current');
  assert.equal(makePayload(oldPair,signer,clock,'e'.repeat(32)).observation,'SPLIT_ACTIVE');
});

test('share parser respects address boundaries and the direction of both pools', () => {
  assert.deepEqual(sharedInput('Look https://example.com/token/' + liwo.mint), { mint: liwo.mint, old: '', next: '' });
  const pair = sharedInput('Outgoing ' + liwo.old.address + '\nIncoming ' + liwo.next.address);
  assert.equal(matchSnapshot(pair, cases)?.id, liwo.id);
  assert.equal(matchSnapshot({...pair, old: pair.next, next: pair.old}, cases), undefined);
  assert.deepEqual(sharedInput(liwo.mint+' '+pair.old+' '+pair.next), { mint: liwo.mint, ...{old:pair.old,next:pair.next} });
  assert.throws(() => sharedInput('x' + liwo.mint + 'x'));
  assert.throws(() => sharedInput(liwo.mint+' '+pair.old+' '+pair.next+' '+ubf.mint));
});

test('Worker origins require HTTPS off device and allow an explicit same-device port', () => {
  assert.equal(backendOrigin(''), '');
  assert.equal(backendOrigin('https://desk.example/'), 'https://desk.example');
  assert.equal(backendOrigin('http://127.0.0.1:18787/'), 'http://127.0.0.1:18787');
  for (const raw of ['http://desk.example:18787','http://127.0.0.1.example','https://key@desk.example','https://desk.example?key=sample','https://desk.example/path','https://desk.example/#private']) {
    assert.throws(() => backendOrigin(raw));
  }
});
