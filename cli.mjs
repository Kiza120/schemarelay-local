#!/usr/bin/env node
import {open} from 'node:fs/promises';
import {inspect, selectProvider, gate, LIMITS, PROFILES} from './core.mjs';
const usage='Usage: node cli.mjs schema.json [--provider all|openai|openai-ft|claude|gemini] [--gate|--gate-all]';
let file, provider='all', mode=null;
try {
  const args=process.argv.slice(2);
  if(args.length===1 && args[0]==='--help'){console.log(usage);process.exit(0);}
  for(let i=0;i<args.length;i++){
    const a=args[i];
    if(a==='--provider'){provider=args[++i];if(!['all',...PROFILES.map(p=>p.id)].includes(provider))throw Error('Unknown provider.');}
    else if(a==='--gate'||a==='--gate-all'){if(mode)throw Error('Choose a single gate.');mode=a==='--gate'?'strict':'all';}
    else if(!file&&!a.startsWith('--'))file=a;
    else throw Error('Unexpected argument.');
  }
  if(!file)throw Error('Missing input path.');
  const f=await open(file,'r');
  let input;
  try{
    const stat=await f.stat();
    if(!stat.isFile()||stat.size>LIMITS.bytes)throw Error('Input must be a regular file no larger than 256 KiB.');
    const buf=Buffer.alloc(LIMITS.bytes+1);
    let offset=0;
    while(offset<buf.length){
      const {bytesRead}=await f.read(buf,offset,buf.length-offset,offset);
      if(!bytesRead)break;offset+=bytesRead;
    }
    if(offset>LIMITS.bytes)throw Error('Input exceeds 256 KiB.');
    input=new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,offset));
  }finally{await f.close();}
  const report=selectProvider(inspect(input),provider);
  console.log(JSON.stringify(report,null,2));
  if(mode&&!gate(report,mode))process.exitCode=2;
}catch(e){console.error('SchemaRelay: '+e.message+'\n'+usage);process.exitCode=1;}
