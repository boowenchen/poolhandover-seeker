import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { transact } from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import type { PoolCase } from './data/cases';
import { makePayload, messageBytes, signedReceipt } from './receipt';

export const walletIdentity = {name:'PoolHandover', uri:'https://sidecoo.com/poolhandover/', icon:'favicon.ico'};

export function requestReceipt(snapshot: PoolCase) {
  return transact(async wallet => {
    const session = await wallet.authorize({
      chain: 'solana:devnet', identity: walletIdentity,
    });
    const address = session.accounts[0]?.address;
    if (!address) throw Error('No account authorized');
    const publicKey = bs58.encode(Buffer.from(address, 'base64'));
    const payload = makePayload(snapshot, publicKey);
    const [signed] = await wallet.signMessages({addresses: [address], payloads: [messageBytes(payload)]});
    return signedReceipt(snapshot, payload, signed);
  });
}
