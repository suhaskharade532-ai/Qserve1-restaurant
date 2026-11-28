// Smart QR Ordering - zero dependency. Run: node server.js
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000,KEY=process.env.STAFF_KEY||'staff123',DEMO_PAY=process.env.DEMO_PAY!=='0';
const DB=path.join(__dirname,'data.json'),menu=JSON.parse(fs.readFileSync(path.join(__dirname,'menu.json')));
let db={orders:[],calls:[],next:1};try{db=JSON.parse(fs.readFileSync(DB))}catch{}
const save=()=>fs.writeFileSync(DB,JSON.stringify(db));const clients=new Set();
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json'});r.end(JSON.stringify(o))};
const body=q=>new Promise(r=>{let d='';q.on('data',c=>{d+=c;if(d.length>1e5)q.destroy()});q.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})});
const view=()=>({orders:db.orders.filter(o=>!['served','cancelled'].includes(o.status)),calls:db.calls.filter(c=>!c.done)});
const push=()=>{save();const m='data: '+JSON.stringify(view())+'\n\n';clients.forEach(c=>c.write(m))};
const page=(r,f)=>{const a=path.join(__dirname,'public',f),b=path.join(__dirname,f);r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(fs.readFileSync(fs.existsSync(a)?a:b))};
const recent={};const limited=(t)=>{const n=Date.now();if(recent[t]&&n-recent[t]<5000)return true;recent[t]=n;return false};
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),p=u.pathname;
 if(p==='/')return page(res,'customer.html');
 if(p==='/staff')return page(res,'staff.html');
 if(p==='/combo')return page(res,'combo.html');
 if(p==='/kitchen')return page(res,'kitchen.html');
 if(p==='/api/menu')return send(res,200,menu);
 if(p==='/api/order'&&req.method==='POST'){
  const b=await body(req),table=parseInt(b.table);
  const items=(b.items||[]).map(i=>{const m=menu.items.find(x=>x.id===i.id),q=i.qty|0;return m&&q>0?{name:m.name,price:m.price,qty:Math.min(q,20)}:null}).filter(Boolean);
  if(!items.length||!(table>0))return send(res,400,{error:'invalid order'});
  if(limited('o'+table))return send(res,429,{error:'wait a few seconds'});
  const o={id:db.next++,table,items,total:items.reduce((s,i)=>s+i.price*i.qty,0),note:String(b.note||'').slice(0,200),paid:false,status:'placed',time:Date.now()};
  db.orders.push(o);push();return send(res,200,o);
 }
 if(p==='/api/pay'&&req.method==='POST'){ // DEMO ONLY: replace with Razorpay/UPI webhook verification
  if(!DEMO_PAY)return send(res,403,{error:'demo payment disabled'});
  const b=await body(req),o=db.orders.find(x=>x.id===b.id);if(!o)return send(res,404,{});o.paid=true;push();return send(res,200,o)}
 if(p==='/api/mine'){const ids=(u.searchParams.get('ids')||'').split(',').map(Number);
  return send(res,200,db.orders.filter(o=>ids.includes(o.id)).map(({id,items,total,paid,status})=>({id,items,total,paid,status})))}
 if(p==='/api/call'&&req.method==='POST'){const b=await body(req),table=parseInt(b.table);if(!(table>0))return send(res,400,{});
  if(limited('c'+table))return send(res,429,{});if(!db.calls.some(c=>c.table===table&&!c.done))db.calls.push({id:db.next++,table,time:Date.now(),done:false});push();return send(res,200,{ok:1})}
 if(p.startsWith('/api/')&&u.searchParams.get('key')!==KEY)return send(res,401,{error:'key'});
 if(p==='/api/stream'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});clients.add(res);res.write('data: '+JSON.stringify(view())+'\n\n');req.on('close',()=>clients.delete(res));return}
 if(p==='/api/status'&&req.method==='POST'){const b=await body(req),o=db.orders.find(x=>x.id===b.id);
  if(!o||!['confirmed','preparing','ready','served','cancelled'].includes(b.status))return send(res,400,{});o.status=b.status;push();return send(res,200,o)}
 if(p==='/api/call/done'&&req.method==='POST'){const b=await body(req),c=db.calls.find(x=>x.id===b.id);if(c)c.done=true;push();return send(res,200,{ok:1})}
 res.writeHead(404);res.end('Not found');
}).listen(PORT,()=>console.log(`Customer: http://localhost:${PORT}/?t=1\nStaff:    http://localhost:${PORT}/staff#${KEY}\nKitchen:  http://localhost:${PORT}/kitchen#${KEY}\nCombo (customer+staff): http://localhost:${PORT}/combo#${KEY}`));
