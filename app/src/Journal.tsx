import React, { useEffect, useState } from 'react';
import { NativeModules, Share, Text, TextInput, View } from 'react-native';
import { Button, Label, Source, dateTime, green, s } from './design';
import { verifyReceipt, type Receipt } from './receipt';
import { copyText, readClipboard } from './native';
import { exportReceipt, importReceipt, invalidTransfer } from './transfer';
import {compare} from './data/cases';
import {supersededBy, type WatchChange} from './watch';

type Props = {
  records: Receipt[]; changes: WatchChange[]; incoming?: string; onSave: (r: Receipt) => Promise<void>;
};
const validityLabel = {current:'Current receipt', expired:'Expired receipt', future:'Check device clock'};

export function Journal({records, changes, incoming, onSave}: Props) {
  const [draft, setDraft] = useState(incoming ?? '');
  const [importing, setImporting] = useState(incoming !== undefined);
  const [result, setResult] = useState<ReturnType<typeof importReceipt> | 'invalid' | null>(null);
  const [opened,setOpened] = useState('');
  const [message,setMessage] = useState('');
  const [checking,setChecking] = useState(false);
  const [,tick] = useState(0);
  useEffect(() => {const timer = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(timer)}, []);
  async function check(source: 'draft'|'paste'|'file' = 'draft') {
    setChecking(true); setMessage(''); setResult(null);
    try {
      const text: string | null = source === 'file' ? await NativeModules.ReceiptFile.open()
        : source === 'paste' ? await readClipboard() : draft;
      if (text === null) return;
      setDraft(text);
      let checked: ReturnType<typeof importReceipt>;
      try { checked = importReceipt(text); }
      catch { setResult('invalid'); return; }
      await onSave(checked.receipt);
      setResult(checked);
    } catch { setMessage('Could not read or save this receipt on the device.'); }
    finally { setChecking(false); }
  }
  async function send(r: Receipt, mode:'copy'|'share') {
    try {
      if (mode === 'copy') {
        await copyText(exportReceipt(r)); setMessage('Compact receipt copied.');
      } else {
        await Share.share({title:'PoolHandover receipt',message:exportReceipt(r,'json')});
      }
    } catch { setMessage('Receipt export could not be completed.'); }
  }
  return <>
    <Label>Offline handover</Label><Text style={s.title}>Shift journal</Text>
    <Text style={s.small}>{records.length} saved {records.length===1?'receipt':'receipts'} · Ed25519</Text>
    <Button secondary label={importing?'Close import':'Import receipt'} onPress={() => {setImporting(!importing); setMessage('');setResult(null)}}/>
    {importing && <View style={s.box}><Label>Receiving operator</Label>
      {result === 'invalid' && <View accessibilityLiveRegion="polite" style={{padding:12,backgroundColor:'#FBE5DC',borderRadius:7}}>
        <Text style={{...s.text,color:'#853927',fontWeight:'700'}}>{invalidTransfer}</Text><Text style={s.small}>Import rejected. Journal unchanged.</Text>
      </View>}
      {result && result !== 'invalid' && <View accessibilityLiveRegion="polite" style={{padding:12,backgroundColor:'#E2F1E2',borderRadius:7,gap:4}}>
        <Text style={{...s.small,color:green,fontWeight:'700'}}>VERIFIED HANDOVER FROM</Text>
        <Text style={s.mono} selectable>{result.receipt.payload.signer}</Text>
        <Text style={s.text}>{result.receipt.snapshot.symbol} · {result.receipt.payload.observation}</Text>
        <Text style={s.small}>{supersededBy(result.receipt.snapshot,compare(result.receipt.snapshot).status,changes) ?
          'Superseded' : validityLabel[verifyReceipt(result.receipt) as keyof typeof validityLabel]} · checked on this device</Text>
      </View>}
      <TextInput accessibilityLabel="Portable receipt" multiline autoCorrect={false} autoCapitalize="none"
        maxLength={96000} placeholder="Paste compact receipt or exported JSON" value={draft}
        style={[s.field,{height:64,fontFamily:'monospace',fontSize:12,textAlignVertical:'top'}]}
        onChangeText={value => {setDraft(value);setResult(null);setMessage('')}}/>
      <Button label="Verify receipt" disabled={!draft || checking} onPress={() => void check()}/>
      <Button secondary label="Open receipt file" disabled={checking} onPress={() => void check('file')}/>
      <Button secondary label="Paste & verify" disabled={checking} onPress={() => void check('paste')}/>
    </View>}
    {!!message && <Text accessibilityLiveRegion="polite" style={s.small}>{message}</Text>}
    {records.length===0 && !importing && <View style={s.box}><Text style={s.h2}>No signed handovers yet</Text>
      <Text style={s.text}>Sign a pool observation or import a colleague’s receipt.</Text></View>}
    {records.map((r,i) => {
      const state = verifyReceipt(r);
      if (state === 'invalid') return <View key={i} style={s.box}><Label>{invalidTransfer}</Label></View>;
      const id = r.signature;
      const change = supersededBy(r.snapshot,compare(r.snapshot).status,changes);
      return <View key={id} style={s.box}><Label>{change?'Superseded':validityLabel[state]} · signature verified</Label>
        <Text style={s.h2}>{r.snapshot.symbol} handover</Text><Text style={s.text}>{r.payload.observation}</Text>
        {change && <Text style={s.text}>{change.to==='SPLIT_ACTIVE' && change.from==='CONFIRMED'?'Old pool resumed trading · ':''}
          {change.from} → {change.to}{'\n'}{dateTime(new Date(change.at).toISOString())}</Text>}
        <Text style={s.small}>Signed · {dateTime(r.payload.issuedAt)}{'\n'}Expires · {dateTime(r.payload.expiresAt)}</Text>
        <Button label="Copy compact receipt" onPress={() => void send(r,'copy')}/>
        <Button secondary label="Share JSON" onPress={() => void send(r,'share')}/>
        <Button secondary label={opened===id?'Close receipt':'Inspect signed receipt'} onPress={() => setOpened(opened===id?'':id)}/>
        {opened===id && <><Text style={s.small}>Signer</Text><Text selectable style={s.mono}>{r.payload.signer}</Text>
          <Text style={s.small}>Outgoing pool</Text><Text selectable style={s.mono}>{r.payload.oldPool}</Text>
          <Text style={s.small}>Incoming pool</Text><Text selectable style={s.mono}>{r.payload.nextPool}</Text>
          <Text style={s.small}>Evidence · SHA-512</Text><Text selectable style={s.mono}>{r.payload.snapshotSha512}</Text>
          <Source timestamp={r.snapshot.capturedAt}/><Text style={s.small}>Portable JSON</Text>
          <Text selectable style={s.mono}>{exportReceipt(r,'json')}</Text></>}
      </View>;
    })}
    {records.length>0 && <Button secondary label="Verify again offline" onPress={() =>
      setMessage(records.filter(r=>verifyReceipt(r)!=='invalid').length+' of '+records.length+' signatures verified on this device.')}/>}
  </>;
}
