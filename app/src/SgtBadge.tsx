import React, {useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {Buffer} from 'buffer';
import bs58 from 'bs58';
import {transact} from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import {Button, Label, dateTime, s} from './design';
import {makeSgtChallenge, scanSgt, sgtMessage, verifySgtControl} from './sgt';
import {walletIdentity} from './wallet';

type Result = Awaited<ReturnType<typeof scanSgt>> & {checkedAt:string};

export function SgtBadge() {
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  const [result,setResult] = useState<Result|null>(null);
  const running = useRef(false);

  async function check() {
    if (running.current) return;
    running.current = true;
    setBusy(true); setResult(null); setStatus('Approve the badge message in your wallet.');
    let controlled = false;
    try {
      const signer = await transact(async wallet => {
        const session = await wallet.authorize({chain:'solana:mainnet',identity:walletIdentity});
        const account = session.accounts[0]?.address;
        if (!account) throw Error('Missing wallet.');
        const signer = bs58.encode(Buffer.from(account,'base64'));
        const nonce = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16))).toString('hex');
        const challenge = makeSgtChallenge(signer,nonce);
        const [signed] = await wallet.signMessages({addresses:[account],payloads:[sgtMessage(challenge)]});
        if (!signed || !verifySgtControl(challenge,signed)) throw Error('Wallet signature mismatch.');
        return signer;
      });
      controlled = true;
      setStatus('Wallet verified. Reading finalized mainnet accounts…');
      const holdings = await scanSgt(signer);
      setResult({...holdings,checkedAt:new Date().toISOString()});
      setStatus(holdings.mints.length ? 'Verified Seeker holder' : 'Standard wallet · no SGT held');
    } catch {
      setStatus(controlled ? 'Mainnet unavailable · badge unverified' : 'Wallet approval incomplete · badge unverified');
    } finally { running.current = false; setBusy(false); }
  }

  return <View style={s.box}>
    <Label>Optional wallet badge</Label>
    <Text style={s.h2}>Seeker Genesis Token</Text>
    <Text style={s.small}>Sign a wallet message to check Seeker ownership on mainnet.</Text>
    <Button secondary label={busy?'Checking badge…':'Check Seeker badge'} disabled={busy} onPress={()=>void check()}/>
    {!!status && <Text accessibilityLiveRegion="polite" style={s.text}>{status}</Text>}
    {result && <>
      <Text style={s.small}>Verified wallet</Text><Text selectable style={s.mono}>{result.wallet}</Text>
      {result.mints.map(mint=><View key={mint}><Text style={s.small}>SGT mint</Text>
        <Text selectable style={s.mono}>{mint}</Text></View>)}
      <Text style={s.small}>Holdings at slot {result.slot} · {dateTime(result.checkedAt)}</Text>
    </>}
  </View>;
}
