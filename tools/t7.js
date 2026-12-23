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
const hoy=Date.now();DB.row={onboarded:true,perfil:{nombre:'',ingresoQuincena:0},personas:['Patrick','Natalia'],movs:[],epoch:hoy,su:hoy,updatedAt:hoy};
const a=await abrir();await a.clock.install({time:new Date()});await a.reload();await a.clock.runFor(4000);await a.waitForTimeout(300);
await a.fill('input[autocomplete=username]','patrick');await a.fill('input[type=password]','clave-p1');await a.click('.ap-go:has-text("Entrar")');await a.waitForTimeout(500);await a.clock.runFor(3000);
await a.click('text=Ahora no');await a.clock.runFor(3000);await a.click('[role=dialog] .ap-chip:has-text("Patrick")');await a.click('.ap-go:has-text("Guardar")');await a.clock.runFor(3000);
const g=()=>a.locator('.lk.gt').count();
await a.clock.runFor(14*60000);console.log('14 min quieto, cerrada:',await g());
await a.click('.mr-tab:has-text("Gastos")');await a.clock.runFor(5*60000);console.log('toco y +5 min:',await g());
await a.clock.runFor(10.5*60000);await a.waitForTimeout(300);console.log('15 min desde el toque:',await g(),'sesión guardada:',await a.evaluate(()=>localStorage['mf-cerrada']));await a.screenshot({path:'shots/cerrada.png'});
await a.reload();await a.clock.runFor(4000);await a.waitForTimeout(200);console.log('al recargar sigue cerrada:',await g());
await a.fill('#gt-p','mala');await a.press('#gt-p','Enter');await a.waitForTimeout(300);console.log(await a.innerText('.ap-err'));
await a.fill('#gt-p','clave-p1');await a.click('.lk .ap-go');await a.waitForTimeout(400);await a.clock.runFor(1500);console.log('entró, cerrada:',await g(),await a.innerText('.mr-top h1'));
await a.click('text=Ahora no').catch(()=>{});
await a.evaluate(()=>{localStorage['mf-act']=String(Date.now()-16*60000);localStorage['sb-x-auth-token']='1'});await a.reload();await a.clock.runFor(4000);await a.waitForTimeout(200);console.log('abrir tras 16 min cerrada:',await g(),'token borrado:',await a.evaluate(()=>!localStorage['sb-x-auth-token']));
console.log(errs.join('\n')||'sin errores');await b.close()})().catch(e=>{console.log('FALLA',e.message.slice(0,500));process.exit(1)});
