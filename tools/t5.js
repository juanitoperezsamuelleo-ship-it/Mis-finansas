// Entrada de los dos con una nube de mentira: cada uno su usuario, mismas cuentas
const { chromium } = require('/opt/npm-tools/node_modules/playwright-core');
const DB={row:null},U={patrick:{id:'P',pw:'clave-p1'},natalia:{id:'N',pw:'clave-n1'}};
const fake=`(()=>{let S=JSON.parse(localStorage.getItem('fs')||'null'),cb=()=>{};const ok=(d)=>Promise.resolve({data:d,error:null});
window.supabase={createClient:()=>({auth:{onAuthStateChange(f){cb=f},getSession:()=>ok({session:S}),signOut:async()=>{S=null;localStorage.removeItem('fs');cb('o',null);return{}},
signInWithPassword:async({email,password})=>{const id=await window.__login(email.split('@')[0],password);if(!id)return{data:{},error:{message:'Invalid login credentials'}};S={user:{id,email}};localStorage.setItem('fs',JSON.stringify(S));cb('i',S);return{data:{session:S},error:null}}},
from(t){const q={};const o={select(){return o},eq(k,v){q[k]=v;return o},maybeSingle(){return t==='hogar_miembros'?ok(q.member==='N'?{owner:'P'}:null):window.__get(q.user_id).then(ok)},upsert(r){return window.__put(r).then(()=>({error:null}))},then(f){return ok(q.owner==='P'?[{member:'N',nombre:'Natalia'}]:[]).then(f)}};return o}})}})()`;
(async()=>{const b=await chromium.launch(),errs=[];
const abrir=async()=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.exposeFunction('__login',(u,w)=>U[u]&&U[u].pw===w?U[u].id:null);await p.exposeFunction('__get',id=>id==='P'&&DB.row?{data:DB.row}:null);await p.exposeFunction('__put',r=>{if(r.user_id!=='P')errs.push('guardó en '+r.user_id);DB.row=r.data});
await p.route('**/vendor/supabase.js',r=>r.fulfill({contentType:'text/javascript',body:fake}));await p.goto('http://localhost:8766/');await p.waitForTimeout(3200);return p};
const entrar=async(p,u,w)=>{await p.fill('input[autocomplete=username]',u);await p.fill('input[type=password]',w);await p.click('.ap-go:has-text("Entrar")');await p.waitForTimeout(3600)};
DB.row={onboarded:true,perfil:{nombre:'Patrick',ingresoQuincena:2000000},tarjetas:[{id:'t',nombre:'Visa',cupo:100,usadoInicial:50}],movs:[],updatedAt:5};
const a=await abrir();await entrar(a,'patrick','mala');console.log('clave mala:',await a.innerText('.ap-err'));await entrar(a,'patrick','clave-p1');
console.log('P ve:',await a.innerText('[role=dialog]').then(t=>t.split('\n')[0]),await a.$$eval('.ap-in',x=>x.map(e=>e.value)));await a.screenshot({path:'shots/quien.png'});await a.click('.ap-go:has-text("Guardar")');await a.waitForTimeout(1800);
const n=await abrir();await entrar(n,'natalia','clave-n1');console.log('N: diálogo',await n.$$eval('.ap-in',x=>x.map(e=>e.value)),'personas',DB.row.personas);
await n.click('[role=dialog] .ap-chip:has-text("Natalia")');await n.click('.ap-go:has-text("Guardar")');await n.waitForTimeout(500);console.log('saludo N:',await n.innerText('.mr-top h1'));
await n.click('.mr-fab');await n.fill('#mr-monto','35000');await n.fill('#mr-nota','Pan');await n.click('.mr-sheet .mr-btn.go');await n.waitForTimeout(2200);
await a.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await a.waitForTimeout(1200);await a.click('.mr-tab:has-text("Gastos")');await a.waitForTimeout(500);console.log('P ve gasto de N:',(await a.innerText('.mr-list')).replace(/\n/g,' '),'| tarjetas en nube',DB.row.tarjetas.length,'perfil',DB.row.perfil.nombre);
console.log(errs.join('\n')||'sin errores');await b.close()})().catch(e=>{console.log('FALLA',e.message.slice(0,500));process.exit(1)});
