import { Buffer } from 'buffer';
import bs58 from 'bs58';
import nacl from 'tweetnacl';

export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const SGT_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';
export const MAINNET_RPC = 'https://api.mainnet-beta.solana.com';

function address(value: string) {
  if (bs58.decode(value).length !== 32) throw Error('Invalid Solana address.');
  return value;
}

export function makeSgtChallenge(wallet: string, nonce: string, issued = Date.now()) {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw Error('Invalid wallet challenge.');
  return {wallet:address(wallet),nonce,issuedAt:new Date(issued).toISOString()};
}
type Challenge = ReturnType<typeof makeSgtChallenge>;

export function sgtMessage(challenge: Challenge) {
  return Buffer.from([
    'PoolHandover | Seeker Genesis Token ownership check v1',
    'Network: solana:mainnet',
    'Wallet: ' + challenge.wallet,
    'Nonce: ' + challenge.nonce,
    'Issued: ' + challenge.issuedAt,
  ].join('\n'), 'utf8');
}

export function verifySgtControl(challenge: Challenge, signed: Uint8Array, now = Date.now()) {
  try {
    const issued = Date.parse(challenge.issuedAt);
    const checked = makeSgtChallenge(challenge.wallet, challenge.nonce, issued);
    if (checked.issuedAt !== challenge.issuedAt || !Number.isFinite(now) || now < issued || now - issued > 300000) return false;
    const message = sgtMessage(checked);
    let signature = signed;
    if (signed.length === message.length + nacl.sign.signatureLength) {
      if (!message.equals(Buffer.from(signed.subarray(0, message.length)))) return false;
      signature = signed.subarray(message.length);
    }
    return signature.length === nacl.sign.signatureLength &&
      nacl.sign.detached.verify(message, signature, bs58.decode(checked.wallet));
  } catch { return false; }
}

export type SgtRpc = (method: 'getTokenAccountsByOwner'|'getMultipleAccounts', params: unknown[]) => Promise<unknown>;

export const mainnetRpc: SgtRpc = async (method, params) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(MAINNET_RPC, {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:controller.signal});
    if (!response.ok) throw Error('Mainnet RPC unavailable.');
    const body = await response.json();
    if (body.jsonrpc !== '2.0' || body.id !== 1 || body.error || !body.result) throw Error('Incomplete mainnet response.');
    return body.result;
  } finally { clearTimeout(timer); }
};

interface RpcPage<T> {context:{slot:number}; value:T[]}
function page<T>(input: unknown): RpcPage<T> {
  const result = input as RpcPage<T> | null;
  if (!result || !Number.isSafeInteger(result.context?.slot) || result.context.slot <= 0 || !Array.isArray(result.value)) {
    throw Error('Incomplete mainnet response.');
  }
  return result;
}
interface ParsedAccount<T> {owner:string;data:{parsed:{type:string;info:T}}}
interface Holding {owner:string;mint:string;tokenAmount:{amount:string;decimals:number}}
interface MintInfo {
  isInitialized:boolean;decimals:number;supply:string;
  extensions?:{extension:string;state?:{group?:string;mint?:string;memberNumber?:number;metadataAddress?:string}}[];
}

// Same two identity fields as Solana Mobile's skr-genesis-token decoder, read
// from the node's SPL Token-2022 parser. Token symbols and URIs carry no identity.
export async function scanSgt(wallet: string, rpc: SgtRpc = mainnetRpc) {
  const params = {encoding:'jsonParsed',commitment:'finalized'};
  const accounts = page<{account:ParsedAccount<Holding>}>(await rpc('getTokenAccountsByOwner',
    [address(wallet),{programId:TOKEN_2022},params]));
  const candidates = new Set<string>();
  for (const {account} of accounts.value) {
    const parsed = account.data.parsed;
    if (account.owner !== TOKEN_2022 || parsed.type !== 'account' || parsed.info.owner !== wallet ||
        !/^\d+$/.test(parsed.info.tokenAmount.amount) || !Number.isInteger(parsed.info.tokenAmount.decimals)) {
      throw Error('Incomplete mainnet token account.');
    }
    if (parsed.info.tokenAmount.amount === '1' && parsed.info.tokenAmount.decimals === 0) {
      candidates.add(address(parsed.info.mint));
    }
  }
  const held = [...candidates];
  const mints: string[] = [];
  for (let start = 0; start < held.length; start += 100) {
    const batch = held.slice(start, start + 100);
    const result = page<ParsedAccount<MintInfo>|null>(await rpc('getMultipleAccounts',
      [batch,{...params,minContextSlot:accounts.context.slot}]));
    if (result.value.length !== batch.length || result.context.slot < accounts.context.slot) throw Error('Incomplete mint batch.');
    for (const [i, account] of result.value.entries()) {
      if (!account || account.owner !== TOKEN_2022 || account.data.parsed?.type !== 'mint') throw Error('Incomplete mainnet mint.');
      const {isInitialized, decimals, supply, extensions = []} = account.data.parsed.info;
      const group = extensions.find(x => x.extension === 'tokenGroupMember')?.state;
      const pointer = extensions.find(x => x.extension === 'metadataPointer')?.state;
      if (isInitialized && decimals === 0 && supply === '1' && group?.group === SGT_GROUP &&
          group.mint === batch[i] && pointer?.metadataAddress === SGT_GROUP) mints.push(batch[i]);
    }
  }
  return {wallet,mints,slot:accounts.context.slot};
}
