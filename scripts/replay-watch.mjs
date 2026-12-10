// Local acceptance replay. Reuse the production HTTP handler with recorded upstream pool data.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createProxy} from '../backend/worker.mjs';

const state = process.argv[2] ?? 'split';
if (!['confirmed','split'].includes(state)) throw Error('Expected confirmed or split');
const records = new Map();
for (const name of ['liwo-old', 'liwo-new']) {
  const sample = JSON.parse(readFileSync(new URL('../app/src/data/evidence/'+name+'.json',import.meta.url)));
  if (name === 'liwo-old' && state === 'split') sample.data.attributes.transactions.h1.buys = 1;
  records.set(sample.data.attributes.address,sample.data);
}
const handler = createProxy({fetchImpl:async raw => {
  const path = new URL(raw).pathname.split('/pools/')[1] ?? '';
  const [address,resource] = path.split('/');
  const pool = records.get(address);
  if (!pool) return new Response(null,{status:404});
  const data = resource === 'trades' ? [] : resource === 'ohlcv' ? {attributes:{ohlcv_list:[]}} : pool;
  return Response.json({data});
}});
createServer(async (req,res)=>{
  const result = await handler(new Request('http://localhost'+req.url,{method:req.method}));
  console.log(new Date().toISOString(),state,req.url,result.status);
  res.writeHead(result.status,Object.fromEntries(result.headers));
  const envelope = await result.json();
  res.end(JSON.stringify({...envelope,source:'local replay / GeckoTerminal'}));
}).listen(18787,'127.0.0.1',()=>console.log('Local LIWO replay listening on port 18787:',state));
