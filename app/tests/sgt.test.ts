import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { makeSgtChallenge, verifySgtControl, sgtMessage, scanSgt, TOKEN_2022, SGT_GROUP, type SgtRpc } from '../src/sgt';

const key = nacl.sign.keyPair();
const wallet = bs58.encode(key.publicKey);
const mint = '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj';
const other = 'So11111111111111111111111111111111111111112';
const now = Date.parse('2026-12-01T12:00:00Z');

test('mainnet badge challenge binds wallet, nonce and time for detached and MWA wire signatures', () => {
  const challenge = makeSgtChallenge(wallet, '01'.repeat(16), now);
  const bytes = sgtMessage(challenge);
  const signature = nacl.sign.detached(bytes, key.secretKey);
  assert.equal(verifySgtControl(challenge, signature, now), true);
  assert.equal(verifySgtControl(challenge, Buffer.concat([bytes, signature]), now), true);
  assert.equal(verifySgtControl({...challenge, wallet:other}, signature, now), false);
  assert.equal(verifySgtControl({...challenge, nonce:'02'.repeat(16)}, signature, now), false);
  assert.equal(verifySgtControl(challenge, signature, now+300001), false);
  assert.equal(verifySgtControl(challenge, signature, now-1), false);
});

const ctx = {slot:100};
const holding = {pubkey:other,account:{owner:TOKEN_2022,data:{parsed:{type:'account',info:{
  owner:wallet,mint,state:'frozen',tokenAmount:{amount:'1',decimals:0},
}}}}};
function rpcFor(metadata: string, group: string, amount = '1'): SgtRpc {
  return async (method, params) => {
    if(method==='getTokenAccountsByOwner') {
      assert.equal(params[0],wallet);
      return {context:ctx,value:[{...holding,account:{...holding.account,data:{parsed:{type:'account',info:{
        ...holding.account.data.parsed.info,tokenAmount:{amount,decimals:0},
      }}}}}]};
    }
    assert.deepEqual(params[0],[mint]);
    assert.deepEqual(params[1],{encoding:'jsonParsed',commitment:'finalized',minContextSlot:ctx.slot});
    return {context:ctx,value:[{owner:TOKEN_2022,data:{parsed:{type:'mint',info:{
      isInitialized:true,decimals:0,supply:'1',extensions:[
        {extension:'metadataPointer',state:{metadataAddress:metadata}},
        {extension:'tokenGroupMember',state:{group,mint,memberNumber:20}},
      ],
    }}}}]};
  };
}
test('requires the official group and metadata pointer on the held Token-2022 mint', async () => {
  assert.deepEqual((await scanSgt(wallet,rpcFor(SGT_GROUP,SGT_GROUP))).mints,[mint]);
  assert.deepEqual((await scanSgt(wallet,rpcFor(other,SGT_GROUP))).mints,[]);
  assert.deepEqual((await scanSgt(wallet,rpcFor(SGT_GROUP,other))).mints,[]);
  assert.deepEqual((await scanSgt(wallet,rpcFor(SGT_GROUP,SGT_GROUP,'0'))).mints,[]);
});
test('interrupted, incomplete and wrong-owner lookups cannot yield a negative badge', async () => {
  await assert.rejects(scanSgt(wallet,async()=>{throw Error('offline')}));
  await assert.rejects(scanSgt(wallet,async method => method==='getTokenAccountsByOwner'
    ? {context:ctx,value:[holding]} : {context:ctx,value:[null]}));
  await assert.rejects(scanSgt(other,async()=>({context:ctx,value:[holding]})));
});

test('replays finalized SGT holder and non-holder with independent wallet control proofs', async () => {
  const {replay} = require('../../scripts/sgt-controls.cjs');
  const json = readFileSync(path.join(__dirname,'../../docs/evidence/sgt-controls.json'),'utf8');
  const result = await replay(JSON.parse(json));
  assert.equal(result.positive.mint,mint);
  assert.equal(result.positive.historicalSignerSlot,376604213);
  assert.equal(result.negative.verifiedWalletChallenge,true);
});
