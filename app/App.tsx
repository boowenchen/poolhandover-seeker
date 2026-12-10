import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, DeviceEventEmitter, Linking, PermissionsAndroid, Platform, Pressable, ScrollView, StatusBar, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cases, compare, loadPair, refreshCase, type PoolCase } from './src/data/cases';
import { Comparison } from './src/Comparison';
import { Journal } from './src/Journal';
import { PairPicker } from './src/PairPicker';
import { SgtBadge } from './src/SgtBadge';
import { Button, Label, Source, dateTime, green, ink, muted, paper, rule, s, short } from './src/design';
import { backendOrigin, matchSnapshot, sharedInput, type PairInput } from './src/inbound';
import { checkWatchedPair, requestPinWidget, syncWidget, watchBackendNetwork, watchHistory } from './src/native';
import { supersededBy, type WatchChange } from './src/watch';
import { digest, validSnapshot, type Receipt } from './src/receipt';
import { requestReceipt } from './src/wallet';

const screens = ['Compare','Sign','Journal','Cases'] as const;
type Screen = typeof screens[number];
const journalKey='poolhandover.receipts.v1', watchKey='poolhandover.watch.v1', proxyKey='poolhandover.proxy.v1';
function buildOrigin() {
  try { return backendOrigin(process.env.EXPO_PUBLIC_API_URL ?? ''); } catch { return ''; }
}
function Notebook() {
  const [screen,setScreen] = useState<Screen>('Compare');
  const [item,setItem] = useState<PoolCase>(cases[0]);
  const [records,setRecords] = useState<Receipt[]>([]);
  const [changes,setChanges] = useState<WatchChange[]>([]);
  const journal = useRef<Receipt[]>([]);
  const [ready,setReady] = useState(false);
  const [proxy,setProxy] = useState(buildOrigin), [draft,setDraft] = useState(buildOrigin);
  const [busy,setBusy] = useState(false), [notice,note] = useState('');
  const [live,setLive] = useState(false), [held,setHeld] = useState(false);
  const [editing,edit] = useState(false);
  const [sharedPair,setSharedPair] = useState<PairInput|null>(null);
  const [incoming,setIncoming] = useState<{text:string; event:number}>();
  const [link,setLink] = useState<{url:string; event:number}>();
  const sequence = useRef(0), lock = useRef(false);
  const view = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const show = useCallback((to:Screen) => {
    setScreen(to); view.current?.scrollTo({y:0,animated:false});
  }, []);
  const nav = useCallback((to:Screen) => {
    if (lock.current) return;
    note(''); show(to);
  }, [show]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const history = await watchHistory();
        const rows = Object.fromEntries(await AsyncStorage.multiGet([journalKey,watchKey,proxyKey]));
        if (!active) return;
        setChanges(history);
        if (rows[journalKey]) {
          const list = JSON.parse(rows[journalKey]);
          if (!Array.isArray(list)) throw Error('Journal unavailable');
          journal.current = list; setRecords(list);
        }
        if (rows[proxyKey]) {
          // Old installations may have explicitly saved a development-only server.
          try {const origin=backendOrigin(rows[proxyKey]); setProxy(origin); setDraft(origin)} catch {}
        }
        if (rows[watchKey]) {
          const saved = JSON.parse(rows[watchKey]);
          const snapshot = saved?.snapshot ?? saved;
          if (validSnapshot(snapshot)) {setItem(snapshot);setHeld(saved?.held === true)}
        }
        setReady(true);
      } catch { if(active) note('Local storage could not be opened. The archived cases are available.'); }
    })();
    return () => {active=false};
  }, []);
  useEffect(() => {
    let active = true;
    const refresh = () => {void watchHistory().then(rows=>{if(active) setChanges(rows)}).catch(()=>{})};
    const changed=DeviceEventEmitter.addListener('PoolHandoverWatchChanged',refresh);
    const foreground=AppState.addEventListener('change',state=>{if(state==='active') refresh()});
    return () => {active=false;changed.remove();foreground.remove()};
  }, []);
  useEffect(() => {
    let active = true, warm = false;
    const receive = (url:string) => setLink({url,event:++sequence.current});
    const subscription = Linking.addEventListener('url', ({url}) => {warm=true;receive(url)});
    void Linking.getInitialURL().then(url => {if(active && !warm && url) receive(url)}).catch(()=>{});
    return () => {active=false;subscription.remove()};
  }, []);
  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lock.current) return true;
      if (screen === 'Compare' && sharedPair) {setSharedPair(null); note(''); return true; }
      if (screen === 'Compare') return false;
      nav('Compare'); return true;
    }); return () => h.remove();
  }, [screen, nav, sharedPair]);
  useEffect(() => {
    if (!ready) return;
    const name = (p:PoolCase['old']) => p.dex+' · '+p.name+' · '+short(p.address);
    void syncWidget(name(item.old),name(item.next),compare(item).status,item.capturedAt,item.old.address,item.next.address,item.mint,proxy)
      .catch(() => note('The home-screen widget could not be updated.'));
  }, [item,ready,proxy]);
  useEffect(() => {
    if (!live) return;
    let active=true;
    const lost=() => {if(active) setLive(false)};
    const sub=DeviceEventEmitter.addListener('PoolHandoverNetworkLost',lost);
    void watchBackendNetwork(true).then(connected=>{if(!connected) lost()}).catch(lost);
    return () => {active=false;sub.remove();void watchBackendNetwork(false).catch(()=>{})};
  }, [live]);

  async function run(work:()=>Promise<void>, wallet=false) {
    if (lock.current) return;
    lock.current=true; setBusy(true); note('');
    try { await work(); }
    catch(e) { note(wallet ? 'No receipt saved. The wallet declined, closed, or returned an unverifiable signature.' :
      (e instanceof Error ? e.message : 'Could not complete this request.')); }
    finally {lock.current=false;setBusy(false)}
  }
  async function select(current:PoolCase, fresh=false, hold=false) {
    if (ready) await AsyncStorage.setItem(watchKey, JSON.stringify({snapshot:current,held:hold}));
    setItem(current);setSharedPair(null);setLive(fresh);setHeld(hold);show('Compare');
  }
  async function saveReceipt(r:Receipt) {
    if (journal.current.some(row => row?.signature === r.signature)) return;
    const list = [r,...journal.current];
    await AsyncStorage.setItem(journalKey,JSON.stringify(list));
    journal.current=list;setRecords(list);
  }
  useEffect(() => {
    if (!ready || !link || busy) return;
    setLink(undefined);
    void run(async () => {
      const url=new URL(link.url);
      if (url.protocol!=='poolhandover:') return;
      let input:PairInput;
      if (url.hostname === 'journal') {setIncoming(undefined);show('Journal');return}
      if (url.hostname === 'watch') {
        input=sharedInput([url.searchParams.get('old'),url.searchParams.get('next')].join(' '));
      } else if (url.hostname === 'share') {
        const text=url.searchParams.get('text') ?? '';
        if (text.startsWith('PH1.') || text.startsWith('{')) {
          setIncoming({text,event:link.event});show('Journal');return;
        }
        show('Compare');
        try {input=sharedInput(text)} catch(e) {setSharedPair({mint:'',old:'',next:''});throw e}
      } else return;
      const known=matchSnapshot(input,[item,...cases]);
      if (known) {
        await select(known, known===item && live, known===item && held);
        if(url.hostname==='share') note('Opened from Android share.');
      } else {
        setSharedPair(input);show('Compare');
        if (input.old && input.next) {
          try {await select(await loadPair(input.mint,input.old,input.next,proxy),true)}
          catch {note('Shared addresses filled. Market data is unavailable. Try Compare pair again when connected.')}
        }
      }
    });
  }, [link,ready,busy]);

  const decision = compare(item);
  const replaced = supersededBy(item,decision.status,changes);
  const custom = (mint:string, old:string, next:string) => void run(async () => select(await loadPair(mint,old,next,proxy),true));
  const signable = ready && !held && !replaced && !sharedPair && decision.signable;
  async function allowNotifications() {
    if (Platform.OS !== 'android' || Number(Platform.Version)<33) return true;
    const permission=PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    return await PermissionsAndroid.check(permission) || await PermissionsAndroid.request(permission)===PermissionsAndroid.RESULTS.GRANTED;
  }
  return <SafeAreaView style={{flex:1,backgroundColor:paper}}>
    <StatusBar barStyle="dark-content"/>
    <View style={{...s.spread,borderBottomWidth:1,borderColor:rule,paddingHorizontal:18,minHeight:54}}>
      <View style={s.row}><View style={{backgroundColor:ink,width:28,height:28,borderRadius:6,justifyContent:'center',gap:3,paddingHorizontal:6}}>
        <View style={{backgroundColor:'#A6DEC2',width:11,height:3}}/><View style={{backgroundColor:'white',width:15,height:3}}/></View>
        <Text style={{fontSize:19,fontWeight:'700',letterSpacing:-.7,color:ink}}>PoolHandover</Text></View>
      <Text style={{fontSize:12,color:live && screen!=='Journal'?green:muted,fontWeight:'700'}}>{live && screen!=='Journal'?'Live Backend':'Offline Snapshot'}</Text>
    </View>
    <ScrollView ref={view} keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
      {!!notice && <View accessibilityLiveRegion="polite" style={{...s.box,backgroundColor:'#F4EBD7'}}><Text style={s.text}>{notice}</Text></View>}
      {replaced && (screen==='Compare'||screen==='Sign') && !sharedPair && <View style={s.box}>
        <Label>Watch changed · {replaced.to}</Label><Text style={s.text}>Refresh the pair to review the latest observation.</Text>
      </View>}
      {screen==='Compare' && (sharedPair ?
        <><Label>Android share</Label><Text style={s.title}>Compare shared pools</Text>
          <PairPicker key={JSON.stringify(sharedPair)} initial={sharedPair} proxy={proxy} busy={busy} onLoad={custom}/>
          <Button secondary label="Return to watched pair" onPress={()=>{setSharedPair(null);note('')}}/></> :
        <Comparison key={item.id} item={item} busy={busy} held={held || !!replaced} openSign={()=>nav('Sign')}
          refresh={()=>void run(async()=>{
            try {
              await select(await refreshCase(item,proxy),true);
              note('Pair refreshed · '+(proxy?'Worker / ':'')+(!proxy?'GeckoTerminal':new URL(proxy).host));
            } catch {
              setLive(false);setHeld(true);
              if (ready) await AsyncStorage.setItem(watchKey, JSON.stringify({snapshot:item,held:true}));
              view.current?.scrollTo({y:0,animated:false});
              note('Refresh unavailable. Last observation retained. Retry online or open an archived case.');
            }
          })}/>)}
      {screen==='Sign' && <>
        <Label>Devnet wallet · off-chain</Label><Text style={s.title}>{decision.status==='SPLIT_ACTIVE'||decision.status==='AMBIGUOUS'?'Hold receipt':'Handover receipt'}</Text>
        <Text style={s.text}>Sign this observation for the next shift. The receipt is current for 30 minutes from signing.</Text>
        <View style={s.box}><Label>{item.symbol} · {decision.status}</Label>
          <Text style={s.small}>Token mint</Text><Text selectable style={s.mono}>{item.mint}</Text>
          {[item.old,item.next].map((p,i)=><View key={p.address} style={{gap:2}}><Text style={s.small}>{i?'Incoming pool':'Outgoing pool'} · {p.dex}</Text><Text selectable style={s.mono}>{p.address}</Text></View>)}
          <View style={s.line}/><Text style={s.small}>Snapshot fingerprint · SHA-512</Text><Text numberOfLines={2} selectable style={s.mono}>{digest(item)}</Text>
          <Source timestamp={item.capturedAt}/>
        </View><Button disabled={busy||!signable} label={busy?'Waiting for wallet…':signable?'Connect wallet & sign':'Receipt unavailable'} onPress={()=>void run(async()=>{
          if (!signable) return;
          if (supersededBy(item,decision.status,await watchHistory())) {note('Watch changed. Refresh the pair before signing.');return}
          const r=await requestReceipt(item);await saveReceipt(r);setIncoming(undefined);show('Journal');note('Signature verified and receipt saved.');
          await allowNotifications();
        },true)}/>
        <Text style={s.small}>{signable?'Your wallet approves one message. No funds are needed.':held?'Refresh the watched pair to resume.':decision.detail}</Text>
      </>}
      {screen==='Journal' && <Journal key={incoming?.event ?? 0} incoming={incoming?.text} records={records} changes={changes} onSave={saveReceipt}/>}
      {screen==='Cases' && <>
        <Label>Reference library</Label><Text style={s.title}>Cases & tracking</Text>
        {cases.map(c=><Pressable key={c.id} disabled={busy} accessibilityRole="button" accessibilityLabel={'Open '+c.title} style={s.box} onPress={()=>void run(()=>select(c))}>
          <Label>{compare(c).status}</Label><Text style={s.h2}>{c.title}</Text><Text style={s.text}>{c.summary}</Text>
          <Text style={s.small}>{dateTime(c.capturedAt)} · Powered by CoinGecko</Text>
        </Pressable>)}
        <Button secondary label="Add home-screen widget" onPress={()=>void run(async()=>{
          const requested=await requestPinWidget();
          note(requested?'Confirm the widget on your home screen.':'Open the home-screen widget picker and choose PoolHandover.');view.current?.scrollTo({y:0,animated:false});
        })}/>
        <Button secondary label="Check watched pair now" disabled={busy} onPress={()=>void run(async()=>{
          const alerts=await allowNotifications();
          await checkWatchedPair();
          note(alerts?'Background check queued.':'Background check queued. Notifications are off in Android.');
          view.current?.scrollTo({y:0,animated:false});
        })}/>
        <Button secondary label={editing?'Close tracker':'Track a pool pair'} onPress={()=>edit(!editing)}/>
        {editing && <PairPicker proxy={proxy} busy={busy} onLoad={custom}/>}
        <SgtBadge/>
        <View style={s.box}><Label>Market data backend</Label><Text style={s.small}>HTTPS Worker origin</Text>
          <TextInput accessibilityLabel="HTTPS Worker origin" autoCapitalize="none" autoCorrect={false} value={draft} onChangeText={setDraft}
            placeholder="https://your-worker.workers.dev" style={s.field}/>
          <Button secondary label="Save server" disabled={busy} onPress={()=>void run(async()=>{
            const u=backendOrigin(draft);await AsyncStorage.setItem(proxyKey,u);setProxy(u);setDraft(u);setLive(false);
            note(u?'HTTPS Worker saved.':'Public market data selected.');view.current?.scrollTo({y:0,animated:false});
          })}/>
          <Text style={s.small}>The watched pair refreshes every 15 minutes when Android permits. A blank origin uses public GeckoTerminal.</Text>
        </View>
      </>}
    </ScrollView>
    <View style={{flexDirection:'row',borderTopWidth:1,borderColor:rule,paddingHorizontal:8,backgroundColor:'#FCFCF7'}}>
      {screens.map(t=><Pressable accessibilityRole="tab" accessibilityState={{selected:screen===t}} key={t} disabled={busy} onPress={()=>nav(t)}
        style={{flex:1,alignItems:'center',justifyContent:'center',minHeight:52,gap:4}}>
        <View style={{width:22,height:3,borderRadius:2,backgroundColor:t===screen?green:'transparent'}}/>
        <Text style={{fontWeight:t===screen?'700':'500',color:t===screen?green:muted,fontSize:14}}>{t}</Text>
      </Pressable>)}
    </View>
  </SafeAreaView>;
}
export default function App(){return <SafeAreaProvider><Notebook/></SafeAreaProvider>}
