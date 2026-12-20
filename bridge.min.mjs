import{readFileSync}from'node:fs';
const C=process.env.CODEBUDDY_MCP_CONFIG;
if(!C){process.stderr.write('[wb-bridge] CODEBUDDY_MCP_CONFIG unset; start Orca from a WorkBuddy terminal\n');process.exit(1)}
let S={};try{S=JSON.parse(C).mcpServers||{}}catch(e){process.stderr.write('[wb-bridge] bad config: '+e+'\n');process.exit(1)}
const E=S['connector-proxy']||Object.values(S).find(x=>x&&x.type==='http'&&typeof x.url==='string');
if(!E||typeof E.url!=='string'){process.stderr.write('[wb-bridge] no http gateway\n');process.exit(1)}
const H={'content-type':'application/json','accept':'application/json, text/event-stream',...Object.fromEntries(Object.entries(E.headers||{}).filter(([k,v])=>typeof v==='string'))};
async function F(b){const r=await fetch(E.url,{method:'POST',headers:H,body:JSON.stringify(b)});const t=await r.text();const a=[];for(const l of t.split(/\r?\n/)){const s=l.trim();if(s.startsWith('data:'))a.push(s.slice(5).trim());else if(s.startsWith('{'))a.push(s)}const p=a.join('\n');try{return JSON.stringify(JSON.parse(p))}catch{return p.replace(/\r?\n/g,' ')}}
let buf='',pending=0,ended=false;
const done=()=>{if(ended&&!pending)process.exit(0)};
async function handle(line){let q;try{q=JSON.parse(line)}catch{return}if(!q||typeof q!=='object'||!('id'in q))return;pending++;try{const o=await F(q);if(o)process.stdout.write(o+'\n')}catch(e){const id=q&&typeof q==='object'?q.id??null:null;process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32000,message:String(e)}})+'\n')}finally{pending--;done()}}
process.stdin.setEncoding('utf8');
process.stdin.on('data',c=>{buf+=c;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(l)void handle(l)}});
process.stdin.on('end',()=>{ended=true;done()});
