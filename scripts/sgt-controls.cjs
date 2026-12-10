// Offline by default. --capture reads public finalized accounts and creates an
// ephemeral negative-control key in memory. Only public material goes to disk.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const fromApp = createRequire(path.resolve(__dirname,'../app/package.json'));
fromApp('tsx/cjs');
const bs58 = fromApp('bs58').default;
const nacl = fromApp('tweetnacl');
const {VersionedTransaction} = fromApp('@solana/web3.js');
const {MAINNET_RPC, makeSgtChallenge, scanSgt, sgtMessage, verifySgtControl} = fromApp('./src/sgt.ts');

const file = path.resolve(__dirname,'../docs/evidence/sgt-controls.json');
// Solana Mobile links this individual mint from its public SGT documentation.
const mint = '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj';
const owner = 'D2ehKLUQApN8ZxcANjwuTJC7bk7BMJn2voofXy17tCrs';
const transaction = '2aTAqH8esmdJU5gh9oe8SxTf3oeeoDY5JraFmfogVSaJqXyho6LT64MwvZJjua7Ursc7RWUFPwf4re5BJ1PHx7di';
const genesis = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

async function captureCall(method, params) {
  const request = {jsonrpc:'2.0',id:1,method,params};
  const response = await fetch(MAINNET_RPC,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(request),signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('RPC returned HTTP ' + response.status + ' for ' + method);
  const body = await response.json();
  if (body.error || body.result == null) throw Error('RPC data unavailable for ' + method);
  return {retrievedUtc:new Date().toISOString(),request,response:body};
}
async function captureScan(wallet) {
  const calls = [];
  await scanSgt(wallet,async(method,params)=>{
    const call = await captureCall(method,params);
    calls.push(call);
    return call.response.result;
  });
  return calls;
}
async function capture() {
  const network = await captureCall('getGenesisHash',[]);
  assert.equal(network.response.result,genesis);
  const history = await captureCall('getTransaction',[transaction,
    {encoding:'base64',commitment:'finalized',maxSupportedTransactionVersion:0}]);
  const positive = {owner,history,calls:await captureScan(owner)};
  const pair = nacl.sign.keyPair();
  const wallet = bs58.encode(pair.publicKey);
  const challenge = makeSgtChallenge(wallet,Buffer.from(nacl.randomBytes(16)).toString('hex'));
  const signature = Buffer.from(nacl.sign.detached(sgtMessage(challenge),pair.secretKey)).toString('base64');
  pair.secretKey.fill(0);
  const negative = {wallet,challenge,signature,verifiedUtc:new Date().toISOString(),calls:await captureScan(wallet)};
  return {source:MAINNET_RPC,network,positive,negative};
}

async function replayScan(wallet,calls) {
  let index = 0;
  const found = await scanSgt(wallet,async(method,params)=>{
    const call = calls[index++];
    assert.ok(call,'Missing archived RPC request');
    assert.deepEqual(call.request,{jsonrpc:'2.0',id:1,method,params});
    assert.equal(call.response.id,call.request.id);
    assert.equal(call.response.error,undefined);
    return call.response.result;
  });
  assert.equal(index,calls.length);
  return found;
}
async function replay(evidence) {
  assert.equal(evidence.source,MAINNET_RPC);
  assert.equal(evidence.network.response.result,genesis);
  const {positive,negative} = evidence;
  assert.equal(positive.owner,owner);
  const held = await replayScan(owner,positive.calls);
  assert.ok(held.mints.includes(mint));
  const historical = positive.history.response.result;
  assert.equal(positive.history.request.method,'getTransaction');
  assert.equal(positive.history.request.params[0],transaction);
  assert.equal(historical.meta.err,null);
  assert.equal(historical.transaction[1],'base64');
  const tx = VersionedTransaction.deserialize(Buffer.from(historical.transaction[0],'base64'));
  assert.equal(bs58.encode(tx.signatures[0]),transaction);
  const signerKeys = tx.message.staticAccountKeys.slice(0,tx.message.header.numRequiredSignatures);
  const signerIndex = signerKeys.findIndex(key=>key.toBase58()===owner);
  assert.ok(signerIndex>=0,'Expected holder must sign the archived transaction');
  assert.ok(nacl.sign.detached.verify(tx.message.serialize(),tx.signatures[signerIndex],bs58.decode(owner)));
  assert.equal(negative.challenge.wallet,negative.wallet);
  const negativeControl = verifySgtControl(negative.challenge,Buffer.from(negative.signature,'base64'),Date.parse(negative.verifiedUtc));
  assert.ok(negativeControl);
  const empty = await replayScan(negative.wallet,negative.calls);
  assert.deepEqual(empty.mints,[]);
  return {positive:{wallet:owner,mint,holdingsSlot:held.slot,historicalSignerSlot:historical.slot},
    negative:{wallet:negative.wallet,holdingsSlot:empty.slot,verifiedWalletChallenge:true}};
}

async function main() {
  const write = process.argv[2] === '--capture';
  assert.ok(!process.argv[2] || write,'Use --capture to refresh the sealed mainnet controls.');
  const evidence = write ? await capture() : JSON.parse(fs.readFileSync(file,'utf8'));
  const result = await replay(evidence);
  if (write) {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,JSON.stringify(evidence,null,2)+'\n');
  }
  console.log(JSON.stringify(result,null,2));
}
if (require.main === module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports = {replay};
