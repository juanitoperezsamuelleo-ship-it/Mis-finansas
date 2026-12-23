// Entrada de los dos con una nube de mentira: cada uno su usuario, mismas cuentas
const { chromium } = require('/opt/npm-tools/node_modules/playwright-core');
const DB={row:null},U={patrick:{id:'P',pw:'clave-p1'},natalia:{id:'N',pw:'clave-n1'}};
const fake=`(()=>{let S=JSON.parse(localStorage.getItem('fs')||'null'),cb=()=>{};const ok=(d)=>Promise.resolve({data:d,error:null});
window.supabase={createClient:()=>({auth:{onAuthStateChange(f){cb=f},getSession:()=>ok({session:S}),updateUser:async(o)=>{window.__upd=o;S.user.user_metadata=o.data;return{error:null}},signOut:async()=>{S=null;localStorage.removeItem('fs');cb('o',null);return{}},
signInWithPassword:async({email,password})=>{const id=await window.__login(email.split('@')[0],password);if(!id)return{data:{},error:{message:'Invalid login credentials'}};S={user:{id,email,user_metadata:{temporal:true}}};localStorage.setItem('fs',JSON.stringify(S));cb('i',S);return{data:{session:S},error:null}}},
from(t){const q={};const o={select(){return o},eq(k,v){q[k]=v;return o},maybeSingle(){return t==='hogar_miembros'?ok(q.member==='N'?{owner:'P'}:null):window.__get(q.user_id).then(ok)},upsert(r){return window.__put(r).then(()=>({error:null}))},then(f){return ok(q.owner==='P'?[{member:'N',nombre:'Natalia'}]:[]).then(f)}};return o}})}})()`;
(async()=>{const b=await chromium.launch(),errs=[];
const abrir=async(viejo)=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});if(viejo)await c.addInitScript(d=>{if(!localStorage['mf-data-v1'])localStorage['mf-data-v1']=JSON.stringify(d)},viejo);const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.exposeFunction('__login',(u,w)=>U[u]&&U[u].pw===w?U[u].id:null);await p.exposeFunction('__get',id=>id==='P'&&DB.row?{data:DB.row}:null);await p.exposeFunction('__put',r=>{if(r.user_id!=='P')errs.push('guardó en '+r.user_id);DB.row=r.data});
await p.route('**/vendor/supabase.js',r=>r.fulfill({contentType:'text/javascript',body:fake}));await p.goto('http://localhost:8766/');await p.waitForTimeout(3200);return p};
const entrar=async(p,u,w)=>{await p.fill('input[autocomplete=username]',u);await p.fill('input[type=password]',w);await p.click('.ap-go:has-text("Entrar")');await p.waitForTimeout(3600)};
const ep=Date.now()-1000;DB.row={onboarded:true,perfil:{nombre:'',ingresoQuincena:0},personas:['Patrick','Natalia'],movs:[],epoch:ep,su:ep,updatedAt:ep};
const a=await abrir({onboarded:true,perfil:{nombre:'Viejo',ingresoQuincena:9},su:5,updatedAt:9,tarjetas:[{id:'t',nombre:'VISA VIEJA',cupo:9}],movs:[{id:'m',fecha:'2026-09-30',tipo:'gasto',cat:'diario',monto:7,_u:99}],prefs:{look:'nb',theme:'dark'}});
await a.click('[aria-label=Ajustes]');await a.click('text=Nube y copia');await a.waitForTimeout(400);await entrar(a,'patrick','clave-p1');
console.log('hoja:',(await a.innerText('[role=dialog]')).split('\n')[0]);await a.fill('#ed-c1','nueva-clave');await a.fill('#ed-c2','nueva-clave');await a.screenshot({path:'shots/clave.png'});await a.click('.ap-go:has-text("Guardar clave")');await a.waitForTimeout(2500);
console.log('nube tras entrar con celular viejo: tarjetas',DB.row.tarjetas?.length||0,'movs',DB.row.movs.length,'nombre',JSON.stringify(DB.row.perfil.nombre),'epoch',DB.row.epoch===ep);
await a.click('[role=dialog] .ap-chip:has-text("Patrick")');await a.click('.ap-go:has-text("Guardar")');await a.waitForTimeout(1800);
const n=await abrir();await entrar(n,'natalia','clave-n1');await n.click('text=Ahora no');await n.waitForTimeout(2500);console.log('N: diálogo',await n.$$eval('.ap-in',x=>x.map(e=>e.value)),'personas',DB.row.personas);
await n.click('[role=dialog] .ap-chip:has-text("Natalia")');await n.click('.ap-go:has-text("Guardar")');await n.waitForTimeout(500);console.log('saludo N:',await n.innerText('.mr-top h1'));
await n.click('.mr-fab');await n.fill('#mr-monto','35000');await n.fill('#mr-nota','Pan');await n.click('.mr-sheet .mr-btn.go');await n.waitForTimeout(2200);
await a.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await a.waitForTimeout(1200);await a.click('.mr-tab:has-text("Gastos")');await a.waitForTimeout(500);console.log('P ve gasto de N:',(await a.innerText('.mr-list')).replace(/\n/g,' '),'| tarjetas en nube',(DB.row.tarjetas||[]).length,'perfil',DB.row.perfil.nombre);
console.log(errs.join('\n')||'sin errores');await b.close()})().catch(e=>{console.log('FALLA',e.message.slice(0,500));process.exit(1)});
