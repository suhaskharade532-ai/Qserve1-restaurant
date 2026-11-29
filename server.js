// Smart QR Ordering - zero dependency. Run: node server.js
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000,KEY=process.env.STAFF_KEY||'staff123',OWNER=process.env.OWNER_KEY||'owner123',UPI=process.env.UPI_ID||'';
const DB=path.join(__dirname,'data.json'),menu=JSON.parse(fs.readFileSync(path.join(__dirname,'menu.json')));
let db={orders:[],calls:[],next:1};const clients=new Set();
// Storage: Supabase (if SUPABASE_URL + SUPABASE_KEY set) else local data.json
const SBU=(process.env.SUPABASE_URL||'').replace(/\/$/,''),SBK=process.env.SUPABASE_KEY||'',SB=!!(SBU&&SBK);
const sbH=()=>{const h={apikey:SBK,'Content-Type':'application/json'};if(SBK.startsWith('eyJ'))h.Authorization='Bearer '+SBK;return h};
async function load(){
 if(!SB){try{db=JSON.parse(fs.readFileSync(DB))}catch{}return console.log('Storage: local file (data is lost on Render restart)')}
 try{const r=await fetch(SBU+'/rest/v1/kv?key=eq.db&select=value',{headers:sbH()});const j=await r.json();
  if(Array.isArray(j)){if(j[0])db=j[0].value;console.log('Storage: Supabase OK, orders loaded: '+db.orders.length)}else console.log('Storage: Supabase ERROR',JSON.stringify(j))}
 catch(e){console.log('Storage: Supabase load failed',e.message)}}
let timer=null,dirty=false;
async function flush(){timer=null;if(!dirty)return;dirty=false;
 try{const r=await fetch(SBU+'/rest/v1/kv?on_conflict=key',{method:'POST',headers:{...sbH(),Prefer:'resolution=merge-duplicates'},body:JSON.stringify({key:'db',value:db})});
  if(!r.ok){console.log('Save failed',r.status,await r.text());dirty=true;timer=setTimeout(flush,5000)}}
 catch(e){console.log('Save failed',e.message);dirty=true;timer=setTimeout(flush,5000)}}
const save=()=>{if(!SB){try{fs.writeFileSync(DB,JSON.stringify(db))}catch{}return}dirty=true;if(!timer)timer=setTimeout(flush,500)};
process.on('SIGTERM',async()=>{if(SB)await flush();process.exit(0)});
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json'});r.end(JSON.stringify(o))};
const body=q=>new Promise(r=>{let d='';q.on('data',c=>{d+=c;if(d.length>1e5)q.destroy()});q.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})});
const view=()=>({orders:db.orders.filter(o=>!['served','cancelled'].includes(o.status)),calls:db.calls.filter(c=>!c.done)});
const push=()=>{save();const m='data: '+JSON.stringify(view())+'\n\n';clients.forEach(c=>c.write(m))};
const page=(r,f)=>{const a=path.join(__dirname,'public',f),b=path.join(__dirname,f);r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(fs.readFileSync(fs.existsSync(a)?a:b))};
const recent={};const limited=t=>{const n=Date.now();if(recent[t]&&n-recent[t]<5000)return true;recent[t]=n;return false};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),p=u.pathname,k=u.searchParams.get('key');
 if(p==='/')return page(res,'customer.html');
 if(p==='/staff')return page(res,'staff.html');
 if(p==='/combo')return page(res,'combo.html');
 if(p==='/kitchen')return page(res,'kitchen.html');
 if(p==='/owner')return page(res,'owner.html');
 if(p==='/api/menu')return send(res,200,{...menu,upi:UPI||menu.upi||''});
 if(p==='/api/order'&&req.method==='POST'){
  const b=await body(req),table=parseInt(b.table);
  const items=(b.items||[]).map(i=>{const m=menu.items.find(x=>x.id===i.id),q=i.qty|0;return m&&q>0?{name:m.name,price:m.price,qty:Math.min(q,20)}:null}).filter(Boolean);
  if(!items.length||!(table>0))return send(res,400,{error:'invalid order'});
  if(limited('o'+table))return send(res,429,{error:'wait a few seconds'});
  const o={id:db.next++,table,items,total:items.reduce((s,i)=>s+i.price*i.qty,0),note:String(b.note||'').slice(0,200),paid:false,claimed:false,status:'placed',time:Date.now()};
  db.orders.push(o);push();return send(res,200,o);
 }
 if(p==='/api/claim'&&req.method==='POST'){const b=await body(req),o=db.orders.find(x=>x.id===b.id);if(!o)return send(res,404,{});if(!o.paid)o.claimed=true;push();return send(res,200,{ok:1})}
 if(p==='/api/mine'){const ids=(u.searchParams.get('ids')||'').split(',').map(Number);
  return send(res,200,db.orders.filter(o=>ids.includes(o.id)).map(({id,items,total,paid,claimed,status})=>({id,items,total,paid,claimed,status})))}
 if(p==='/api/call'&&req.method==='POST'){const b=await body(req),table=parseInt(b.table);if(!(table>0))return send(res,400,{});
  if(limited('c'+table))return send(res,429,{});if(!db.calls.some(c=>c.table===table&&!c.done))db.calls.push({id:db.next++,table,time:Date.now(),done:false});push();return send(res,200,{ok:1})}
 // ---- owner only ----
 if(p==='/api/stats'||p==='/api/export'){
  if(k!==OWNER)return send(res,401,{error:'key'});
  if(p==='/api/export'){const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
   const rows=['id,time,table,items,total,paid,status,note',...db.orders.map(o=>[o.id,new Date(o.time).toISOString(),o.table,q(o.items.map(i=>i.qty+'x '+i.name).join('; ')),o.total,o.paid,o.status,q(o.note)].join(','))];
   res.writeHead(200,{'Content-Type':'text/csv','Content-Disposition':'attachment; filename="orders.csv"'});return res.end(rows.join('\n'))}
  const since=+u.searchParams.get('since')||0,all=db.orders.filter(o=>o.time>=since),os=all.filter(o=>o.status!=='cancelled');
  const items={},tables={};let sales=0,unpaid=0;
  os.forEach(o=>{if(o.paid)sales+=o.total;else unpaid+=o.total;
   o.items.forEach(i=>{const x=items[i.name]||(items[i.name]={qty:0,rev:0});x.qty+=i.qty;x.rev+=i.qty*i.price});
   const t=tables[o.table]||(tables[o.table]={orders:0,total:0});t.orders++;t.total+=o.total});
  return send(res,200,{orders:os.length,sales,unpaid,cancelled:all.length-os.length,calls:db.calls.filter(c=>c.time>=since).length,
   items:Object.entries(items).map(([name,v])=>({name,...v})).sort((a,b)=>b.qty-a.qty),
   tables:Object.entries(tables).map(([table,v])=>({table,...v})).sort((a,b)=>b.total-a.total),
   recent:os.slice(-40).reverse().map(o=>({id:o.id,table:o.table,total:o.total,status:o.status,paid:o.paid,time:o.time,items:o.items.map(i=>i.qty+'x '+i.name).join(', ')}))});
 }
 // ---- staff (owner key also works) ----
 if(p.startsWith('/api/')&&k!==KEY&&k!==OWNER)return send(res,401,{error:'key'});
 if(p==='/api/stream'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});clients.add(res);res.write('data: '+JSON.stringify(view())+'\n\n');req.on('close',()=>clients.delete(res));return}
 if(p==='/api/status'&&req.method==='POST'){const b=await body(req),o=db.orders.find(x=>x.id===b.id);
  if(!o||!['confirmed','preparing','ready','served','cancelled'].includes(b.status))return send(res,400,{});o.status=b.status;push();return send(res,200,o)}
 if(p==='/api/markpaid'&&req.method==='POST'){const b=await body(req),o=db.orders.find(x=>x.id===b.id);if(!o)return send(res,404,{});o.paid=true;o.paidAt=Date.now();push();return send(res,200,o)}
 if(p==='/api/call/done'&&req.method==='POST'){const b=await body(req),c=db.calls.find(x=>x.id===b.id);if(c)c.done=true;push();return send(res,200,{ok:1})}
 res.writeHead(404);res.end('Not found');
});
load().then(()=>server.listen(PORT,()=>console.log(`Customer: /?t=1  Staff: /staff#${KEY}  Kitchen: /kitchen#${KEY}  Owner: /owner#${OWNER}  UPI: ${UPI||'(not set)'}`)));
