import React,{useState} from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { compare,type PoolCase,type PoolSnapshot } from './data/cases';
import { Button,Label,Source,dateTime,green,ink,muted,rule,s,short,usd } from './design';

function Pool({pool,active}:{pool:PoolSnapshot,active?:boolean}) {
  const count = pool.buys === null || pool.sells === null ? null : pool.buys+pool.sells;
  const share=count ? (pool.buys ?? 0)/count : 0;
  return <View style={{flex:1,minWidth:0,borderTopWidth:3,borderTopColor:active?green:'#AAB8AF',gap:8,paddingTop:10}}>
    <Label>{active?'Incoming pool':'Outgoing pool'}</Label>
    <Text style={{fontSize:18,color:ink,fontWeight:'700'}}>{pool.dex}</Text>
    <Text selectable style={s.mono}>Pool {short(pool.address)}</Text>
    <Text selectable style={s.mono}>Mint {short(pool.mint)}</Text>
    <View style={s.line}/><Text style={s.small}>USD reserve</Text>
    <Text style={{fontSize:22,fontWeight:'700',color:ink,letterSpacing:-.6}}>{usd(pool.reserveUsd)}</Text>
    <Text style={s.small}>Buys / sells · 1h</Text>
    <Text style={s.text}>{pool.buys??'—'}  /  {pool.sells??'—'}</Text>
    <View accessible accessibilityLabel={'Buy and sell proportions'} style={{height:5,borderRadius:3,backgroundColor:count?'#A78D69':rule,overflow:'hidden'}}>
      <View style={{height:'100%',backgroundColor:green,width:`${share*100}%`}}/></View>
    <Text style={s.small}>Volume · 1h</Text><Text style={s.text}>{usd(pool.volumeUsd)}</Text>
  </View>;
}
export function Comparison({item,openSign,refresh,busy,held}:{item:PoolCase,openSign:()=>void,refresh:()=>void,busy:boolean,held:boolean}){
  const [expanded,expand]=useState(false);
  const d=compare(item), blocked=d.kind==='mint-mismatch';
  return <>
    <View style={s.spread}><Label>Pool comparison</Label><Text style={s.mono}>SOLANA</Text></View>
    <View style={{gap:4}}><Text style={s.title}>{item.symbol} handover</Text><Text style={s.small}>Mint  <Text selectable style={s.mono}>{short(item.mint)}</Text></Text></View>
    <View style={{backgroundColor:blocked?'#592F25':d.status==='SPLIT_ACTIVE'?'#514327':ink,borderRadius:13,padding:16,gap:7}}>
      <Text style={{color:blocked?'#F7BE9E':'#DBEBC2',fontSize:12,letterSpacing:1.4,fontWeight:'700'}}>{d.status}</Text>
      <Text style={{color:'#FFF',fontSize:23,fontWeight:'700',letterSpacing:-.65}}>{d.title}</Text>
      <Text style={{color:'#E1EBDF',fontSize:14,lineHeight:20}}>{d.detail}</Text>
    </View>
    <View style={{flexDirection:'row',gap:18}}><Pool pool={item.old}/><Pool pool={item.next} active/></View>
    <Source timestamp={item.capturedAt}/>
    <Button label={held?'Refresh required':!d.signable?'Receipt unavailable':d.status==='CONFIRMED'?'Review handover':'Review hold receipt'} disabled={!d.signable||busy||held} onPress={openSign}/>
    <View style={s.spread}><Pressable accessibilityRole="button" onPress={()=>expand(!expanded)} style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:green,fontWeight:'700'}}>{expanded?'Hide evidence  −':'Inspect evidence  +'}</Text></Pressable>
      <Pressable disabled={busy} accessibilityRole="button" onPress={refresh} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:green,fontWeight:'700'}}>Refresh pair ↻</Text></Pressable></View>
    {expanded&&<View style={s.box}><Label>Observation details</Label><Text style={s.text}>{item.summary}</Text>
      {item.old.graduation?.destination && <View style={{borderColor:green,borderWidth:1,borderRadius:7,padding:10,gap:4}}>
        <Label>CoinGecko · destination pool</Label><Text selectable style={s.mono}>migrated_destination_pool_address</Text>
        <Text selectable style={s.mono}>{item.old.graduation.destination}</Text></View>}
      {item.rpcProof && <><Text style={s.h2}>Mainnet slot {item.rpcProof.slot}</Text><Text style={s.small}>Confirmed transaction includes the incoming pool and mint.</Text>
        <Text style={{color:green}} accessibilityRole="link" onPress={()=>void Linking.openURL('https://explorer.solana.com/tx/'+item.rpcProof!.signature).catch(()=>{})}>Open transaction ↗</Text></>}
      <Text style={s.small}>{item.source}</Text>{[item.old,item.next].map(pool=><View style={{gap:4}} key={pool.address}>
        <Text style={s.h2}>{pool.dex}</Text><Text style={s.small}>Pool</Text><Text selectable style={s.mono}>{pool.address}</Text>
        <Text style={s.small}>Mint</Text><Text selectable style={s.mono}>{pool.mint}</Text>
        <Text style={s.small}>Fetched · {dateTime(pool.dataTimestamp)}</Text>
        <Text style={s.small}>Latest trade · {pool.latestTradeAt?dateTime(pool.latestTradeAt):'Unavailable'} {pool.latestTradeSide??''}</Text>
        <Text style={s.small}>Last closed minute · {pool.lastClosedMinuteAt?dateTime(pool.lastClosedMinuteAt):'Unavailable'}</Text>
      </View>)}<Text accessibilityRole="link" style={{color:muted,textDecorationLine:'underline'}} onPress={()=>void Linking.openURL(item.sourceUrl).catch(()=>{})}>Open public source ↗</Text></View>}
  </>
}
