import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Label, Source, green, ink, rule, s, short } from './design';
import { findPoolsByMint, validAddress, type PoolIndex } from './data/cases';
import type { PairInput } from './inbound';

interface Props {
  proxy: string;
  busy: boolean;
  initial?: PairInput;
  onLoad: (mint: string, oldPool: string, nextPool: string) => void;
}

function AddressField({label,value,change,disabled}: {
  label: string; value: string; change: (value:string) => void; disabled: boolean;
}) {
  return <View style={{gap: 4}}>
    <Text style={s.small}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!disabled}
      autoCorrect={false} autoCapitalize="none" spellCheck={false}
      style={[s.field, {fontFamily:'monospace'}]}/>
  </View>;
}

function SelectSide({label,onPress,active,disabled,target}:{
  label:string; onPress:()=>void; active:boolean; disabled:boolean; target:string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ' ' + target}
    accessibilityState={{selected:active, disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({minHeight:44,paddingHorizontal:10,justifyContent:'center',
      borderRadius:7,borderWidth:1,borderColor:active?green:rule,opacity:disabled||pressed?0.6:1,
      backgroundColor:active?'#E7F1E8':'transparent'})}>
    <Text style={{fontSize:13,color:active?green:ink,fontWeight:'600'}}>{label}</Text>
  </Pressable>;
}

export function PairPicker({proxy,busy,onLoad,initial}:Props) {
  const [mint,setMint] = useState(initial?.mint ?? '');
  const [outgoing,setOutgoing] = useState(initial?.old ?? '');
  const [incoming,setIncoming] = useState(initial?.next ?? '');
  const [index,setIndex] = useState<PoolIndex|null>(null);
  const [searching,setSearching] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const [error,setError] = useState('');
  const searchId = useRef(0);
  useEffect(()=>{
    searchId.current++;
    setIndex(null); setSearching(false); setError('');
    if (initial?.mint && !initial.old) void search(initial.mint);
    return ()=>{ searchId.current++ };
  },[proxy]);

  function editMint(text: string) {
    searchId.current++;
    setMint(text); setOutgoing(''); setIncoming(''); setIndex(null);
    setSearching(false); setExpanded(false); setError('');
  }

  async function search(target = mint.trim()) {
    const current = ++searchId.current;
    setSearching(true); setIndex(null); setExpanded(false); setError('');
    try {
      const result = await findPoolsByMint(target,proxy);
      if (current === searchId.current) setIndex(result);
    } catch (err) {
      if (current === searchId.current) setError(err instanceof Error ? err.message : 'Pool lookup failed.');
    } finally {
      if (current === searchId.current) setSearching(false);
    }
  }

  const distinct = outgoing.trim() !== incoming.trim();
  const ready = (!mint.trim() || validAddress(mint.trim())) && [outgoing,incoming].every(x=>validAddress(x.trim())) && distinct;
  return <View style={s.box}>
    <Label>Custom comparison</Label>
    <AddressField label="Expected token mint" value={mint} change={editMint} disabled={busy}/>
    <Button secondary label={searching?'Finding pools…':'Find pools for mint'}
      onPress={()=>void search()} disabled={busy||searching||!validAddress(mint.trim())}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={s.small}>{error}</Text>}
    {index && <View style={{gap:9}}>
      <Text accessibilityLiveRegion="polite" style={s.small}>{index.pools.length ? 'Ranked pools · ' + index.pools.length : 'No indexed pools for this mint. You can enter addresses below.'}</Text>
      {(expanded ? index.pools : index.pools.slice(0,3)).map(p=><View key={p.address}
        style={{borderBottomWidth:1,borderColor:rule,paddingBottom:9,gap:5}}>
        <Text style={{fontSize:15,color:ink,fontWeight:'600'}}>{p.name}</Text>
        <Text selectable style={s.small}>{p.dex} · {short(p.address)}</Text>
        <View style={s.row}>
          <SelectSide label="Outgoing" target={p.address} active={outgoing===p.address}
            disabled={busy||incoming===p.address} onPress={()=>setOutgoing(p.address)}/>
          <SelectSide label="Incoming" target={p.address} active={incoming===p.address}
            disabled={busy||outgoing===p.address} onPress={()=>setIncoming(p.address)}/>
        </View>
      </View>)}
      {index.pools.length>3 && <Button secondary label={expanded?'Show fewer pools':'Show all '+index.pools.length+' pools'}
        onPress={()=>setExpanded(!expanded)}/>}
      <Source timestamp={index.dataTimestamp}/>
    </View>}
    <AddressField label="Outgoing pool address" value={outgoing} change={setOutgoing} disabled={busy}/>
    <AddressField label="Incoming pool address" value={incoming} change={setIncoming} disabled={busy}/>
    {!!outgoing.trim() && !distinct && <Text style={s.small}>Choose two different pools.</Text>}
    <Button label={busy?'Loading pools…':'Compare pair'} disabled={!ready||busy}
      onPress={()=>onLoad(mint.trim(),outgoing.trim(),incoming.trim())}/>
  </View>;
}
