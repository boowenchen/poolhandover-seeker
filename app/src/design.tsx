import React from 'react';
import { Pressable, StyleSheet, Text, View, Linking } from 'react-native';

export const ink = '#172D2B', paper = '#F6F5EF', green = '#24644F', muted = '#516760', rule = '#CDD5CC';
export const s = StyleSheet.create({
  scroll:{paddingHorizontal:20,paddingTop:19,paddingBottom:30,gap:15}, row:{flexDirection:'row',alignItems:'center',gap:9},
  spread:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  eyebrow:{color:muted,fontSize:11,fontWeight:'700',letterSpacing:1.25,textTransform:'uppercase'},
  title:{fontSize:32,lineHeight:37,fontWeight:'700',color:ink,letterSpacing:-1.05},
  h2:{fontSize:20,fontWeight:'700',color:ink,letterSpacing:-0.5}, text:{fontSize:15,lineHeight:21,color:ink},
  small:{fontSize:13,lineHeight:18,color:muted}, mono:{fontFamily:'monospace',fontSize:12,color:ink},
  box:{borderWidth:1,borderColor:rule,borderRadius:12,padding:15,gap:8,backgroundColor:'#FDFDF8'},
  line:{height:1,backgroundColor:rule}, field:{borderRadius:8,borderWidth:1,borderColor:rule,color:ink,padding:11,backgroundColor:'#FFF',fontSize:14},
});
export function Label({children}:{children: React.ReactNode}) {return <Text style={s.eyebrow}>{children}</Text>}
export function Button({label,onPress,secondary,disabled}:{label:string,onPress:()=>void,secondary?:boolean,disabled?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityState={{disabled:!!disabled}} disabled={disabled}
    onPress={onPress} style={({pressed})=>({minHeight:46,justifyContent:'center',alignItems:'center',borderRadius:9,
      paddingHorizontal:14,borderColor:secondary?rule:green,borderWidth:1,backgroundColor:secondary?paper:green,
      opacity:disabled?0.5:pressed?0.75:1})}>
    <Text style={{fontWeight:'700',fontSize:15,color:secondary?ink:'#FFF'}}>{label}</Text></Pressable>;
}
export function Source({timestamp}:{timestamp:string}){
  return <View style={{gap:2}}><Text style={s.small}>Snapshot · {dateTime(timestamp)}</Text>
    <Text accessibilityRole="link" onPress={()=>void Linking.openURL('https://www.coingecko.com/en/api').catch(()=>{})} style={{fontSize:12,color:green,textDecorationLine:'underline'}}>Powered by CoinGecko</Text></View>;
}
export function dateTime(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?date.toISOString().slice(0,19).replace('T',' ')+' UTC':'Unavailable'}
export function short(value:string){return value.length>15?value.slice(0,6)+'…'+value.slice(-5):value}
export function usd(value:number|null){if(value===null)return '—';return '$'+value.toLocaleString('en-US',{maximumFractionDigits:value<10?2:0})}

