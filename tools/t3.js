const { chromium } = require('/opt/npm-tools/node_modules/playwright-core');
(async()=>{const b=await chromium.launch(),errs=[];
const g=(id,f,c,m,n,por,x)=>Object.assign({id,fecha:f,ts:+id.slice(1),tipo:'gasto',cat:c,monto:m,nota:n,por},x);
const data=th=>({onboarded:true,plan:'custom',metaMensual:600000,perfil:{nombre:'Patrick',ingresoQuincena:0},personas:['Patrick','Natalia'],
 fijos:[{id:'f1',nombre:'Arriendo',tipo:'vivienda',monto:1200000,dia:5,quien:'todos'},{id:'f2',nombre:'Luz y agua',tipo:'servicios',monto:210000,dia:28,quien:'Natalia'}],
 tarjetas:[{id:'t1',nombre:'Visa',ult4:'4821',cupo:5000000,usadoInicial:1800000,cuotaIni:225000,corte:15,pago:30},{id:'t2',nombre:'Mastercard',cupo:2000000,usadoInicial:1700000,corte:10,pago:25}],
 creditos:[{id:'c1',name:'Moto',monto:8500000,tasa:24,tipo:'ea',plazo:36,inicio:'2025-10',cargos:25000}],cerditos:[{id:'p1',nombre:'Viaje',meta:2000000,inicial:700000}],
 movs:[{id:'i1',fecha:'2026-12-05',ts:1,tipo:'ingreso',cat:'ingreso',sub:'salario',monto:2450000,de:'Patrick'},{id:'i2',fecha:'2026-12-16',ts:2,tipo:'ingreso',cat:'ingreso',sub:'salario',monto:1700000,de:'Natalia'},
 g('m1','2026-12-05','hogar',1200000,'Arriendo','Patrick',{fijoId:'f1',fijoMes:'2026-12'}),g('m2','2026-12-20','diario',185000,'Mercado','Natalia'),g('m3','2026-12-23','diario',32000,'Almuerzo','Patrick'),g('m4','2026-12-22','vehiculo',45000,'Gasolina','Patrick'),g('m5','2026-12-21','tarjeta',240000,'Zapatos','Natalia',{tarjetaId:'t1',cuotas:6}),{id:'a1',fecha:'2026-12-17',ts:9,tipo:'aporte',cat:'cerdito',monto:150000,nota:'Ahorro'}],
 prefs:{look:'mr',theme:th,quien:'Patrick',m1:1}});
for(const th of ['light','dark']){const ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'America/Bogota'});
await ctx.addInitScript(d=>{if(!localStorage.getItem('mf-data-v1'))localStorage.setItem('mf-data-v1',JSON.stringify(d))},data(th));
const p=await ctx.newPage();p.on('pageerror',e=>errs.push(th+' '+e.message));await p.clock.setFixedTime(new Date('2026-12-23T10:00:00-05:00')).catch(()=>{});
await p.goto('http://localhost:8766/');await p.waitForTimeout(700);await p.screenshot({path:`shots/${th}-0.png`});await p.waitForTimeout(3500);
const shot=async n=>{await p.waitForTimeout(1300);await p.screenshot({path:`shots/${th}-${n}.png`})};
const full=async n=>{const h=await p.evaluate(()=>{const s=document.querySelector('.mr .scroll');return [s.scrollHeight,document.querySelector('.mr').scrollWidth]});if(h[1]>390)errs.push(n+' overflow '+h[1]);await p.setViewportSize({width:390,height:Math.max(844,h[0])});await p.waitForTimeout(1300);await p.screenshot({path:`shots/${th}-${n}.png`});await p.setViewportSize({width:390,height:844})};
await full('inicio');
await p.click('.mr-tab:has-text("Gastos")');await full('gastos');await p.click('.mr-tab:has-text("Deudas")');await full('deudas');await p.click('.mr-tab:has-text("Ahorro")');await full('ahorro');
await p.click('.mr-tab:has-text("Inicio")');await p.click('.mr-fab');await p.click('.mr-sheet .mr-chip:has-text("Tarjeta")');await shot('sheet');await p.click('.mr-sheet [aria-label=Cerrar]');
await p.click('.mr-well >> nth=1');await p.fill('#ed-q1_1','1700000');await shot('sueldos');await p.click('text=Guardar sueldos');await p.waitForTimeout(300);
console.log(th,await p.evaluate(()=>JSON.parse(localStorage['mf-data-v1']).movs.filter(x=>x.tipo==='ingreso').map(x=>[x.de,x.fecha,x.monto].join(' ')).join(' | ')));
await p.click('[role=dialog] [aria-label=Cerrar]');await p.click('.mr-tab:has-text("Deudas")');await p.waitForTimeout(400);await p.click('.mr-pay:has-text("Luz")');await p.fill('#ed-monto','198500');await shot('pagar');await p.click('text=Marcar como pagado');await p.waitForTimeout(500);
console.log(th,await p.evaluate(()=>document.querySelector('.mr-pay.ok:nth-last-of-type(1)')?.innerText+' // '+[...document.querySelectorAll('.mr-pay')].map(x=>x.innerText.replace(/\n/g,' ')).join(' | ')));
await p.click('.mr-deu:has-text("Mastercard")');await shot('tj');await p.click('[role=dialog] [aria-label=Cerrar]');
await p.click('.mr-tab:has-text("Ahorro")');await p.waitForTimeout(400);await p.$eval('#mr-meta',e=>{e.value=900000;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});await p.waitForTimeout(200);console.log('meta',await p.evaluate(()=>JSON.parse(localStorage['mf-data-v1']).metaMensual));
await p.click('.mr-tab:has-text("Inicio")');await p.click('[aria-label=Ajustes]');await shot('ajustes');await ctx.close();}
console.log(errs.join('\n')||'sin errores');await b.close();})().catch(e=>{console.log('FALLA',e.message.slice(0,600));process.exit(1)});
