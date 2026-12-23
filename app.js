import { h, render, Component } from './vendor/preact.mjs';
import htm from './vendor/htm.mjs';
import view from './view.js';
import { mesDe, personasDe, duenoDe, sueldosMes, ponerSueldo, pagosMes, resumenMes, deudas, TIPOS_FIJO } from './mes.js';
import { lock, passCheck } from './security.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
const html = htm.bind(h);

/* ============ utilidades ============ */
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = (n) => (n < 0 ? '−' : '') + '$ ' + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const short = (n) => n >= 1e6 ? (Math.round(n / 1e5) / 10).toString().replace('.', ',') + 'M' : (n >= 1000 ? Math.round(n / 1000) + 'K' : String(Math.round(n)));
const pctTxt = (x) => String(Math.round(x * 10) / 10).replace('.', ',') + '%';
const dayTxt = (s) => { const d = pDate(s); return d.getDate() + ' ' + MES[d.getMonth()]; };
/* cortes de tarjeta entre (desde, hasta] ; corte 0 = fin de mes */
function corteDate(y, m, day) { const L = lastDay(y, m); return iso(new Date(y, m, day > 0 ? Math.min(day, L) : L)); }
function cortesEntre(desde, hasta, day) {
  let [y, m] = desde.split('-').map(Number); m -= 1; let n = 0, g = 0;
  while (g++ < 240) { const d = corteDate(y, m, day); if (d > hasta) break; if (d > desde) n++; m++; if (m > 11) { m = 0; y++; } }
  return n;
}
function lastCorte(today, day) { const t = new Date(today + 'T12:00'); let y = t.getFullYear(), m = t.getMonth(); let d = corteDate(y, m, day); if (d > today) { m--; if (m < 0) { m = 11; y--; } d = corteDate(y, m, day); } return d; }
function nextCorte(today, day) { const t = new Date(today + 'T12:00'); let y = t.getFullYear(), m = t.getMonth(); let d = corteDate(y, m, day); if (d <= today) { m++; if (m > 11) { m = 0; y++; } d = corteDate(y, m, day); } return d; }
function cardCalc(t, movs, today) {
  const day = t.corte || 0, lc = lastCorte(today, day), nc = nextCorte(today, day);
  const compras = movs.filter((x) => x.tarjetaId === t.id && x.tipo === 'gasto'), pagos = movs.filter((x) => x.tarjetaId === t.id && x.tipo === 'pagoTarjeta');
  let pagoMes = 0, proximo = 0, pendiente = 0;
  const dif = compras.map((x) => {
    const n = Math.max(1, x.cuotas || 1), cuota = x.monto / n, raw = cortesEntre(x.fecha, today, day), fact = Math.min(n, raw), rawN = cortesEntre(x.fecha, nc, day);
    if (raw >= 1 && raw <= n) pagoMes += cuota;
    if (rawN >= 1 && rawN <= n) proximo += cuota;
    pendiente += x.monto - cuota * fact;
    return { x, n, cuota, fact, falta: x.monto - cuota * fact };
  });
  pagoMes += Math.min(t.cuotaIni || 0, t.usadoInicial || 0); proximo += Math.min(t.cuotaIni || 0, t.usadoInicial || 0);
  const pagadoPeriodo = pagos.filter((p) => p.fecha > lc).reduce((a, p) => a + p.monto, 0);
  const used = Math.max(0, (t.usadoInicial || 0) + compras.reduce((a, x) => a + x.monto, 0) - pagos.reduce((a, p) => a + p.monto, 0));
  // cuotas que faltan: la compra más larga o lo que tome acabar la deuda anterior
  const faltanC = Math.max(0, ...dif.map((o) => o.n - o.fact), t.cuotaIni > 0 && used > 0 ? Math.ceil(Math.min(t.usadoInicial || 0, used) / t.cuotaIni) : 0);
  return { lc, nc, pagoMes, proximo, pagadoPeriodo, falta: Math.min(used, Math.max(0, pagoMes - pagadoPeriodo)), used, pendiente, dif, compras, pagos, faltanC: used > 0 ? faltanC : 0 };
}
function nextDayOfMonth(day, from) {
  if (!day) return null;
  let y = from.getFullYear(), m = from.getMonth();
  let d = new Date(y, m, Math.min(day, lastDay(y, m)));
  if (d < new Date(from.getFullYear(), from.getMonth(), from.getDate())) { m += 1; if (m > 11) { m = 0; y += 1; } d = new Date(y, m, Math.min(day, lastDay(y, m))); }
  return d;
}

/* ============ datos ============ */
const KEY = 'mf-data-v1', CLOUD = 'mf-cloud-v1', USER_DOMAIN = '@usuarios.misfinanzas.app';
const userOf = (email) => (email || '').replace(USER_DOMAIN, '');
const qk = (fecha) => fecha.slice(0, 7) + '-' + (+fecha.slice(8, 10) > 15 ? 2 : 1);
const qBounds = (k) => { const [y, m, h] = k.split('-').map(Number); return h === 1 ? [new Date(y, m - 1, 1), new Date(y, m - 1, 15)] : [new Date(y, m - 1, 16), new Date(y, m - 1, lastDay(y, m - 1))]; };
const qLabel = (k) => { const [a, b] = qBounds(k); return a.getDate() + '–' + b.getDate() + ' ' + MES[a.getMonth()]; };
const qPrev = (k) => { const [y, m, h] = k.split('-').map(Number); if (h === 2) return y + '-' + pad(m) + '-1'; const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y; return py + '-' + pad(pm) + '-2'; };
const ISUB = { salario: 'Salario', extra: 'Extras y recargos', otro: 'Otros ingresos' };
function blank() {
  return { v: 1, updatedAt: 0, perfil: { nombre: '', ingresoQuincena: 0 }, movs: [], tarjetas: [], vehiculos: [], cerditos: [], creditos: [], controles: [], fijos: [], personas: [], plan: 'bal', prefs: { look: 'mr', theme: 'auto', m1: 1 }, onboarded: false };
}
function normalize(d) {
  const b = blank(); d = d && typeof d === 'object' ? d : {};
  const o = Object.assign(b, d);
  o.perfil = Object.assign(blank().perfil, d.perfil || {});
  o.prefs = Object.assign(blank().prefs, { m1: 0 }, d.prefs || {});
  if (!o.prefs.m1) Object.assign(o.prefs, { look: 'mr', theme: 'auto', m1: 1 }); // estrena una vez el estilo Marea; después manda lo que elija la persona
  ['movs', 'tarjetas', 'vehiculos', 'cerditos', 'creditos', 'controles', 'fijos', 'personas'].forEach((k) => { if (!Array.isArray(o[k])) o[k] = []; });
  return o;
}
const ARR = ['movs', 'tarjetas', 'vehiculos', 'cerditos', 'creditos', 'controles', 'fijos'], SCAL = ['perfil', 'plan', 'metaMensual', 'onboarded', 'personas'];
const strip = (o) => { const c = Object.assign({}, o); delete c._u; return JSON.stringify(c); };
function stampDoc(prev, d, por) {
  const now = Date.now(); d.del = Object.assign({}, prev.del || {});
  ARR.forEach((k) => {
    const pm = new Map((prev[k] || []).map((o) => [o.id, strip(o)]));
    (d[k] || []).forEach((o) => { if (!pm.has(o.id) || pm.get(o.id) !== strip(o)) { o._u = now; if (k === 'movs' && por && !pm.has(o.id) && !o.por) o.por = por; } });
    const ids = new Set((d[k] || []).map((o) => o.id));
    pm.forEach((_, id) => { if (!ids.has(id)) d.del[id] = now; });
  });
  if (SCAL.some((k) => JSON.stringify(prev[k]) !== JSON.stringify(d[k]))) d.su = now;
  return d;
}
/* cierre por inactividad: 15 min sin tocar la app, abierta, minimizada o cerrada */
const INACTIVO = 15 * 60000, ACT = 'mf-act', CERR = 'mf-cerrada';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
const sbKeys = () => (lsGet('mf-auth') ? ['mf-auth'] : []); // sesión guardada (storageKey del cliente)
const DESDE = 1798064100000; // 23 dic 2026: se empezó de cero; nada anterior vuelve a subir
function mergeDocs(loc, rem) {
  const ep = Math.max(DESDE, loc.epoch || 0, rem.epoch || 0);
  if (ep) { const lim = (d) => { if ((d.epoch || 0) >= ep) return d; const o = Object.assign({}, d); ARR.forEach((k) => { o[k] = (d[k] || []).filter((x) => (x._u || 0) >= ep); }); return o; }; loc = lim(loc); rem = lim(rem); }
  const out = JSON.parse(JSON.stringify(loc)), del = Object.assign({}, rem.del || {});
  Object.entries(loc.del || {}).forEach(([id, t]) => { if (!(del[id] >= t)) del[id] = t; });
  ARR.forEach((k) => {
    const lm = new Map((loc[k] || []).map((o) => [o.id, o])), rm = new Map((rem[k] || []).map((o) => [o.id, o])), res = [];
    const pick = (id) => { const a = lm.get(id), b = rm.get(id), w = !a ? b : !b ? a : ((b._u || 0) > (a._u || 0) ? b : a); if (del[id] && del[id] >= (w._u || 0)) return null; return JSON.parse(JSON.stringify(w)); };
    (loc[k] || []).forEach((o) => { const w = pick(o.id); if (w) res.push(w); });
    (rem[k] || []).forEach((o) => { if (!lm.has(o.id)) { const w = pick(o.id); if (w) res.push(w); } });
    out[k] = res;
  });
  if ((rem.su || 0) > (loc.su || 0) || (!loc.su && !rem.su && (rem.updatedAt || 0) > (loc.updatedAt || 0))) { SCAL.forEach((k) => { out[k] = JSON.parse(JSON.stringify(rem[k] === undefined ? null : rem[k])); }); out.su = rem.su; }
  const cut = Date.now() - 120 * 864e5; Object.keys(del).forEach((id) => { if (del[id] < cut) delete del[id]; });
  if (ep) out.epoch = ep;
  out.del = del; out.updatedAt = Math.max(loc.updatedAt || 0, rem.updatedAt || 0);
  return normalize(out);
}
const sameDoc = (a, b) => { const f = (d) => JSON.stringify(Object.assign({}, d, { prefs: null, updatedAt: 0 })); return f(a) === f(b); };
function loadLocal() { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return blank(); } }
function saveLocal(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
function loadCloudCfg() { try { return JSON.parse(localStorage.getItem(CLOUD)) || null; } catch (e) { return null; } }

const ADDS = ['Diario', 'Tarjeta', 'Vehículo', 'Hogar', 'Ahorro', 'Ingreso', 'Pago tarjeta'];
const ISUB_OPTS = [{ id: 'salario', nombre: 'Salario' }, { id: 'extra', nombre: 'Extras y recargos' }, { id: 'otro', nombre: 'Otros' }];
const ADD_MAP = [
  { tipo: 'gasto', cat: 'diario' }, { tipo: 'gasto', cat: 'tarjeta', need: 'tarjetas' }, { tipo: 'gasto', cat: 'vehiculo', need: 'vehiculos', optional: true },
  { tipo: 'gasto', cat: 'hogar' }, { tipo: 'aporte', cat: 'cerdito', need: 'ahorro', optional: true }, { tipo: 'ingreso', cat: 'ingreso', need: 'isub' }, { tipo: 'pagoTarjeta', cat: 'tarjeta', need: 'tarjetas' }
];
const CAT_IDX = { diario: 0, tarjeta: 1, vehiculo: 2, hogar: 3 };
const CAT_NAME = { diario: 'Diario', tarjeta: 'Tarjeta', vehiculo: 'Vehículo', hogar: 'Hogar', cerdito: 'Cerdito', ingreso: 'Ingreso' };
const TIPO_NAME = { gasto: 'Gasto', ingreso: 'Ingreso', aporte: 'Ahorro', pagoTarjeta: 'Pago de tarjeta' };

/* ============ configuración de estilos ============ */
const CFG = {
  nb: { splash: [2400, 2950], periods: ['15 días', 'Mes', 'Año'], subs: ['Todo', 'Tarjetas', 'Vehículo'],
    cat: ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)'], pig: ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)'], cred: ['var(--a2)', 'var(--a3)', 'var(--a1)', 'var(--a4)'],
    catW: 'pct', bar: [120, 6], vPre: 'minus', planD: { con: '10% del ingreso', bal: '20% · 50/30/20', amb: '30% del ingreso', custom: 'Tú eliges el monto' },
    tjBg: ['linear-gradient(135deg, rgba(var(--a2c),.5), rgba(var(--a2c),.14))', 'linear-gradient(135deg, rgba(var(--a1c),.45), rgba(var(--a1c),.12))', 'linear-gradient(135deg, rgba(var(--a3c),.45), rgba(var(--a3c),.12))'], tjSolid: [''] },
  vt: { splash: [2400, 3050], periods: ['15D', 'MES', 'AÑO'], subs: ['Todo', 'Tarjetas', 'Vehículo'],
    cat: ['#d6ff3d', '#e9e4d4', '#ff6b3d', '#7aa7ff'], pig: ['#d6ff3d', '#7aa7ff', '#ff6b3d', '#e9e4d4'], cred: ['#ff6b3d', '#7aa7ff', '#d6ff3d', '#e9e4d4'],
    catW: 'grow', bar: [124, 6], vPre: 'minus2', planD: { con: '10%', bal: '20% · 50/30/20', amb: '30%', custom: 'TÚ ELIGES' }, tjBg: [''], tjSolid: ['#e9e4d4', '#7aa7ff', '#d6ff3d'] },
  lb: { splash: [2500, 3250], periods: ['Quincena', 'Mes', 'Año'], subs: ['Todo', 'Tarjetas', 'Vehículo'],
    cat: ['var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'], pig: ['var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'], cred: ['var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'],
    catW: 'rel', bar: [126, 6], vPre: 'none', planD: { con: 'Plan suave: el 10% de lo que entra.', bal: 'Plan balanceado: regla 50/30/20.', amb: 'Plan intenso: el 30% de lo que entra.', custom: 'Plan propio: tú fijas cuánto guardar cada mes.' }, tjBg: [''], tjSolid: [''] },
  al: { splash: [2800, 3500], periods: ['15 días', 'Mes', 'Año'], subs: ['Todo', 'Tarjetas', 'Vehículo'],
    cat: ['#ffc94d', '#6fa8ff', '#3cc59a', '#b79cff'], pig: ['#6fa8ff', '#3cc59a', '#ffc94d', '#ff6f91'], cred: ['#ff6f91', '#6fa8ff', '#3cc59a', '#ffc94d'],
    catW: 'rel', bar: [122, 8], vPre: 'none', planD: { con: '10%', bal: '20%', amb: '30%', custom: 'Tú eliges' }, tjBg: [''], tjSolid: ['#6fa8ff', '#b79cff', '#3cc59a'] }
};
CFG.mr = { splash: [1500, 2050], periods: ['Quincena', 'Mes', 'Año'], subs: ['Todo', 'Tarjetas', 'Vehículo'],
  cat: ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'], pig: ['var(--c1)', 'var(--c4)', 'var(--c2)', 'var(--c3)'], cred: ['var(--c1)', 'var(--c4)', 'var(--c2)', 'var(--c3)'],
  catW: 'pct', bar: [120, 6], vPre: 'minus', planD: { con: '10%', bal: '20%', amb: '30%', custom: 'Tú eliges' }, tjBg: [''], tjSolid: [''] };
const LOOKS = [
  { id: 'mr', name: 'Marea', desc: 'Suave de día, calma de noche', font: "'Manrope', sans-serif", weight: 800, fstyle: 'normal', rad: '50%',
    dark: { bg: '#15171a', fg: '#eef2f3', edge: '#24272b', a: ['#35dcc8', '#6fb1ff', '#f3b95f'] }, light: { bg: '#dfe8f1', fg: '#24324a', edge: '#c9d6e4', a: ['#ee6545', '#2fb8a8', '#f5b63f'] } },
  { id: 'nb', name: 'Nimbo', desc: 'Vidrio y luz', font: "'Sora', sans-serif", weight: 600, fstyle: 'normal', rad: '50%',
    dark: { bg: '#06070c', fg: '#eef1ff', edge: 'rgba(255,255,255,.12)', a: ['#7cf3ff', '#b69cff', '#ff9ecf'] }, light: { bg: '#eef0f7', fg: '#12142a', edge: 'rgba(18,20,42,.1)', a: ['#0a8fb0', '#6d4dff', '#d63f86'] } },
  { id: 'vt', name: 'Volt', desc: 'Bento audaz', font: "'Unbounded', sans-serif", weight: 800, fstyle: 'normal', rad: '3px',
    dark: { bg: '#0f0f0d', fg: '#f3f2ea', edge: '#2e2e29', a: ['#d6ff3d', '#ff6b3d', '#7aa7ff'] }, light: { bg: '#efeee6', fg: '#0f0f0d', edge: '#d9d7cc', a: ['#b8e000', '#ff6b3d', '#7aa7ff'] } },
  { id: 'lb', name: 'Libreta', desc: 'Editorial', font: "'Fraunces', serif", weight: 300, fstyle: 'italic', rad: '0',
    dark: { bg: '#16140f', fg: '#ede5d5', edge: '#3d372d', a: ['#e8805f', '#8fb0d6', '#a9bd74'] }, light: { bg: '#f3ede2', fg: '#1d1b17', edge: '#cfc6b4', a: ['#b8492a', '#3e5a7a', '#58683a'] } },
  { id: 'al', name: 'Alcancía', desc: 'Táctil y jugable', font: "'Bricolage Grotesque', sans-serif", weight: 800, fstyle: 'normal', rad: '4px',
    dark: { bg: '#1b1429', fg: '#fff4e6', edge: '#07040d', a: ['#ffc94d', '#ff6f91', '#3cc59a'] }, light: { bg: '#fff4e6', fg: '#2b2140', edge: '#2b2140', a: ['#ffc94d', '#ff6f91', '#3cc59a'] } }
];
const PLANS = { con: { n: 'Suave', p: 0.10 }, bal: { n: 'Balanceado', p: 0.20 }, amb: { n: 'Intenso', p: 0.30 }, custom: { n: 'Mi meta', p: null } };

/* ============ créditos ============ */
function credCalc(c, today) {
  const P = c.monto, n = Math.max(1, c.plazo);
  const i = c.tipo === 'mv' ? c.tasa / 100 : Math.pow(1 + c.tasa / 100, 1 / 12) - 1;
  const pmt = (b, r) => (i > 0 ? b * i / (1 - Math.pow(1 + i, -r)) : b / r);
  const cuota0 = pmt(P, n);
  const [y, m] = String(c.inicio).split('-').map(Number);
  const el = (today.getFullYear() - y) * 12 + (today.getMonth() + 1 - m);
  const idx = (f) => { const [a, b] = String(f).split('-').map(Number); return Math.max(0, (a - y) * 12 + (b - m)); };
  const ab = (c.abonos || []).map((a) => Object.assign({ j: idx(a.fecha) }, a)).sort((a, b) => a.j - b.j || (a.ts || 0) - (b.ts || 0));
  let b = P, cuota = cuota0, jj = 0, a = 0, extra = 0;
  const bal = [], cuo = [], intAt = [0];
  const apply = (upTo) => { while (a < ab.length && ab[a].j <= upTo) { const v = Math.min(b, ab[a].monto); b -= v; extra += v; if (ab[a].modo === 'cuota' && b > 0.5 && n - jj > 0) cuota = pmt(b, n - jj); a++; } };
  apply(0); bal.push(b); cuo.push(cuota);
  let tot = 0;
  while (b > 0.5 && jj < 1200) {
    const it = b * i, pay = Math.min(cuota, b + it); b = Math.max(0, b + it - pay); tot += it; jj++;
    apply(jj); if (b <= 0.5) b = 0;
    bal.push(b); cuo.push(cuota); intAt.push(tot);
  }
  apply(1e9);
  const N = Math.max(jj, ab.length && b === 0 && jj === 0 ? 0 : jj), k = Math.max(0, Math.min(N, el));
  const saldo = N === 0 ? 0 : bal[k], cuotaNow = cuo[Math.min(k, cuo.length - 1)];
  const endIdx = (m - 1) + N, ea = c.tipo === 'mv' ? (Math.pow(1 + i, 12) - 1) * 100 : c.tasa;
  const baseInt = cuota0 * n - P;
  const cargos = Math.max(0, +c.cargos || 0);
  return { i, cuota: cuotaNow, cargos, cuotaTot: saldo > 0 ? cuotaNow + cargos : 0, cuota0, k, n: N, n0: n, saldo, totalInt: tot, restInt: Math.max(0, tot - intAt[Math.min(k, intAt.length - 1)]), extra,
    intAhorro: Math.max(0, baseInt - tot), mesesAhorro: Math.max(0, n - N), endTxt: MES[endIdx % 12] + ' ' + (y + Math.floor(endIdx / 12)), iniTxt: MES[m - 1] + ' ' + y, ea };
}
function simExtra(calc, extra) {
  let b = calc.saldo, months = 0, int = 0;
  while (b > 0.5 && months < 600) { const it = b * calc.i; int += it; b = b + it - calc.cuota - extra; months++; }
  return { months, int };
}

/* ============ app ============ */
class App extends Component {
  constructor() {
    super();
    const locked = lock.enabled();
    const act = +lsGet(ACT) || 0;
    if (!locked && lsGet(CERR) == null && sbKeys().length && act && Date.now() - act >= INACTIVO) lsSet(CERR, '');
    const gate = !locked && lsGet(CERR) != null;
    if (gate) sbKeys().forEach((k) => lsSet(k, null));
    this.act = Date.now(); if (!gate) lsSet(ACT, String(this.act));
    const data = locked ? blank() : loadLocal();
    this.cloud = SUPABASE_URL && SUPABASE_ANON_KEY ? { url: SUPABASE_URL, key: SUPABASE_ANON_KEY, builtin: true } : loadCloudCfg();
    this.state = {
      data, locked, gate, gUser: lsGet(CERR) || lsGet('mf-usuario') || '', gPass: '', gErr: '', gBusy: false, gMotivo: 'inactivo', lockPin: '', lockMsg: '', lockErr: false, splash: locked ? false : 'in', tab: 'inicio', sub: 'diario', period: 'q', shown: 0, sysDark: this.sysDark(),
      sheet: false, addCat: 0, mv: { monto: '', nota: '' }, mvTarget: null, mvErr: '', toast: false,
      panel: false, welcome: false, morph: null, cred: false, cf: this.emptyCf(), asist: false, asistStep: 0,
      ed: null, movSel: null, movConfirm: false, vehSel: 0, copied: false,
      sync: { status: this.cloud ? 'idle' : 'off', last: 0, email: '', msg: '' },
      cloudForm: { url: (this.cloud && !this.cloud.builtin && this.cloud.url) || '', key: (this.cloud && !this.cloud.builtin && this.cloud.key) || '', user: '', password: '', password2: '', code: '', modo: 'entrar' }
    };
  }
  /* ---------- ciclo de vida ---------- */
  sysDark() { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; } }
  componentDidMount() {
    try { this.mq = matchMedia('(prefers-color-scheme: dark)'); this.mq.addEventListener('change', (e) => this.setState({ sysDark: e.matches })); } catch (e) {}
    addEventListener('online', () => this.schedulePush(200));
    const toco = () => { if (this.inactiva()) return; const n = Date.now(); if (n - this.act > 3000) { this.act = n; lsSet(ACT, String(n)); } };
    ['pointerdown', 'keydown', 'input', 'scroll', 'touchmove'].forEach((e) => addEventListener(e, toco, { capture: true, passive: true }));
    setInterval(() => this.inactiva(), 10000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.inactiva()) return;
      if (document.visibilityState === 'hidden') { this.hiddenAt = Date.now(); return; }
      if (lock.enabled() && this.dek && !this.state.locked && Date.now() - (this.hiddenAt || Date.now()) > 60000) return this.relock();
      if (!this.state.locked) this.pull();
    });
    this.wasDark = this.isDark();
    setInterval(() => { if (this.isDark() !== this.wasDark) { this.wasDark = this.isDark(); this.forceUpdate(); } }, 60000);
    if (this.state.locked) this.lockPrompt(); else { this.initCloud(); this.boot(); }
  }
  /* ---------- cierre por inactividad ---------- */
  inactiva() {
    if (this.state.gate || this.state.locked) return false;
    const last = Math.max(this.act, +lsGet(ACT) || 0); // otra ventana de la app también cuenta
    if (Date.now() - last < INACTIVO) return false;
    if (lock.enabled() && this.dek) { this.act = Date.now(); lsSet(ACT, String(this.act)); this.relock(); return true; }
    if (!this.session) return false;
    this.cerrar('inactivo'); return true;
  }
  /* sin sesión no hay sincronización: se pide entrar en vez de seguir anotando solo en este equipo */
  pedirEntrada() {
    const s = this.state;
    if (s.gate || s.locked || this.session || !s.data.onboarded || lsGet('mf-sinnube') || sbKeys().length) return;
    lsSet(CERR, lsGet('mf-usuario') || '');
    this.setState({ gate: true, gUser: lsGet('mf-usuario') || '', gPass: '', gErr: '', gMotivo: 'entrar', ed: null, sheet: false, panel: false });
  }
  async cerrar(motivo, global) {
    clearTimeout(this.tp); clearTimeout(this.tq);
    const u = userOf((this.session && this.session.user.email) || '');
    lsSet(CERR, u); if (u) lsSet('mf-usuario', u);
    this.setState({ gate: true, gUser: u, gPass: '', gErr: '', gBusy: false, gMotivo: motivo, home: null, ed: null, sheet: false, panel: false, cred: false, asist: false, movSel: null, pigSel: null, pg: null, crSel: null, cr: null, tjSel: null, tjf: null, ctlWarn: null, mv: { monto: '', nota: '' } });
    try { if (this.sb) await this.sb.auth.signOut({ scope: global ? 'global' : 'local' }); } catch (e) {}
    sbKeys().forEach((k) => lsSet(k, null));
    this.session = null; this.aal2 = false; this.mfaNeed = null; this.enrollInfo = null;
    this.setSync({ status: 'idle', email: '' });
  }
  async abrir() {
    const s = this.state, u = s.gUser.trim().toLowerCase(), err = (m) => this.setState({ gErr: m, gBusy: false });
    if (s.gBusy) return;
    if (!u) return err('Escribe tu usuario.');
    if (!s.gPass) return err('Escribe tu clave.');
    if (!this.sb) return err('No se pudo cargar la conexión. Revisa tu internet y vuelve a abrir la app.');
    this.setState({ gBusy: true, gErr: '' });
    try {
      const res = await this.sb.auth.signInWithPassword({ email: u + USER_DOMAIN, password: s.gPass });
      if (res.error) return err(this.errTxt(res.error));
      this.session = res.data.session; this.aal2 = true;
      this.act = Date.now(); lsSet(ACT, String(this.act)); lsSet(CERR, null); lsSet('mf-usuario', u);
      this.setSync({ email: this.session.user.email });
      this.setState({ gate: false, gPass: '', gBusy: false, tab: 'inicio' });
      await this.afterLogin();
    } catch (e) { if (this.state.gate) err(this.errTxt(e)); }
  }
  /* ---------- bloqueo ---------- */
  lockPrompt() {
    const w = lock.waitMs();
    this.setState({ lockMsg: w > 0 ? 'Demasiados intentos. Espera ' + Math.ceil(w / 1000) + ' s.' : 'Ingresa tu PIN de 6 dígitos', lockErr: w > 0 });
    if (lock.hasBio() && !this.bioTried) { this.bioTried = true; setTimeout(() => this.unlockBio(), 350); }
  }
  relock() {
    this.dek = null; clearTimeout(this.tp);
    this.setState({ locked: true, data: blank(), lockPin: '', pigSel: null, pg: null, sheet: false, panel: false, ed: null, asist: false, cred: false, movSel: null, splash: false });
    this.bioTried = false; this.lockPrompt();
  }
  afterUnlock(res) {
    this.dek = res.dek;
    const first = !this.booted;
    this.setState({ data: normalize(res.data), locked: false, lockPin: '', lockMsg: '', lockErr: false, splash: first ? 'in' : false, shown: 0 }, () => {
      if (first) { this.initCloud(); this.boot(); } else { this.countTo(this.per().total, 0); this.pull(); }
    });
  }
  async pressKey(k) {
    const s = this.state; if (this.unlocking) return;
    if (k === 'del') return this.setState({ lockPin: s.lockPin.slice(0, -1), lockErr: false });
    if (s.lockPin.length >= 6) return;
    const pin = s.lockPin + k; this.setState({ lockPin: pin, lockErr: false });
    if (pin.length < 6) return;
    if (lock.waitMs() > 0) { this.setState({ lockPin: '' }); return this.lockPrompt(); }
    this.unlocking = true; this.setState({ lockMsg: 'Verificando…' });
    try { const res = await lock.unlockPin(pin); this.unlocking = false; this.afterUnlock(res); }
    catch (e) {
      this.unlocking = false; const n = lock.fails(), w = lock.waitMs();
      this.setState({ lockPin: '', lockErr: true, lockMsg: w > 0 ? 'Demasiados intentos. Espera ' + Math.ceil(w / 1000) + ' s.' : 'PIN incorrecto' + (n >= 3 ? ' · intento ' + n : '') });
    }
  }
  async unlockBio() {
    try { const res = await lock.unlockBio(); this.afterUnlock(res); }
    catch (e) { if (this.state.locked) this.setState({ lockMsg: 'Usa tu PIN de 6 dígitos', lockErr: false }); }
  }
  persist(d) {
    if (this.dek) lock.save(this.dek, d).catch(() => {});
    else if (!lock.enabled()) saveLocal(d);
  }
  look() { return CFG[this.state.data.prefs.look] ? this.state.data.prefs.look : 'mr'; }
  isDark() { const t = this.state.data.prefs.theme; return t === 'dark' || (t === 'auto' && (this.state.sysDark || new Date().getHours() >= 18 || new Date().getHours() < 6)); }
  boot() {
    this.booted = true;
    const c = CFG[this.look()];
    clearTimeout(this.t1); clearTimeout(this.t2);
    this.t1 = setTimeout(() => this.setState({ splash: 'out' }), c.splash[0]);
    this.t2 = setTimeout(() => {
      this.setState({ splash: false });
      this.countTo(this.per().total, 0);
      if (!this.state.data.onboarded && !this.state.ed) setTimeout(() => this.openEd('datos', { welcome: true }), 500);
    }, c.splash[1]);
  }
  replay() { cancelAnimationFrame(this.raf); this.setState({ splash: 'in', shown: 0, tab: 'inicio', sheet: false, panel: false }); this.boot(); }
  countTo(target, from) {
    cancelAnimationFrame(this.raf);
    const t0 = performance.now(), d = 1000;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 4);
      this.setState({ shown: Math.round(from + (target - from) * e) });
      if (k < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  toast() { clearTimeout(this.t3); this.setState({ toast: true }); this.t3 = setTimeout(() => this.setState({ toast: false }), 2300); }

  /* ---------- mutaciones ---------- */
  mut(fn, opts) {
    const prev = this.state.data, d = JSON.parse(JSON.stringify(prev));
    fn(d);
    stampDoc(prev, d, this.state.data.prefs.quien || (this.shared() ? this.myName() : ''));
    d.updatedAt = Date.now();
    this.persist(d);
    this.setState({ data: d }, () => { if (opts && opts.recount) this.countTo(this.per().total, this.state.shown); });
    this.schedulePush();
  }
  go(t) {
    if (t === this.state.tab) return;
    if (t === 'inicio') { this.setState({ tab: t, shown: 0 }); this.countTo(this.per().total, 0); } else this.setState({ tab: t });
  }
  setPeriod(id) { this.setState({ period: id }, () => this.countTo(this.per().total, this.state.shown)); }

  /* ---------- periodos ---------- */
  bounds(kind, ref) {
    const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
    if (kind === 'q') {
      if (d <= 15) { const pm = m === 0 ? 11 : m - 1, py = m === 0 ? y - 1 : y; return { from: new Date(y, m, 1), to: new Date(y, m, 15), pf: new Date(py, pm, 16), pt: new Date(py, pm, lastDay(py, pm)), nQ: 1 }; }
      return { from: new Date(y, m, 16), to: new Date(y, m, lastDay(y, m)), pf: new Date(y, m, 1), pt: new Date(y, m, 15), nQ: 1 };
    }
    if (kind === 'm') { const pm = m === 0 ? 11 : m - 1, py = m === 0 ? y - 1 : y; return { from: new Date(y, m, 1), to: new Date(y, m, lastDay(y, m)), pf: new Date(py, pm, 1), pt: new Date(py, pm, lastDay(py, pm)), nQ: 2 }; }
    return { from: new Date(y, 0, 1), to: new Date(y, m, d), pf: new Date(y - 1, 0, 1), pt: new Date(y - 1, m, Math.min(d, lastDay(y - 1, m))), nQ: m * 2 + (d > 15 ? 2 : 1) };
  }
  sumRange(movs, from, to, pred) { const a = iso(from), b = iso(to); let t = 0; for (const x of movs) if (x.fecha >= a && x.fecha <= b && pred(x)) t += x.monto; return t; }
  per(kind) {
    kind = kind || this.state.period;
    const D = this.state.data, now = new Date(), b = this.bounds(kind, now), movs = D.movs;
    const isG = (x) => x.tipo === 'gasto';
    const total = this.sumRange(movs, b.from, b.to, isG), prev = this.sumRange(movs, b.pf, b.pt, isG);
    const cats = ['diario', 'tarjeta', 'vehiculo', 'hogar'].map((c) => this.sumRange(movs, b.from, b.to, (x) => isG(x) && x.cat === c));
    const inc = this.ingresoRange(b.from, kind === 'a' ? now : b.to), ingreso = inc.total;
    const y = now.getFullYear(), m = now.getMonth(), pm = m === 0 ? 11 : m - 1;
    const L = {
      q: { label: 'Esta quincena', range: b.from.getDate() + ' – ' + b.to.getDate() + ' ' + MES[m], lead: 'esta quincena', vs: 'vs quincena anterior', vsLong: 'que la quincena pasada' },
      m: { label: cap(MESL[m]), range: '1 – ' + b.to.getDate() + ' ' + MES[m], lead: 'en ' + MESL[m], vs: 'vs ' + MESL[pm], vsLong: 'que en ' + MESL[pm] },
      a: { label: 'Año ' + y, range: 'ene – ' + MES[m], lead: 'en lo que va de ' + y, vs: 'vs mismo corte ' + (y - 1), vsLong: 'que al mismo corte de ' + (y - 1) }
    }[kind];
    return Object.assign(L, { total, prev, cats, ingreso, ingresoEst: inc.est, from: b.from, to: b.to });
  }

  ctls() {
    const D = this.state.data, now = new Date(), f = fmt;
    const CAT = { todo: 'todos los gastos', diario: 'diario', tarjeta: 'tarjeta', vehiculo: 'vehículo', hogar: 'hogar' };
    return (D.controles || []).map((c) => {
      const b = this.bounds(c.periodo === 'q' ? 'q' : 'm', now);
      const used = this.sumRange(D.movs, b.from, b.to, (x) => x.tipo === 'gasto' && (c.cat === 'todo' || x.cat === c.cat) && (c.quien === 'todos' || x.por === c.quien));
      const pct = c.limite > 0 ? Math.round(used / c.limite * 100) : 0, left = c.limite - used;
      const color = pct >= 100 ? '#e5484d' : pct >= 80 ? '#f5a524' : '#22b573';
      return { id: c.id, raw: c, nombre: c.nombre, usado: used, usadoTxt: f(used), limTxt: f(c.limite), pct, w: Math.min(100, pct), color,
        quienTxt: (c.quien === 'todos' ? 'los dos' : c.quien) + ' · ' + CAT[c.cat || 'todo'] + ' · ' + (c.periodo === 'q' ? 'quincena' : 'mes'),
        estado: pct >= 100 ? 'Te pasaste ' + f(-left) : (pct >= 80 ? 'Ojo: quedan ' + f(left) : 'Quedan ' + f(left)),
        open: () => { this.openEd('controles'); setTimeout(() => this.edEdit(c), 0); } };
    });
  }
  porPersona() {
    const D = this.state.data, P = D.personas || [];
    if (P.length < 2) return '';
    const b = this.bounds('m', new Date()), g = (pred) => this.sumRange(D.movs, b.from, b.to, (x) => x.tipo === 'gasto' && pred(x));
    const parts = P.map((n) => n + ' ' + fmt(g((x) => x.por === n)));
    const sin = g((x) => !x.por || !P.includes(x.por));
    return 'Gastos de ' + MESL[new Date().getMonth()] + ': ' + parts.join(' · ') + (sin > 0 ? ' · sin marcar ' + fmt(sin) : '');
  }
  qIncome(k) {
    const D = this.state.data, by = { salario: 0, extra: 0, otro: 0 };
    for (const x of D.movs) if (x.tipo === 'ingreso' && qk(x.fecha) === k) by[x.sub && by[x.sub] !== undefined ? x.sub : 'otro'] += x.monto;
    const est = by.salario <= 0 && D.perfil.ingresoQuincena > 0;
    return { by, est, total: (by.salario > 0 ? by.salario : D.perfil.ingresoQuincena) + by.extra + by.otro };
  }
  ingresoRange(from, to) {
    let k = qk(iso(to)), end = qk(iso(from)), total = 0, est = false, guard = 0;
    while (guard++ < 60) { const q = this.qIncome(k); total += q.total; est = est || q.est; if (k === end) break; k = qPrev(k); }
    return { total, est };
  }
  /* ---------- movimientos ---------- */
  itemOf(x, c) {
    const D = this.state.data, name = (arr, id) => { const o = arr.find((z) => z.id === id); return o ? o.nombre : '(eliminado)'; };
    let t = x.nota, dest = '';
    if (x.tipo === 'aporte') { dest = x.cerditoId ? name(D.cerditos, x.cerditoId) : 'Ahorro general'; t = (x.nota ? x.nota + ' · ' : (x.monto < 0 ? 'Retiro de ' : 'Aporte a ')) + dest; }
    else if (x.tipo === 'pagoTarjeta') { dest = name(D.tarjetas, x.tarjetaId); t = t || 'Pago de ' + dest; }
    else if (x.tipo === 'ingreso') { t = t || ISUB[x.sub] || 'Ingreso'; dest = ISUB[x.sub] || 'Otros ingresos'; }
    else {
      if (x.tarjetaId) dest = name(D.tarjetas, x.tarjetaId);
      if (x.vehiculoId) dest = name(D.vehiculos, x.vehiculoId);
      t = t || { diario: 'Gasto diario', tarjeta: 'Compra con tarjeta', vehiculo: 'Gasto del vehículo', hogar: 'Hogar' }[x.cat] || 'Gasto';
    }
    const today = iso(new Date()), yest = iso(new Date(Date.now() - 864e5));
    const dt = x.fecha === today ? 'Hoy' : (x.fecha === yest ? 'Ayer' : dayTxt(x.fecha));
    const hr = x.ts && x.fecha === today ? ' · ' + pad(new Date(x.ts).getHours()) + ':' + pad(new Date(x.ts).getMinutes()) : '';
    const sign = x.tipo === 'ingreso' ? '+' : (x.tipo === 'aporte' ? (x.monto < 0 ? '←' : '→') : '−');
    const vTxt = c.vPre === 'minus' ? sign + ' ' + fmt(x.monto) : (c.vPre === 'minus2' ? sign + fmt(x.monto).slice(1) : (sign === '−' ? fmt(x.monto) : sign + ' ' + fmt(x.monto)));
    const cat = x.tipo === 'aporte' ? 'Cerdito' : (x.tipo === 'ingreso' ? 'Ingreso' : (x.tipo === 'pagoTarjeta' ? 'Pago tarjeta' : CAT_NAME[x.cat]));
    const ci = x.tipo === 'gasto' ? CAT_IDX[x.cat] : (x.tipo === 'aporte' ? 0 : 3);
    const cq = x.cuotas > 1 ? ' · ' + x.cuotas + ' cuotas' : '', por = x.por && this.dos() ? ' · ' + x.por : '';
    return { id: x.id, dest, t, s: dt + hr + (dest && x.tipo === 'gasto' ? ' · ' + dest : '') + cq + por, v: x.monto, vTxt, cat, color: (x.tipo === 'aporte' ? c.pig : c.cat)[ci], open: () => this.setState({ movSel: x.id, movConfirm: false }) };
  }
  sortMovs(arr) { return arr.slice().sort((a, b) => (b.fecha + (b.ts || 0)).localeCompare(a.fecha + (a.ts || 0)) || (b.ts || 0) - (a.ts || 0)); }
  saveMov() {
    const s = this.state, map = ADD_MAP[s.addCat], monto = num(s.mv.monto), D = s.data;
    if (!(monto > 0)) return this.setState({ mvErr: 'Escribe el monto.' });
    const opts = map.need === 'isub' ? ISUB_OPTS : (map.need === 'ahorro' ? [{ id: '', nombre: 'Ahorro general' }].concat(D.cerditos) : (map.need ? D[map.need] : []));
    let target = s.mvTarget != null && opts.some((o) => o.id === s.mvTarget) ? s.mvTarget : (opts[0] && opts[0].id);
    if (map.need && !map.optional && !target) return this.setState({ mvErr: { tarjetas: 'Primero agrega una tarjeta en Ajustes → Tarjetas.', cerditos: 'Primero crea un cerdito en Ajustes → Cerditos.' }[map.need] });
    const mov = { id: uid(), fecha: iso(new Date()), ts: Date.now(), tipo: map.tipo, cat: map.cat, monto, nota: s.mv.nota.trim() };
    if (map.need === 'tarjetas') mov.tarjetaId = target;
    if (map.tipo === 'gasto' && map.cat === 'tarjeta' && (s.mvCuotas || 1) > 1) mov.cuotas = s.mvCuotas;
    if (map.need === 'vehiculos' && target) mov.vehiculoId = target;
    if (map.need === 'ahorro' && target) mov.cerditoId = target;
    if (map.need === 'isub') mov.sub = target || 'extra';
    this.setState({ sheet: false, mv: { monto: '', nota: '' }, mvErr: '', mvCuotas: 1 });
    this.mut((d) => d.movs.push(mov), { recount: true });
    this.toast();
    if (mov.tipo === 'gasto') {
      const me = this.state.data.prefs.quien;
      const hit = this.ctls().filter((c) => (c.raw.cat === 'todo' || c.raw.cat === mov.cat) && (c.raw.quien === 'todos' || c.raw.quien === me) && c.pct >= 80).sort((a, b) => b.pct - a.pct)[0];
      if (hit) { clearTimeout(this.tw); this.setState({ ctlWarn: { txt: hit.nombre + ': ' + hit.estado.toLowerCase() + ' (' + hit.pct + '% del límite)', color: hit.color } }); this.tw = setTimeout(() => this.setState({ ctlWarn: null }), 5000); }
    }
  }
  delMov(id) { this.mut((d) => { d.movs = d.movs.filter((x) => x.id !== id); }, { recount: true }); this.setState({ movSel: null, movConfirm: false }); }

  /* ---------- editor genérico ---------- */
  openEd(kind, extra) { this.setState({ ed: Object.assign({ kind, editId: null, form: this.edDefaults(kind), err: '', confirm: null, welcome: false }, extra || {}), panel: false, sheet: false }); }
  edDefaults(kind) {
    const P = this.state.data.perfil;
    return {
      perfil: { nombre: P.nombre, ingresoQuincena: P.ingresoQuincena ? String(P.ingresoQuincena) : '' },
      tarjetas: { nombre: '', ult4: '', cupo: '', usadoInicial: '', cuotaIni: '', corte: '', pago: '' },
      vehiculos: { nombre: '', tipo: 'moto', km: '', aceiteKm: '', aceiteCada: '', soat: '' },
      cerditos: { nombre: '', meta: '', inicial: '', fecha: '' },
      creditos: {}, pareja: (() => {
        const D = this.state.data, P = D.personas || [], h = this.state.home || {}, yo = this.myNameUser(), otro = h.role === 'member' ? D.perfil.nombre : ((h.members || [])[0] || {}).nombre;
        const L = P.length ? P : [yo, otro].filter(Boolean).length ? [yo, otro].filter(Boolean) : [D.perfil.nombre];
        return { p1: L[0] || '', p2: L[1] || '', quien: D.prefs.quien || (L.includes(yo) ? yo : '') };
      })(), fijos: { nombre: '', tipo: 'vivienda', monto: '', dia: '', quien: 'todos' }, sueldos: this.sueldoForm(mesDe(new Date())), pagarFijo: {}, clave: { c1: '', c2: '' }, controles: { nombre: '', cat: 'todo', limite: '', quien: 'todos', periodo: 'm' }, datos: {}, ahorro: { monto: '', destino: '', nota: '' }, meta: { metaMensual: this.state.data.metaMensual ? String(this.state.data.metaMensual) : '' }, seguridad: { pin: '', pin2: '', pinOld: '' },
      ingresos: this.incForm(qk(iso(new Date())))
    }[kind];
  }
  incForm(k) { const q = this.qIncome(k), S = (x) => (x > 0 ? String(x) : ''); return { q: k, salario: S(q.by.salario), extra: S(q.by.extra), otro: S(q.by.otro) }; }
  sueldoForm(mk) {
    const S = (x) => (x > 0 ? String(x) : ''), o = { mk };
    sueldosMes(this.state.data, mk).forEach((p, i) => { o['q1_' + i] = S(p.q1); o['q2_' + i] = S(p.q2); o['ex_' + i] = S(p.extra); });
    return o;
  }
  /* ---------- pagos del mes ---------- */
  openPago(p) {
    if (p.clase === 'credito') return this.openCr(p.id, 'cuota');
    if (p.clase === 'tarjeta') return this.openTj(p.id);
    this.openEd('pagarFijo', { fijoId: p.id, form: { monto: String(p.monto || ''), fecha: iso(new Date()) } });
  }
  setEdF(k, v) { const ed = this.state.ed; this.setState({ ed: Object.assign({}, ed, { form: Object.assign({}, ed.form, { [k]: v }), err: '' }) }); }
  edSave() {
    const ed = this.state.ed, f = ed.form, k = ed.kind;
    const err = (m) => this.setState({ ed: Object.assign({}, ed, { err: m }) });
    if (k === 'perfil') {
      if (!f.nombre.trim()) return err('Escribe tu nombre.');
      this.mut((d) => { d.perfil.nombre = f.nombre.trim(); d.perfil.ingresoQuincena = num(f.ingresoQuincena); }, { recount: true });
      if (ed.welcome) return this.finishWelcome();
      return this.setState({ ed: null });
    }
    if (k === 'creditos') return this.setState({ ed: null, cred: true });
    if (k === 'ahorro') {
      const monto = num(f.monto);
      if (!(monto > 0)) return err('Escribe cuánto ahorraste.');
      this.mut((d) => d.movs.push(Object.assign({ id: uid(), fecha: iso(new Date()), ts: Date.now(), tipo: 'aporte', cat: 'cerdito', monto, nota: f.nota.trim() || 'Ahorro' }, f.destino ? { cerditoId: f.destino } : {})));
      return this.setState({ ed: Object.assign({}, ed, { form: { monto: '', destino: f.destino, nota: '' }, err: '', ok: 'Guardado: ' + fmt(monto) + '. Cuenta para tu meta del mes y del año.' }) });
    }
    if (k === 'pareja') {
      const names = [f.p1, f.p2].map((x) => String(x || '').trim()).filter(Boolean);
      if (!names.length) return err('Escribe al menos un nombre.');
      if (!f.quien || !names.includes(f.quien)) return err('Toca quién usa este celular.');
      const antes = this.state.data.personas || [], cam = {};
      if (antes.length === names.length) antes.forEach((n, i) => { if (n !== names[i] && !names.includes(n)) cam[n] = names[i]; });
      this.mut((d) => {
        if (Object.keys(cam).length) { d.movs.forEach((x) => { if (cam[x.de]) x.de = cam[x.de]; if (cam[x.por]) x.por = cam[x.por]; }); d.controles.concat(d.fijos).forEach((x) => { if (cam[x.quien]) x.quien = cam[x.quien]; }); }
        d.personas = names; d.prefs = Object.assign({}, d.prefs, { quien: f.quien }); });
      return this.setState({ ed: null });
    }
    if (k === 'fijos') {
      if (!f.nombre.trim()) return err('Escribe qué pagan, por ejemplo "Arriendo".');
      if (!(num(f.monto) > 0)) return err('Escribe cuánto vale al mes.');
      const item = { nombre: f.nombre.trim(), tipo: f.tipo, monto: num(f.monto), dia: Math.min(31, Math.round(num(f.dia))), quien: f.quien || 'todos' }, id = ed.editId;
      this.mut((d) => { if (id) d.fijos = d.fijos.map((o) => (o.id === id ? Object.assign({}, o, item) : o)); else d.fijos.push(Object.assign({ id: uid() }, item)); });
      return this.setState({ ed: Object.assign({}, ed, { editId: null, form: this.edDefaults(k), err: '', ok: item.nombre + ' guardado.' }) });
    }
    if (k === 'pagarFijo') {
      const x = this.state.data.fijos.find((o) => o.id === ed.fijoId), mk = mesDe(new Date()); if (!x) return this.setState({ ed: null });
      if (!(num(f.monto) > 0)) return err('Escribe cuánto pagaron.');
      const fecha = f.fecha || iso(new Date());
      this.mut((d) => { d.movs = d.movs.filter((m) => !(m.fijoId === x.id && m.fijoMes === mk)); d.movs.push({ id: uid(), fecha, ts: Date.now(), tipo: 'gasto', cat: 'hogar', monto: num(f.monto), nota: x.nombre, fijoId: x.id, fijoMes: mk }); }, { recount: true });
      this.setState({ ed: null }); return this.toast();
    }
    if (k === 'sueldos') {
      const P = personasDe(this.state.data);
      this.mut((d) => P.forEach((n, i) => ponerSueldo(d, f.mk, n, { q1: num(f['q1_' + i]), q2: num(f['q2_' + i]), extra: num(f['ex_' + i]) }, new Date(), uid)), { recount: true });
      return this.setState({ ed: Object.assign({}, ed, { err: '', ok: 'Sueldos de ' + MESL[+f.mk.slice(5) - 1] + ' guardados.' }) });
    }
    if (k === 'controles') {
      if (!f.nombre.trim()) return err('Ponle un nombre al control, ej. "Mercado".');
      if (!(num(f.limite) > 0)) return err('Escribe el límite de gasto.');
      const item = { nombre: f.nombre.trim(), cat: f.cat || 'todo', limite: num(f.limite), quien: f.quien || 'todos', periodo: f.periodo === 'q' ? 'q' : 'm' };
      const id = ed.editId;
      this.mut((d) => { if (id) d.controles = d.controles.map((o) => (o.id === id ? Object.assign({}, o, item) : o)); else d.controles.push(Object.assign({ id: uid() }, item)); });
      return this.setState({ ed: Object.assign({}, ed, { editId: null, form: this.edDefaults(k), err: '', ok: 'Control guardado.' }) });
    }
    if (k === 'meta') {
      if (!(num(f.metaMensual) > 0)) return err('Escribe cuánto quieres ahorrar al mes.');
      this.mut((d) => { d.metaMensual = num(f.metaMensual); d.plan = 'custom'; });
      return this.setState({ ed: null });
    }
    if (k === 'ingresos') {
      const key = f.q, [from] = qBounds(key), cur = this.qIncome(key).by;
      const today = new Date(), fecha = qk(iso(today)) === key ? iso(today) : iso(from);
      const nv = { salario: num(f.salario), extra: num(f.extra), otro: num(f.otro) };
      this.mut((d) => {
        for (const sub of ['salario', 'extra', 'otro']) {
          if (nv[sub] === cur[sub]) continue;
          d.movs = d.movs.filter((x) => !(x.tipo === 'ingreso' && qk(x.fecha) === key && (x.sub || 'otro') === sub));
          if (nv[sub] > 0) d.movs.push({ id: uid(), fecha, ts: Date.now(), tipo: 'ingreso', cat: 'ingreso', sub, monto: nv[sub], nota: ISUB[sub] + ' ' + qLabel(key) });
        }
      }, { recount: true });
      return this.setState({ ed: Object.assign({}, ed, { err: '', ok: 'Guardado: ' + qLabel(key) + ' = ' + fmt((nv.salario || 0) + nv.extra + nv.otro) }) });
    }
    if (k === 'seguridad') return this.secSave();
    if (k === 'clave') return this.cambiarClave();
    if (k === 'datos') return this.cloudSubmit();
    let item;
    if (k === 'tarjetas') {
      if (!f.nombre.trim()) return err('Ponle un nombre a la tarjeta.');
      if (!(num(f.cupo) > 0)) return err('Escribe el cupo de la tarjeta.');
      item = { nombre: f.nombre.trim(), ult4: String(f.ult4).replace(/\D/g, '').slice(-4), cupo: num(f.cupo), usadoInicial: num(f.usadoInicial), cuotaIni: num(f.cuotaIni), corte: Math.min(31, Math.max(0, Math.round(num(f.corte)))), pago: Math.min(31, Math.max(0, Math.round(num(f.pago)))) };
    }
    if (k === 'vehiculos') {
      if (!f.nombre.trim()) return err('Ponle un nombre, por ejemplo "Mi moto".');
      const cada = num(f.aceiteCada) || (f.tipo === 'carro' ? 5000 : 3000);
      item = { nombre: f.nombre.trim(), tipo: f.tipo, km: num(f.km), aceiteKm: num(f.aceiteKm), aceiteCada: cada, soat: f.soat || '' };
    }
    if (k === 'cerditos') {
      if (!f.nombre.trim()) return err('Ponle un nombre al cerdito.');
      if (!(num(f.meta) > 0)) return err('Escribe cuánto quieres ahorrar.');
      item = { nombre: f.nombre.trim(), meta: num(f.meta), inicial: num(f.inicial), fecha: f.fecha || '' };
    }
    const id = ed.editId;
    this.mut((d) => {
      if (id) d[k] = d[k].map((o) => (o.id === id ? Object.assign({}, o, item) : o));
      else d[k].push(Object.assign({ id: uid() }, item));
    });
    this.setState({ ed: Object.assign({}, ed, { editId: null, form: this.edDefaults(k), err: '' }) });
  }
  edEdit(o) {
    const k = this.state.ed.kind, S = (x) => (x ? String(x) : '');
    const form = k === 'fijos' ? { nombre: o.nombre, tipo: o.tipo || 'otro', monto: S(o.monto), dia: S(o.dia), quien: o.quien || 'todos' }
      : k === 'controles' ? { nombre: o.nombre, cat: o.cat || 'todo', limite: S(o.limite), quien: o.quien || 'todos', periodo: o.periodo || 'm' }
      : k === 'tarjetas' ? { nombre: o.nombre, ult4: o.ult4 || '', cupo: S(o.cupo), usadoInicial: S(o.usadoInicial), cuotaIni: S(o.cuotaIni), corte: S(o.corte), pago: S(o.pago) }
      : k === 'vehiculos' ? { nombre: o.nombre, tipo: o.tipo || 'moto', km: S(o.km), aceiteKm: S(o.aceiteKm), aceiteCada: S(o.aceiteCada), soat: o.soat || '' }
      : { nombre: o.nombre, meta: S(o.meta), inicial: S(o.inicial), fecha: o.fecha || '' };
    this.setState({ ed: Object.assign({}, this.state.ed, { editId: o.id, form, err: '' }) });
  }
  edDel(id) {
    const ed = this.state.ed;
    if (ed.confirm !== id) return this.setState({ ed: Object.assign({}, ed, { confirm: id }) });
    this.mut((d) => { d[ed.kind] = d[ed.kind].filter((o) => o.id !== id); }, { recount: true });
    this.setState({ ed: Object.assign({}, this.state.ed, { confirm: null, editId: ed.editId === id ? null : ed.editId }) });
  }
  async secSave() {
    const ed = this.state.ed, f = ed.form, err = (m) => this.setState({ ed: Object.assign({}, this.state.ed, { err: m, ok: '', busy: false }) });
    const six = (p) => /^\d{6}$/.test(p);
    if (!lock.enabled()) {
      if (!six(f.pin)) return err('El PIN debe tener exactamente 6 números.');
      if (/^(\d)\1{5}$/.test(f.pin) || '0123456789'.includes(f.pin) || '9876543210'.includes(f.pin)) return err('Ese PIN es muy fácil de adivinar. Evita repetidos y secuencias.');
      if (f.pin !== f.pin2) return err('Los PIN no coinciden.');
      this.setState({ ed: Object.assign({}, ed, { busy: true, err: '' }) });
      this.dek = await lock.enable(f.pin, this.state.data);
      try { localStorage.removeItem(KEY); } catch (e) {}
      this.lastPin = f.pin;
      const bio = await lock.bioSupported();
      return this.setState({ ed: Object.assign({}, this.state.ed, { busy: false, form: { pin: '', pin2: '', pinOld: '' }, ok: 'Bloqueo activado. Tus datos quedaron cifrados en este teléfono.' + (bio ? ' Ya puedes activar huella / Face ID.' : ''), bioOk: bio }) });
    }
    if (!six(f.pinOld)) return err('Escribe tu PIN actual.');
    if (!six(f.pin) || f.pin !== f.pin2) return err('Escribe el PIN nuevo dos veces (6 números).');
    this.setState({ ed: Object.assign({}, ed, { busy: true, err: '' }) });
    try { await lock.changePin(f.pinOld, f.pin); this.lastPin = f.pin; this.setState({ ed: Object.assign({}, this.state.ed, { busy: false, form: { pin: '', pin2: '', pinOld: '' }, ok: 'PIN cambiado.' }) }); }
    catch (e) { err('El PIN actual no es correcto.'); }
  }
  async secBio() {
    const ed = this.state.ed, err = (m) => this.setState({ ed: Object.assign({}, this.state.ed, { err: m, ok: '' }) });
    if (lock.hasBio()) { lock.disableBio(); return this.setState({ ed: Object.assign({}, ed, { ok: 'Huella / Face ID desactivado.', err: '' }) }); }
    const pin = this.lastPin || ed.form.pinOld;
    if (!/^\d{6}$/.test(pin || '')) return err('Escribe tu PIN actual arriba y vuelve a tocar este botón.');
    try { await lock.enableBio(pin); this.setState({ ed: Object.assign({}, this.state.ed, { ok: 'Listo: podrás abrir la app con huella / Face ID.', err: '' }) }); }
    catch (e) { err(e && e.message === 'noprf' ? 'Este teléfono o navegador no permite desbloquear datos cifrados con huella. Seguirás usando el PIN.' : 'No se pudo activar la huella / Face ID. Intenta de nuevo.'); }
  }
  async secDisable() {
    const ed = this.state.ed, pin = ed.form.pinOld;
    if (!ed.confirmOff) return this.setState({ ed: Object.assign({}, ed, { confirmOff: true, err: 'Escribe tu PIN actual y toca de nuevo "Quitar bloqueo". Tus datos quedarán sin cifrar en el teléfono.' }) });
    try { const data = await lock.disable(pin); this.dek = null; saveLocal(normalize(data)); this.setState({ ed: Object.assign({}, this.state.ed, { confirmOff: false, err: '', ok: 'Bloqueo desactivado.' }) }); }
    catch (e) { this.setState({ ed: Object.assign({}, this.state.ed, { err: 'PIN incorrecto.' }) }); }
  }
  openPig(id) {
    const g = this.state.data.cerditos.find((x) => x.id === id); if (!g) return;
    this.setState({ pigSel: id, pg: { monto: '', nota: '', nombre: g.nombre, meta: String(g.meta || ''), fecha: g.fecha || '', err: '', ok: '', confirmDel: false, confirmMov: null }, sheet: false, panel: false, ed: null });
  }
  setPg(o) { this.setState({ pg: Object.assign({}, this.state.pg, o) }); }
  pigMove(sign) {
    const pg = this.state.pg, id = this.state.pigSel, monto = num(pg.monto);
    if (!(monto > 0)) return this.setPg({ err: 'Escribe el monto.', ok: '' });
    const g = this.state.data.cerditos.find((x) => x.id === id);
    if (sign < 0) {
      const saldo = (g.inicial || 0) + this.state.data.movs.filter((x) => x.tipo === 'aporte' && x.cerditoId === id).reduce((a, x) => a + x.monto, 0);
      if (monto > saldo) return this.setPg({ err: 'No puedes retirar más de lo ahorrado (' + fmt(saldo) + ').', ok: '' });
    }
    this.mut((d) => d.movs.push({ id: uid(), fecha: iso(new Date()), ts: Date.now(), tipo: 'aporte', cat: 'cerdito', monto: sign * monto, nota: pg.nota.trim() || (sign > 0 ? 'Abono' : 'Retiro'), cerditoId: id }));
    this.setPg({ monto: '', nota: '', err: '', ok: (sign > 0 ? 'Abonaste ' : 'Retiraste ') + fmt(monto) + '.' });
  }
  pigSave() {
    const pg = this.state.pg, id = this.state.pigSel;
    if (!pg.nombre.trim()) return this.setPg({ err: 'El cerdito necesita un nombre.', ok: '' });
    if (!(num(pg.meta) > 0)) return this.setPg({ err: 'Escribe la meta de ahorro.', ok: '' });
    this.mut((d) => { d.cerditos = d.cerditos.map((x) => (x.id === id ? Object.assign({}, x, { nombre: pg.nombre.trim(), meta: num(pg.meta), fecha: pg.fecha || '' }) : x)); });
    this.setPg({ err: '', ok: 'Cambios guardados.' });
  }
  pigDelete() {
    const pg = this.state.pg, id = this.state.pigSel;
    if (!pg.confirmDel) return this.setPg({ confirmDel: true, err: 'Toca otra vez para eliminar el cerdito. Sus abonos se borrarán del historial.', ok: '' });
    this.mut((d) => { d.cerditos = d.cerditos.filter((x) => x.id !== id); d.movs = d.movs.filter((x) => !(x.tipo === 'aporte' && x.cerditoId === id)); }, { recount: true });
    this.setState({ pigSel: null, pg: null });
  }
  pigView() {
    const s = this.state, D = s.data, id = s.pigSel, g = D.cerditos.find((x) => x.id === id), pg = s.pg;
    if (!g || !pg) return null;
    const ap = this.sortMovs(D.movs.filter((x) => x.tipo === 'aporte' && x.cerditoId === id));
    const amt = (g.inicial || 0) + ap.reduce((a, x) => a + x.monto, 0), pct = g.meta > 0 ? Math.max(0, Math.min(100, Math.round(amt / g.meta * 100))) : 0;
    const quick = [50000, 100000, 200000, 500000].map((v) => ({ label: short(v).replace('K', ' mil').replace('M', ' M'), pick: () => this.setPg({ monto: String(v), err: '' }) }));
    const n = (v) => num(v);
    return { name: g.nombre, amt: fmt(amt), goal: fmt(g.meta), when: g.fecha ? MES[+g.fecha.slice(5, 7) - 1] + ' ' + g.fecha.slice(0, 4) : 'sin fecha', pct, pctTxt: pct + '%', faltan: fmt(Math.max(0, g.meta - amt)),
      monto: n(pg.monto) > 0 ? miles(n(pg.monto)) : '', nota: pg.nota, quick,
      setMonto: (e) => this.setPg({ monto: e.target.value.replace(/\D/g, ''), err: '', ok: '' }), setNota: (e) => this.setPg({ nota: e.target.value }),
      abonar: () => this.pigMove(1), retirar: () => this.pigMove(-1),
      hasErr: !!pg.err, err: pg.err, hasOk: !!pg.ok, ok: pg.ok,
      movs: ap.slice(0, 40).map((x) => ({ vTxt: (x.monto < 0 ? '− ' : '+ ') + fmt(Math.abs(x.monto)) + (x.nota ? ' · ' + x.nota : ''), sub: dayTxt(x.fecha) + ' ' + x.fecha.slice(0, 4), color: x.monto < 0 ? '#e5484d' : '#22b573',
        delTxt: pg.confirmMov === x.id ? '¿Seguro?' : 'Borrar', delCls: pg.confirmMov === x.id ? 'danger' : '',
        del: () => { if (this.state.pg.confirmMov !== x.id) return this.setPg({ confirmMov: x.id }); this.mut((d) => { d.movs = d.movs.filter((m) => m.id !== x.id); }); this.setPg({ confirmMov: null, ok: 'Movimiento borrado.', err: '' }); } })),
      noMovs: !ap.length && !(g.inicial > 0),
      fNombre: pg.nombre, fMeta: n(pg.meta) > 0 ? miles(n(pg.meta)) : '', fFecha: pg.fecha,
      setNombre: (e) => this.setPg({ nombre: e.target.value, err: '', ok: '' }), setMeta: (e) => this.setPg({ meta: e.target.value.replace(/\D/g, ''), err: '', ok: '' }), setFecha: (e) => this.setPg({ fecha: e.target.value, ok: '' }),
      guardar: () => this.pigSave(), eliminar: () => this.pigDelete(), delPigTxt: pg.confirmDel ? 'Confirmar: eliminar cerdito' : 'Eliminar cerdito',
      close: () => this.setState({ pigSel: null, pg: null }) };
  }
  openTj(id) {
    const t = this.state.data.tarjetas.find((x) => x.id === id); if (!t) return;
    this.setState({ tjSel: id, tjf: { monto: '', fecha: iso(new Date()), err: '', ok: '' }, sheet: false, panel: false, ed: null });
  }
  setTjf(o) { this.setState({ tjf: Object.assign({}, this.state.tjf, o) }); }
  tjPagar() {
    const id = this.state.tjSel, D = this.state.data, t = D.tarjetas.find((x) => x.id === id), cc = cardCalc(t, D.movs, iso(new Date())), f = this.state.tjf;
    const monto = num(f.monto) || Math.round(cc.falta);
    if (!(monto > 0)) return this.setTjf({ err: 'Escribe cuánto pagaste.', ok: '' });
    this.mut((d) => d.movs.push({ id: uid(), fecha: f.fecha || iso(new Date()), ts: Date.now(), tipo: 'pagoTarjeta', cat: 'tarjeta', monto, nota: '', tarjetaId: id }), { recount: true });
    this.setTjf({ monto: '', err: '', ok: 'Pago de ' + fmt(monto) + ' registrado. Tu deuda baja y el cupo se libera.' });
  }
  tjView() {
    const s = this.state, D = s.data, id = s.tjSel, t = D.tarjetas.find((x) => x.id === id), tf = s.tjf;
    if (!t || !tf) return null;
    const today = iso(new Date()), cc = cardCalc(t, D.movs, today), f = fmt, n = num(tf.monto);
    const dd = (d) => dayTxt(d);
    const pagoD = nextDayOfMonth(t.pago, new Date());
    const hist = this.sortMovs(D.movs.filter((x) => x.tarjetaId === id)).slice(0, 40);
    return { name: t.nombre + (t.ult4 ? ' •• ' + t.ult4 : ''), sub: 'Cupo ' + f(t.cupo) + ' · corte ' + (t.corte ? 'el ' + t.corte : 'fin de mes') + (t.pago ? ' · pago el ' + t.pago : ''),
      falta: f(cc.falta), faltaLbl: cc.falta > 0 ? 'por pagar' + (pagoD ? ' antes del ' + pagoD.getDate() + ' ' + MES[pagoD.getMonth()] : '') : (cc.pagoMes > 0 ? '¡extracto pagado!' : 'nada por pagar de este corte'),
      extTxt: 'Extracto del ' + dd(cc.lc) + ': ' + f(cc.pagoMes) + (cc.pagadoPeriodo > 0 ? ' · ya pagaste ' + f(cc.pagadoPeriodo) : ''),
      deuda: f(cc.used), disp: f(Math.max(0, t.cupo - cc.used)), proximo: f(cc.proximo), ncTxt: 'corte ' + dd(cc.nc), pendiente: f(cc.pendiente),
      w: t.cupo > 0 ? Math.min(100, Math.round(cc.used / t.cupo * 100)) : 0,
      hasInicial: (t.usadoInicial || 0) > 0, inicialTxt: 'Tu deuda inicial (' + f(t.usadoInicial) + ') no tiene cuotas registradas: súmale lo que diga tu extracto.',
      monto: n > 0 ? miles(n) : '', ph: cc.falta > 0 ? miles(Math.round(cc.falta)) : '0', fecha: tf.fecha,
      setMonto: (e) => this.setTjf({ monto: e.target.value.replace(/\D/g, ''), err: '', ok: '' }), setFecha: (e) => this.setTjf({ fecha: e.target.value }),
      quick: [['Pago del mes', Math.round(cc.falta)], ['Toda la deuda', Math.round(cc.used)]].filter((q) => q[1] > 0).map(([l, v]) => ({ label: l, pick: () => this.setTjf({ monto: String(v), err: '', ok: '' }) })),
      pagar: () => this.tjPagar(), hasErr: !!tf.err, err: tf.err, hasOk: !!tf.ok, ok: tf.ok,
      dif: cc.dif.filter((o) => o.n > 1 && o.fact < o.n).map((o) => ({ name: o.x.nota || 'Compra', sub: 'Cuota ' + Math.max(1, o.fact) + ' de ' + o.n + (o.fact === 0 ? ' (llega en el próximo corte)' : '') + ' · ' + dd(o.x.fecha), cuota: f(o.cuota) + '/mes', falta: 'faltan ' + f(o.falta), w: Math.round(o.fact / o.n * 100) })),
      noDif: !cc.dif.some((o) => o.n > 1 && o.fact < o.n),
      hist: hist.map((x) => ({ t: x.tipo === 'pagoTarjeta' ? 'Pago' : (x.nota || 'Compra'), sub: dd(x.fecha) + ' ' + x.fecha.slice(0, 4) + (x.cuotas > 1 ? ' · ' + x.cuotas + ' cuotas' : '') + (x.por && this.dos() ? ' · ' + x.por : ''), v: (x.tipo === 'pagoTarjeta' ? '+ ' : '− ') + f(x.monto), color: x.tipo === 'pagoTarjeta' ? '#22b573' : 'inherit' })),
      noHist: !hist.length,
      editar: () => { this.setState({ tjSel: null, tjf: null }); this.openEd('tarjetas'); setTimeout(() => this.edEdit(t), 0); },
      close: () => this.setState({ tjSel: null, tjf: null }) };
  }
  openCr(id, tab) {
    const c = this.state.data.creditos.find((x) => x.id === id); if (!c) return;
    this.setState({ crSel: id, cr: { tab: tab || 'cuota', pMonto: '', pFecha: iso(new Date()), pGasto: true, confirmPago: null, monto: '', modo: 'plazo', gasto: true, fecha: iso(new Date()), err: '', ok: '', confirmDel: false, confirmAb: null,
      name: c.name, cMonto: String(c.monto), cargos: c.cargos ? String(Math.round(c.cargos)) : '', tasa: String(c.tasa).replace('.', ','), tipo: c.tipo, plazo: String(c.plazo), inicio: c.inicio }, sheet: false, panel: false, ed: null });
  }
  setCr(o) { this.setState({ cr: Object.assign({}, this.state.cr, o) }); }
  crAbono() {
    const cr = this.state.cr, id = this.state.crSel, monto = num(cr.monto);
    const c = this.state.data.creditos.find((x) => x.id === id), x = credCalc(c, new Date());
    if (!(monto > 0)) return this.setCr({ err: 'Escribe cuánto vas a abonar.', ok: '' });
    if (x.saldo <= 0) return this.setCr({ err: 'Este crédito ya está pagado.', ok: '' });
    if (monto > x.saldo + 1) return this.setCr({ err: 'El abono supera el saldo (' + fmt(x.saldo) + '). Si quieres pagarlo todo, abona ' + fmt(Math.ceil(x.saldo)) + '.', ok: '' });
    const abId = uid(), fecha = cr.fecha || iso(new Date());
    this.mut((d) => {
      d.creditos = d.creditos.map((k) => (k.id === id ? Object.assign({}, k, { abonos: (k.abonos || []).concat([{ id: abId, fecha, ts: Date.now(), monto, modo: cr.modo }]) }) : k));
      if (cr.gasto) d.movs.push({ id: uid(), fecha, ts: Date.now(), tipo: 'gasto', cat: 'hogar', monto, nota: 'Abono a ' + c.name, credId: id, abonoId: abId });
    });
    const y = credCalc(this.state.data.creditos.find((k) => k.id === id), new Date());
    const msg = cr.modo === 'plazo' ? (y.mesesAhorro > x.mesesAhorro ? 'Terminas en ' + y.endTxt + ' (' + (y.mesesAhorro - x.mesesAhorro) + ' meses antes).' : 'Terminas en ' + y.endTxt + '.') : 'Tu nueva cuota: ' + fmt(y.cuota) + '.';
    this.setCr({ monto: '', err: '', ok: 'Abonaste ' + fmt(monto) + '. ' + msg + ' Ahorras ' + fmt(y.intAhorro - x.intAhorro) + ' en intereses.' });
  }
  crPagar() {
    const cr = this.state.cr, id = this.state.crSel, c = this.state.data.creditos.find((x) => x.id === id), x = credCalc(c, new Date());
    const monto = num(cr.pMonto) || Math.round(x.cuotaTot || x.cuota), fecha = cr.pFecha || iso(new Date()), mes = fecha.slice(0, 7);
    if (!(monto > 0)) return this.setCr({ err: 'Escribe cuánto pagaste.', ok: '' });
    if ((c.pagos || []).some((p) => p.mes === mes)) return this.setCr({ err: 'Ya registraste la cuota de ' + MESL[+mes.slice(5) - 1] + '. Si pagaste de más, usa la pestaña Abonar.', ok: '' });
    const pid = uid();
    this.mut((d) => {
      d.creditos = d.creditos.map((k) => (k.id === id ? Object.assign({}, k, { pagos: (k.pagos || []).concat([{ id: pid, fecha, mes, monto, ts: Date.now() }]) }) : k));
      if (cr.pGasto) d.movs.push({ id: uid(), fecha, ts: Date.now(), tipo: 'gasto', cat: 'hogar', monto, nota: 'Cuota ' + c.name, credId: id, pagoId: pid });
    });
    this.setCr({ pMonto: '', err: '', ok: 'Pago de ' + fmt(monto) + ' registrado (cuota de ' + MESL[+mes.slice(5) - 1] + ').' + (cr.pGasto ? ' Ya cuenta en tus gastos.' : '') });
  }
  crSave() {
    const cr = this.state.cr, id = this.state.crSel, monto = num(cr.cMonto), tasa = parseFloat(String(cr.tasa).replace(',', '.')), plazo = Math.round(num(cr.plazo));
    if (!(monto > 0 && tasa > 0 && plazo > 0 && /^\d{4}-\d{2}$/.test(cr.inicio))) return this.setCr({ err: 'Revisa monto, tasa, plazo y fecha de inicio.', ok: '' });
    this.mut((d) => { d.creditos = d.creditos.map((k) => (k.id === id ? Object.assign({}, k, { name: cr.name.trim() || 'Mi crédito', monto, tasa, tipo: cr.tipo, plazo, cargos: num(cr.cargos || ''), inicio: cr.inicio }) : k)); });
    this.setCr({ err: '', ok: 'Cambios guardados.' });
  }
  crDelete() {
    const cr = this.state.cr, id = this.state.crSel;
    if (!cr.confirmDel) return this.setCr({ confirmDel: true, err: 'Toca otra vez para eliminar el crédito. Los gastos ya registrados se conservan.', ok: '' });
    this.mut((d) => { d.creditos = d.creditos.filter((k) => k.id !== id); });
    this.setState({ crSel: null, cr: null });
  }
  crView() {
    const s = this.state, D = s.data, id = s.crSel, c = D.creditos.find((x) => x.id === id), cr = s.cr;
    if (!c || !cr) return null;
    const x = credCalc(c, new Date()), n = (v) => num(v), prev = n(cr.monto) > 0 && x.saldo > 0 ? credCalc(Object.assign({}, c, { abonos: (c.abonos || []).concat([{ id: 'p', fecha: cr.fecha || iso(new Date()), ts: Date.now(), monto: Math.min(n(cr.monto), x.saldo), modo: cr.modo }]) }), new Date()) : null;
    const quick = [100000, 200000, 500000, 1000000].map((v) => ({ label: short(v).replace('K', ' mil').replace('M', ' M'), pick: () => this.setCr({ monto: String(v), err: '', ok: '' }) }));
    const ab = (c.abonos || []).slice().sort((a, b) => (b.fecha > a.fecha ? 1 : b.fecha < a.fecha ? -1 : (b.ts || 0) - (a.ts || 0)));
    const pct = Math.round((1 - x.saldo / c.monto) * 100), pagos = (c.pagos || []).slice().sort((a, b) => (b.mes > a.mes ? 1 : -1));
    return { name: c.name, sub: fmt(c.monto) + ' · ' + pctTxt(c.tasa) + (c.tipo === 'mv' ? ' M.V.' : ' E.A.') + ' · desde ' + x.iniTxt,
      saldo: fmt(x.saldo), pct: Math.max(0, Math.min(100, pct)), pctTxt: pct + '% pagado', cuota: fmt(x.cuotaTot || x.cuota), cuotaDet: x.cargos > 0 ? fmt(x.cuota) + ' capital e intereses + ' + fmt(x.cargos) + ' de seguros' : 'sin seguros registrados', endTxt: x.endTxt, kTxt: x.k + ' de ' + x.n,
      restInt: fmt(x.restInt), hasAhorro: x.extra > 0, ahorroTxt: 'Con tus abonos (' + fmt(x.extra) + ') ahorras ' + fmt(x.intAhorro) + ' en intereses' + (x.mesesAhorro ? ' y terminas ' + x.mesesAhorro + (x.mesesAhorro === 1 ? ' mes' : ' meses') + ' antes' : '') + '.',
      pagado: x.saldo <= 0,
      monto: n(cr.monto) > 0 ? miles(n(cr.monto)) : '', quick, fecha: cr.fecha,
      setMonto: (e) => this.setCr({ monto: e.target.value.replace(/\D/g, ''), err: '', ok: '' }), setFecha: (e) => this.setCr({ fecha: e.target.value, ok: '' }),
      modos: [['plazo', 'Reducir plazo', 'Pagas la misma cuota y terminas antes. Ahorra más intereses.'], ['cuota', 'Reducir cuota', 'Mismo plazo, cuota mensual más baja.']].map(([v, l, d]) => ({ label: l, desc: d, cls: cr.modo === v ? 'on' : '', pick: () => this.setCr({ modo: v }) })),
      gastoCls: cr.gasto ? 'on' : '', gastoTxt: cr.gasto ? '✓ Descontarlo de mis gastos del mes' : 'Descontarlo de mis gastos del mes', toggleGasto: () => this.setCr({ gasto: !cr.gasto }),
      hasPrev: !!prev, prevTxt: prev ? (cr.modo === 'plazo' ? 'Terminarías en ' + prev.endTxt + (prev.mesesAhorro > x.mesesAhorro ? ' (' + (prev.mesesAhorro - x.mesesAhorro) + ' meses antes)' : '') : 'Tu cuota bajaría a ' + fmt(prev.cuota)) + ' y ahorrarías ' + fmt(prev.intAhorro - x.intAhorro) + ' en intereses.' : '',
      abonar: () => this.crAbono(),
      tabs: [['cuota', 'Pagar cuota'], ['abono', 'Abonar'], ['editar', 'Editar']].map(([v, l]) => ({ label: l, cls: cr.tab === v ? 'on' : '', pick: () => this.setCr({ tab: v, err: '', ok: '' }) })),
      tCuota: cr.tab === 'cuota', tAbono: cr.tab === 'abono', tEditar: cr.tab === 'editar',
      pMonto: n(cr.pMonto) > 0 ? miles(n(cr.pMonto)) : '', pPh: miles(Math.round(x.cuotaTot || x.cuota)), pFecha: cr.pFecha,
      setPMonto: (e) => this.setCr({ pMonto: e.target.value.replace(/\D/g, ''), err: '', ok: '' }), setPFecha: (e) => this.setCr({ pFecha: e.target.value, err: '', ok: '' }),
      pGastoCls: cr.pGasto ? 'on' : '', pGastoTxt: (cr.pGasto ? '✓ ' : '') + 'Descontarlo de mis gastos del mes', togglePGasto: () => this.setCr({ pGasto: !cr.pGasto }),
      pagar: () => this.crPagar(), pagarTxt: 'Registrar pago de ' + MESL[+(cr.pFecha || iso(new Date())).slice(5, 7) - 1],
      estadoTxt: (() => { const mk = iso(new Date()).slice(0, 7), pm = pagos.find((p) => p.mes === mk); return pm ? '✓ Cuota de ' + MESL[new Date().getMonth()] + ' pagada el ' + dayTxt(pm.fecha) : 'Cuota de ' + MESL[new Date().getMonth()] + ': pendiente'; })(),
      estadoCls: pagos.some((p) => p.mes === iso(new Date()).slice(0, 7)) ? 'ok' : '',
      pagosTxt: pagos.length ? pagos.length + (pagos.length === 1 ? ' cuota registrada' : ' cuotas registradas') + ' · ' + fmt(pagos.reduce((a, p) => a + p.monto, 0)) + ' pagado' : '',
      pagos: pagos.map((p) => ({ vTxt: fmt(p.monto) + ' · cuota de ' + MESL[+p.mes.slice(5) - 1], sub: 'Pagada el ' + dayTxt(p.fecha) + ' ' + p.fecha.slice(0, 4),
        delTxt: cr.confirmPago === p.id ? '¿Seguro?' : 'Borrar', delCls: cr.confirmPago === p.id ? 'danger' : '',
        del: () => { if (this.state.cr.confirmPago !== p.id) return this.setCr({ confirmPago: p.id });
          this.mut((d) => { d.creditos = d.creditos.map((k) => (k.id === id ? Object.assign({}, k, { pagos: (k.pagos || []).filter((z) => z.id !== p.id) }) : k)); d.movs = d.movs.filter((m) => m.pagoId !== p.id); });
          this.setCr({ confirmPago: null, ok: 'Pago borrado.', err: '' }); } })),
      noPagos: !pagos.length,
      hasErr: !!cr.err, err: cr.err, hasOk: !!cr.ok, ok: cr.ok,
      abonos: ab.map((a) => ({ vTxt: '− ' + fmt(a.monto) + ' a capital', sub: dayTxt(a.fecha) + ' ' + a.fecha.slice(0, 4) + ' · ' + (a.modo === 'cuota' ? 'redujo la cuota' : 'redujo el plazo'),
        delTxt: cr.confirmAb === a.id ? '¿Seguro?' : 'Borrar', delCls: cr.confirmAb === a.id ? 'danger' : '',
        del: () => { if (this.state.cr.confirmAb !== a.id) return this.setCr({ confirmAb: a.id });
          this.mut((d) => { d.creditos = d.creditos.map((k) => (k.id === id ? Object.assign({}, k, { abonos: (k.abonos || []).filter((z) => z.id !== a.id) }) : k)); d.movs = d.movs.filter((m) => m.abonoId !== a.id); });
          this.setCr({ confirmAb: null, ok: 'Abono borrado.', err: '' }); } })),
      noAbonos: !ab.length,
      fName: cr.name, fMonto: n(cr.cMonto) > 0 ? miles(n(cr.cMonto)) : '', fTasa: cr.tasa, fPlazo: cr.plazo, fInicio: cr.inicio, fCargos: n(cr.cargos) > 0 ? miles(n(cr.cargos)) : '', setCargos: (e) => this.setCr({ cargos: e.target.value.replace(/\D/g, ''), ok: '', err: '' }), cargosHint: 'Sin seguros la cuota es ' + fmt(x.cuota) + '. Si tu extracto cobra más, escribe la diferencia.',
      tipos: [['ea', 'E.A.'], ['mv', 'M.V.']].map(([v, l]) => ({ label: l, cls: cr.tipo === v ? 'on' : '', pick: () => this.setCr({ tipo: v, ok: '' }) })),
      setName: (e) => this.setCr({ name: e.target.value, ok: '', err: '' }), setCMonto: (e) => this.setCr({ cMonto: e.target.value.replace(/\D/g, ''), ok: '', err: '' }),
      setTasa: (e) => this.setCr({ tasa: e.target.value.replace(/[^0-9.,]/g, ''), ok: '', err: '' }), setPlazo: (e) => this.setCr({ plazo: e.target.value.replace(/\D/g, ''), ok: '', err: '' }), setInicio: (e) => this.setCr({ inicio: e.target.value, ok: '' }),
      guardar: () => this.crSave(), eliminar: () => this.crDelete(), delTxt: cr.confirmDel ? 'Confirmar: eliminar crédito' : 'Eliminar crédito',
      close: () => this.setState({ crSel: null, cr: null }) };
  }
  closeEd() {
    const ed = this.state.ed;
    this.setState({ ed: null });
    if (ed && ed.welcome) this.finishWelcome();
  }
  secNext() { const ed = this.state.ed; if (ed && ed.welcome && ed.kind === 'seguridad') return this.openEd('datos', { welcome: true }); this.setState({ ed: null }); }
  finishWelcome() {
    if (!this.state.data.onboarded) this.mut((d) => { d.onboarded = true; });
    this.setState({ ed: null });
  }
  askQuien() {
    clearTimeout(this.tq);
    this.tq = setTimeout(() => {
      const s = this.state; if (s.locked || s.gate || s.data.prefs.quien) return;
      if (s.ed || s.sheet || s.splash || s.panel) return this.askQuien();
      this.openEd('pareja', { firstQuien: true });
    }, 1200);
  }

  /* ---------- nube (Supabase) ---------- */
  initCloud() {
    if (!this.cloud || !window.supabase || this.sb) return;
    try {
      this.sb = window.supabase.createClient(this.cloud.url, this.cloud.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mf-auth' } });
    } catch (e) { this.sb = null; this.setSync({ status: 'err', msg: 'La URL o la clave de Supabase no son válidas.' }); return; }
    this.sb.auth.onAuthStateChange((ev, session) => { this.session = session; if (!session) { this.aal2 = false; this.mfaNeed = null; this.setSync({ status: 'idle', email: '' }); if (ev === 'SIGNED_OUT') this.pedirEntrada(); } else { lsSet('mf-usuario', userOf(session.user.email)); lsSet('mf-sinnube', null); } });
    if (!this.poll) this.poll = setInterval(() => { if (document.visibilityState === 'visible' && this.canSync() && this.dos()) this.sync(); }, 10000);
    this.sb.auth.getSession().then(async ({ data }) => {
      this.session = data.session;
      if (!this.session) { this.pedirEntrada(); return this.setSync({ status: 'idle' }); }
      this.setSync({ email: this.session.user.email });
      try { if (await this.checkMfa()) this.pull().then(() => this.askQuien()); } catch (e) { if (!(await this.staleSession(e))) this.setSync({ status: 'err', msg: this.errTxt(e) }); }
    });
  }
  setSync(o) { this.setState({ sync: Object.assign({}, this.state.sync, o) }); }
  async checkMfa() { this.aal2 = true; this.mfaNeed = null; this.forceUpdate(); return true; }
  canSync() { return !!(this.sb && this.session && this.aal2 && !this.state.locked && !this.state.gate); }
  shared() { const h = this.state.home; return !!(h && (h.role === 'member' || (h.members && h.members.length))); }
  myNameUser() { const u = userOf((this.session && this.session.user.email) || ''); return u && u !== 'familia' ? u.charAt(0).toUpperCase() + u.slice(1) : ''; }
  myName() { const q = this.state.data.prefs.quien; if (q) return q; const u = userOf((this.session && this.session.user.email) || ''); return u ? u.charAt(0).toUpperCase() + u.slice(1) : ''; }
  dos() { return (this.state.data.personas || []).length > 1 || this.shared(); }
  async resolveHome() {
    const uid = this.session.user.id;
    const { data: m, error } = await this.sb.from('hogar_miembros').select('owner').eq('member', uid).maybeSingle();
    if (error && !/does not exist|Could not find/i.test(error.message)) throw error;
    let home = { uid, id: uid, role: 'owner', members: [] };
    if (m && m.owner) home = { uid, id: m.owner, role: 'member', members: [] };
    else { const { data: ms } = await this.sb.from('hogar_miembros').select('member, nombre, created_at').eq('owner', uid); home.members = ms || []; }
    this.setState({ home });
    return home;
  }
  sync(pushOnly) {
    this.syncQ = (this.syncQ || Promise.resolve()).then(() => this.syncOnce(pushOnly)).catch((e) => this.setSync({ status: 'err', msg: this.errTxt(e) }));
    return this.syncQ;
  }
  async syncOnce(pushOnly) {
    if (!this.canSync()) return;
    if (!navigator.onLine) return this.setSync({ status: 'offline' });
    this.setSync({ status: 'busy' });
    let home = this.state.home;
    if (!home || home.uid !== this.session.user.id) home = await this.resolveHome();
    const { data: row, error } = await this.sb.from('finanzas').select('data, updated_at').eq('user_id', home.id).maybeSingle();
    if (error) return this.setSync({ status: 'err', msg: this.errTxt(error) });
    let local = this.state.data, prevOwner = null;
    try { prevOwner = localStorage.getItem('mf-owner'); } catch (e) {}
    if (prevOwner && prevOwner !== home.id) {
      // los datos de este teléfono son de otra cuenta: no mezclarlos, cargar los de esta cuenta
      const d = blank(); d.prefs = local.prefs; d.onboarded = true; local = d;
      this.persist(d); this.setState({ data: d });
    }
    try { localStorage.setItem('mf-owner', home.id); } catch (e) {}
    const remote = row ? normalize(row.data) : null;
    const merged = remote ? mergeDocs(local, remote) : local;
    merged.prefs = local.prefs;
    if (!sameDoc(merged, local)) { this.persist(merged); this.setState({ data: merged }, () => this.countTo(this.per().total, this.state.shown)); }
    if (!remote || !sameDoc(merged, remote) || pushOnly === 'force') {
      const up = Object.assign({}, merged, { updatedAt: Date.now() });
      const { error: e2 } = await this.sb.from('finanzas').upsert({ user_id: home.id, data: up, updated_at: new Date().toISOString() });
      if (e2) return this.setSync({ status: 'err', msg: this.errTxt(e2) });
    }
    this.setSync({ status: 'ok', last: Date.now(), msg: '' });
  }
  pull() { return this.sync(); }
  schedulePush(ms) { clearTimeout(this.tp); if (this.canSync()) this.tp = setTimeout(() => this.sync(), ms || 1200); }
  push() { return this.sync(); }
  async crearCodigo() {
    const err = (m) => this.setState({ ed: Object.assign({}, this.state.ed, { err: m, ok: '', busy: false }) });
    if (!this.canSync()) return err('Primero conecta la nube con tu usuario.');
    this.setState({ ed: Object.assign({}, this.state.ed, { busy: true, err: '' }) });
    const { data, error } = await this.sb.rpc('crear_invitacion');
    if (error) return err(this.errTxt(error));
    this.setState({ ed: Object.assign({}, this.state.ed, { busy: false, code: data, ok: '' }) });
  }
  async unirme() {
    const ed = this.state.ed, code = String((ed.form && ed.form.join) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const err = (m) => this.setState({ ed: Object.assign({}, this.state.ed, { err: m, ok: '', busy: false }) });
    if (!this.canSync()) return err('Primero conecta la nube con tu usuario.');
    if (code.length !== 8) return err('El código tiene 8 letras y números.');
    if (!ed.confirmJoin) return this.setState({ ed: Object.assign({}, ed, { confirmJoin: true, err: '', ok: 'Al unirte verás y editarás las finanzas de tu pareja en lugar de las tuyas. Tus datos actuales quedan guardados en tu cuenta y vuelven si sales. Toca otra vez para confirmar.' }) });
    this.setState({ ed: Object.assign({}, ed, { busy: true, err: '' }) });
    const { error } = await this.sb.rpc('aceptar_invitacion', { p_code: code, p_nombre: this.myName() });
    if (error) return err(this.errTxt(error));
    await this.switchHome();
    this.setState({ ed: Object.assign({}, this.state.ed, { busy: false, confirmJoin: false, form: { join: '' }, ok: '¡Listo! Ya comparten las finanzas.' }) });
  }
  async switchHome() {
    clearTimeout(this.tp);
    const d = blank(); d.prefs = this.state.data.prefs; d.onboarded = true;
    this.persist(d); this.setState({ data: d, home: null });
    await this.resolveHome(); await this.sync();
  }
  async salirHogar(memberId) {
    const ed = this.state.ed, uid = this.session.user.id, key = memberId || 'yo';
    if (ed.confirm !== key) return this.setState({ ed: Object.assign({}, ed, { confirm: key }) });
    await this.sync();
    const { error } = await this.sb.from('hogar_miembros').delete().eq('member', memberId || uid);
    if (error) return this.setState({ ed: Object.assign({}, this.state.ed, { err: this.errTxt(error) }) });
    if (memberId) { await this.resolveHome(); this.setState({ ed: Object.assign({}, this.state.ed, { confirm: null, ok: 'Quitaste a esa persona. Ya no ve tus finanzas.' }) }); }
    else { await this.switchHome(); this.setState({ ed: Object.assign({}, this.state.ed, { confirm: null, ok: 'Saliste. Volviste a tus finanzas personales.' }) }); }
  }
  errTxt(e) {
    const m = (e && e.message) || String(e);
    if (/relation .*finanzas.* does not exist|Could not find the table/i.test(m)) return 'Falta crear la tabla en Supabase (script supabase.sql).';
    if (/Invalid login credentials/i.test(m)) return 'Usuario o contraseña incorrectos.';
    if (/Email not confirmed/i.test(m)) return 'La cuenta existe pero Supabase exige confirmar correo: desactiva "Confirm email" en Authentication → Providers → Email.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sin conexión con la nube. Revisa tu internet.';
    if (/already registered|already exists/i.test(m)) return 'Ese usuario ya existe: elige "Entrar".';
    if (/Invalid TOTP|invalid.*code|expired/i.test(m)) return 'Código incorrecto. Revisa que en tu autenticador uses la entrada que agregaste con ESTA clave (borra las entradas anteriores de Mis Finanzas) y que la hora del teléfono esté en automático.';
    if (/rate limit|too many/i.test(m)) return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';
    if (/row-level security|permission denied/i.test(m)) return 'Acceso denegado: verifica tu código de dos pasos.';
    if (/mfa.*disabled|MFA enroll is disabled/i.test(m)) return 'La verificación en dos pasos está desactivada en Supabase (Authentication → Multi-Factor).';
    return m;
  }
  async staleSession(e) {
    if (!/sub claim in JWT does not exist|user.*not found|session.*not found|refresh token/i.test((e && e.message) || String(e))) return false;
    try { await this.sb.auth.signOut({ scope: 'local' }); } catch (x) {}
    try { localStorage.removeItem('mf-enroll'); } catch (x) {}
    this.session = null; this.aal2 = false; this.mfaNeed = null; this.enrollInfo = null;
    this.setSync({ status: 'idle', email: '', msg: 'Tu sesión anterior ya no existe. Entra de nuevo con tu usuario.' });
    this.setState({ ed: this.state.ed ? Object.assign({}, this.state.ed, { err: 'Esa sesión era de un usuario que ya no existe. Entra de nuevo con tu usuario.', busy: false }) : null });
    return true;
  }
  cloudErr(m) { this.setState({ ed: Object.assign({}, this.state.ed, { err: m, busy: false, ok: '' }) }); }
  async cloudSubmit() {
    const f = this.state.cloudForm, stage = this.authStage();
    const err = (m) => this.cloudErr(m);
    if (stage === 'config') {
      const url = f.url.trim().replace(/\/+$/, ''), key = f.key.trim();
      if (!/^https:\/\/.+/.test(url)) return err('Pega la Project URL (empieza por https://).');
      if (key.length < 20) return err('Pega la clave anon / publishable.');
      if (!window.supabase) return err('No se pudo cargar el cliente de Supabase. Revisa tu conexión.');
      this.cloud = { url, key };
      try { localStorage.setItem(CLOUD, JSON.stringify(this.cloud)); } catch (e) {}
      this.initCloud(); return this.forceUpdate();
    }
    this.setState({ ed: Object.assign({}, this.state.ed, { err: '', busy: true }) });
    try {
      if (stage === 'login') {
        const u = f.user.trim().toLowerCase();
        if (!/^[a-z0-9._-]{3,30}$/.test(u)) return err('Usuario de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.');
        const email = u + USER_DOMAIN;
        if (f.modo === 'crear') {
          const pc = passCheck(f.password, u);
          if (!pc.ok) return err('La contraseña necesita ' + pc.missing.join(', ') + '.');
          if (f.password !== f.password2) return err('Las contraseñas no coinciden.');
          const res = await this.sb.auth.signUp({ email, password: f.password });
          if (res.error) return err(this.errTxt(res.error));
          if (!res.data.session) {
            const li = await this.sb.auth.signInWithPassword({ email, password: f.password });
            if (li.error) return err('Tu usuario se creó. Toca "Entrar" para continuar.');
            this.session = li.data.session;
          } else this.session = res.data.session;
        } else {
          if (!f.password) return err('Escribe tu contraseña.');
          const res = await this.sb.auth.signInWithPassword({ email, password: f.password });
          if (res.error) return err(this.errTxt(res.error));
          this.session = res.data.session;
        }
        this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { password: '', password2: '', code: '' }) });
        this.setSync({ email: this.session.user.email });
        await this.checkMfa(); await this.afterLogin();
        return this.setState({ ed: null });
      }
      if (stage === 'enroll' || stage === 'verify') {
        const code = f.code.replace(/\D/g, '');
        if (code.length !== 6) return err('Escribe el código de 6 dígitos de tu app autenticadora.');
        const v = await this.sb.auth.mfa.challengeAndVerify({ factorId: this.factorId, code });
        if (v.error) {
          if (await this.staleSession(v.error)) return;
          if (/factor.*not found|not found/i.test(v.error.message || '')) { try { localStorage.removeItem('mf-enroll'); } catch (e) {} await this.checkMfa(); this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { code: '' }) }); return err('La clave anterior ya no es válida. Te generé una nueva: bórrala del autenticador y agrega esta.'); }
          return err(this.errTxt(v.error));
        }
        this.enrollInfo = null; try { localStorage.removeItem('mf-enroll'); } catch (e) {} this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { code: '' }) });
        await this.checkMfa();
        if (this.aal2) await this.afterLogin();
        return this.setState({ ed: Object.assign({}, this.state.ed, { busy: false, err: '' }) });
      }
    } catch (e) { if (await this.staleSession(e)) return; return err(this.errTxt(e)); }
  }
  async afterLogin() {
    await this.pull();
    const ed = this.state.ed;
    if (ed && ed.welcome) { this.setState({ ed: null }); this.finishWelcome(); }
    const u = this.session && this.session.user;
    if (u && u.user_metadata && u.user_metadata.temporal) setTimeout(() => this.openEd('clave', { firstClave: true }), 500);
    this.askQuien();
  }
  async cambiarClave() {
    const ed = this.state.ed, f = ed.form, put = (o) => this.setState({ ed: Object.assign({}, this.state.ed, o) });
    const pc = passCheck(f.c1 || '', '');
    if (!pc.ok) return put({ err: 'La clave necesita ' + pc.missing.join(', ') + '.', ok: '' });
    if (f.c1 !== f.c2) return put({ err: 'Las dos claves no son iguales.', ok: '' });
    put({ busy: true, err: '' });
    try {
      const { error } = await this.sb.auth.updateUser({ password: f.c1, data: { temporal: false } });
      if (error) return put({ busy: false, err: /different/i.test(error.message) ? 'Escribe una clave distinta a la actual.' : this.errTxt(error) });
      if (ed.firstClave) return this.setState({ ed: null });
      put({ busy: false, form: { c1: '', c2: '' }, ok: 'Clave cambiada.' });
    } catch (e) { put({ busy: false, err: this.errTxt(e) }); }
  }
  authStage() {
    if (!this.sb) return 'config';
    if (!this.session) return 'login';
    if (this.mfaNeed === 'enroll') return 'enroll';
    if (this.mfaNeed === 'verify' || !this.aal2) return 'verify';
    return 'ok';
  }
  async logout(global) {
    if (this.session && !lock.enabled()) return this.cerrar('salir', global);
    clearTimeout(this.tp);
    if (this.sb) await this.sb.auth.signOut(global ? { scope: 'global' } : undefined);
    this.session = null; this.aal2 = false; this.mfaNeed = null; this.enrollInfo = null;
    this.setState({ home: null });
    this.setSync({ status: 'idle', email: '' });
  }
  resetCloud() { try { localStorage.removeItem(CLOUD); } catch (e) {} this.cloud = null; this.sb = null; this.session = null; this.aal2 = false; this.setSync({ status: 'off', email: '', msg: '' }); this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { url: '', key: '' }) }); }
  exportData() {
    const blob = new Blob([JSON.stringify(this.state.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mis-finanzas-' + iso(new Date()) + '.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  importData(e) {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = normalize(JSON.parse(rd.result));
        if (!Array.isArray(d.movs)) throw new Error('x');
        d.onboarded = true; this.mut((x) => { Object.keys(x).forEach((k) => delete x[k]); Object.assign(x, d); }, { recount: true });
        this.setState({ ed: Object.assign({}, this.state.ed, { err: '' }) }); this.toast();
      } catch (er) { this.setState({ ed: Object.assign({}, this.state.ed, { err: 'Ese archivo no es una copia válida de Mis Finanzas.' }) }); }
    };
    rd.readAsText(file); e.target.value = '';
  }

  /* ---------- asistente ---------- */
  openAsist() {
    [this.a1, this.a2, this.a3].forEach((t) => clearTimeout(t));
    this.setState({ asist: true, asistStep: 0, panel: false, sheet: false });
    this.a1 = setTimeout(() => this.setState({ asistStep: 1 }), 550);
    this.a2 = setTimeout(() => this.setState({ asistStep: 2 }), 1100);
    this.a3 = setTimeout(() => this.setState({ asistStep: 3 }), 1650);
  }
  buildRecs(ctx) {
    const D = this.state.data, recs = [], f = fmt;
    const { credx, cards, pigs, meta, savedCur, q, veh } = ctx;
    const activos = credx.filter((o) => o.x.saldo > 0);
    if (activos.length) {
      const top = activos.slice().sort((a, b) => b.x.ea - a.x.ea)[0], sim = simExtra(top.x, 200000);
      const mSaved = (top.x.n - top.x.k) - sim.months, iSaved = top.x.restInt - sim.int;
      if (mSaved > 0) recs.push({ tag: 'Crédito', tone: 'tip', title: 'Abona $ 200.000 extra al mes a “' + top.c.name + '”', body: 'Es tu deuda más cara (' + pctTxt(top.x.ea) + ' E.A.). Pide al banco que el abono vaya a capital con reducción de plazo.', impact: 'Terminas ' + mSaved + ' meses antes y ahorras ' + f(iSaved) + ' en intereses' });
    }
    const hot = cards.filter((t) => t.cupo > 0).sort((a, b) => b.used / b.cupo - a.used / a.cupo)[0];
    if (hot && hot.used / hot.cupo > 0.3) recs.push({ tag: 'Tarjeta', tone: 'warn', title: 'Baja el uso de tu ' + hot.name + ' al 30%', body: 'Hoy usas el ' + Math.round(hot.used / hot.cupo * 100) + '% del cupo.' + (hot.pagoD ? ' Paga el total antes del ' + hot.pago + '.' : '') + ' Evita diferir compras: no pagas intereses y cuidas tu historial.', impact: 'Meta: dejarla por debajo de ' + f(hot.cupo * 0.3) });
    if (q.total > 0) {
      const share = q.cats[0] / q.total * 100, pig = pigs.find((p) => p.faltaN > 0);
      if (share >= 30) {
        let impact = 'Recortar $ 10.000 al día libera $ 150.000 por quincena';
        if (pig) { const a = Math.ceil(pig.faltaN / (pig.rate + 150000)); impact = 'Pasándolo a “' + pig.name + '” llegas en ' + a + ' quincenas' + (pig.rate > 0 ? ' en vez de ' + Math.ceil(pig.faltaN / pig.rate) : ''); }
        recs.push({ tag: 'Gasto diario', tone: 'tip', title: 'Diario se lleva el ' + Math.round(share) + '% de tu quincena', body: 'Almuerzos, transporte, mercado y domicilios. Un recorte pequeño y constante rinde más que uno grande.', impact });
      }
    }
    if (meta > 0 && savedCur < meta) recs.push({ tag: 'Ahorro', tone: 'tip', title: 'Te faltan ' + f(meta - savedCur) + ' para la meta de ' + MESL[new Date().getMonth()], body: 'Programa el traslado a tus cerditos apenas te paguen: lo que se ahorra primero no se gasta.', impact: 'Con eso cumples tu plan ' + PLANS[D.plan].n + ' al 100%' });
    const ingM = this.per('m').ingreso;
    if (activos.length && ingM > 0) {
      const cuotas = activos.reduce((a, o) => a + o.x.cuotaTot, 0), carga = cuotas / ingM * 100;
      recs.push({ tag: 'Deuda', tone: carga < 30 ? 'good' : 'warn', title: 'Tus cuotas son el ' + pctTxt(carga) + ' de tu ingreso', body: carga < 30 ? 'Estás por debajo del 30%, un nivel sano. Antes de pedir un crédito nuevo, espera a terminar uno de los actuales.' : 'Pasas del 30% recomendado. Prioriza abonar a la deuda más cara y no tomes créditos nuevos por ahora.', impact: 'Pagas ' + f(cuotas) + ' al mes en cuotas' });
    }
    if (veh && veh.real) {
      if (veh.faltaKm !== null && veh.faltaKm <= 500) recs.push({ tag: veh.nombre, tone: veh.faltaKm < 0 ? 'warn' : 'tip', title: veh.faltaKm < 0 ? 'El cambio de aceite está vencido' : 'Cambio de aceite en ' + miles(veh.faltaKm) + ' km', body: 'Apártalo desde ya para no sacarlo del gasto diario. Si ya lo hiciste, actualiza el kilometraje en Ajustes → Vehículos.', impact: 'Próximo cambio a los ' + miles(veh.aceiteKm) + ' km' });
      if (veh.soatDays !== null && veh.soatDays <= 30) recs.push({ tag: veh.nombre, tone: 'warn', title: veh.soatDays < 0 ? 'El SOAT está vencido' : 'El SOAT vence en ' + veh.soatDays + ' días', body: 'Renovarlo a tiempo evita multas e inmovilización.', impact: 'Vence el ' + veh.soatTxt });
    }
    if (q.prev > 0) {
      const delta = (q.total - q.prev) / q.prev * 100;
      if (delta < 0) recs.push({ tag: 'Resumen', tone: 'good', title: 'Vas ' + pctTxt(Math.abs(delta)) + ' por debajo de la quincena pasada', body: 'Buen ritmo. Si lo mantienes, cierras la quincena con dinero libre para tus cerditos.', impact: 'Disponible: ' + f(q.ingreso - q.total) });
      else if (delta > 10) recs.push({ tag: 'Resumen', tone: 'warn', title: 'Vas ' + pctTxt(delta) + ' por encima de la quincena pasada', body: 'Revisa en Gastos qué categoría subió más y ponle un tope para lo que queda.', impact: 'Llevas ' + f(q.total) + ' vs ' + f(q.prev) });
    }
    if (!D.movs.length) recs.push({ tag: 'Empezar', tone: 'tip', title: 'Registra tu primer gasto', body: 'Toca + cada vez que pagues algo. Con una semana de datos el asistente ya puede darte consejos útiles.', impact: 'Tarda menos de 5 segundos' });
    if (!D.perfil.ingresoQuincena && !D.movs.some((x) => x.tipo === 'ingreso')) recs.push({ tag: 'Ingresos', tone: 'tip', title: 'Registra tus ingresos de la quincena', body: 'Con ellos calculo cuánto te queda disponible y tu meta de ahorro.', impact: 'Ajustes → Ingresos por quincena' });
    { const qi = this.qIncome(qk(iso(new Date()))); if (qi.est) recs.push({ tag: 'Ingresos', tone: 'tip', title: 'Registra lo que recibiste esta quincena', body: 'Estoy usando tu salario estimado. Si tuviste extras, recargos u otro ingreso, regístralo para que los cálculos sean exactos.', impact: 'Ajustes → Ingresos por quincena' }); }
    if (!recs.length) recs.push({ tag: 'Resumen', tone: 'good', title: 'Todo en orden por ahora', body: 'No encontré alertas. Sigue registrando para detectar oportunidades.', impact: 'Vuelve a revisar la próxima quincena' });
    const tones = { tip: 'Oportunidad', warn: 'Atención', good: 'Vas bien' };
    return recs.map((r, i) => Object.assign(r, { cls: 'as-card ' + r.tone, toneTxt: tones[r.tone], delay: i * 110 }));
  }

  /* ---------- apariencia ---------- */
  pickLook(id) {
    if (id === this.look() || this.state.morph) return;
    const L = LOOKS.find((x) => x.id === id), bg = L[this.isDark() ? 'dark' : 'light'].bg;
    clearTimeout(this.t5); clearTimeout(this.t6);
    this.setState({ morph: { bg, out: false } });
    this.t5 = setTimeout(() => {
      this.mut((d) => { d.prefs.look = id; });
      this.setState({ tab: 'inicio', panel: false, welcome: false, shown: 0, morph: { bg, out: true } }, () => this.countTo(this.per().total, 0));
    }, 480);
    this.t6 = setTimeout(() => this.setState({ morph: null }), 1000);
  }
  emptyCf() { const d = new Date(); return { name: '', monto: '', tasa: '', tipo: 'ea', plazo: '', cargos: '', inicio: d.getFullYear() + '-' + pad(d.getMonth() + 1) }; }
  cfParsed() { const cf = this.state.cf; return { name: cf.name.trim() || 'Mi crédito', monto: num(cf.monto), tasa: num(cf.tasa), tipo: cf.tipo, plazo: Math.round(num(cf.plazo)), cargos: num(cf.cargos || ''), inicio: cf.inicio }; }
  setCf(k, v) { this.setState({ cf: Object.assign({}, this.state.cf, { [k]: v }) }); }
  saveCred() {
    const c = this.cfParsed();
    if (!(c.monto > 0 && c.tasa > 0 && c.plazo > 0 && /^\d{4}-\d{2}$/.test(c.inicio))) return;
    this.mut((d) => d.creditos.push(Object.assign({ id: uid() }, c)));
    this.setState({ cred: false, cf: this.emptyCf(), tab: this.look() === 'mr' ? 'deudas' : 'plan' });
  }

  /* ---------- valores del estilo Marea ---------- */
  mrVals(credx, cards, meta) {
    const s = this.state, D = s.data, now = new Date(), f = (n) => fmt(n).replace(' ', '\u00a0'), calc = { credito: credCalc, tarjeta: cardCalc }, P = personasDe(D), mk = mesDe(now), mes = MESL[now.getMonth()];
    const im = this.per('m'), R = resumenMes(D, now, im.ingreso, calc), DD = deudas(D, now, calc), neg = R.puede < 0;
    const pago = (p) => ({ nombre: p.nombre, sub: p.tipo + (p.dia ? ' · el ' + p.dia : '') + (P.length > 1 && p.quien !== 'todos' ? ' · ' + p.quien : ''), monto: f(p.monto), cls: p.pagado ? 'ok' : (p.dia && p.dia < now.getDate() ? 'late' : ''), est: p.pagado ? 'Pagado' : (p.dia && p.dia < now.getDate() ? 'Atrasado' : (p.dia === now.getDate() ? 'Hoy' : 'Pendiente')), open: () => this.openPago(p) });
    const pend = R.pagos.filter((p) => !p.pagado), hechos = R.pagos.length - pend.length;
    const per = this.per(), NC = ['Diario', 'Tarjetas', 'Vehículo', 'Casa'], CL = 2 * Math.PI * 58; let ac = 0;
    const cats = NC.map((n, i) => { const v = per.cats[i], fr = per.total > 0 ? v / per.total : 0, len = Math.max(0, fr * CL - (fr > 0 && fr < 1 ? 3 : 0)), o = { n, i, val: f(v), pct: Math.round(fr * 100) + '%', color: 'var(--c' + (i + 1) + ')', dash: len.toFixed(1) + ' ' + (CL - len).toFixed(1), off: (-ac).toFixed(1), on: s.mrCat === i, cls: s.mrCat == null ? '' : (s.mrCat === i ? 'on' : 'dim'), pick: () => this.setState({ mrCat: s.mrCat === i ? null : i }) }; ac += fr * CL; return o; });
    const sel = s.mrCat != null ? cats[s.mrCat] : null;
    const lim = Math.max(100000, Math.ceil(Math.max(R.puede, meta, im.ingreso * 0.3) / 50000) * 50000), metaV = s.mrMeta != null ? s.mrMeta : meta;
    const quien = s.mrQ && P.includes(s.mrQ) ? s.mrQ : null, c = CFG.mr, movs = this.sortMovs(D.movs.filter((x) => x.fecha >= iso(per.from) && x.fecha <= iso(per.to) && (!quien || duenoDe(x, P) === quien)));
    const grupos = []; movs.slice(0, 120).forEach((x) => { let g = grupos[grupos.length - 1]; if (!g || g.k !== x.fecha) { g = { k: x.fecha, t: x.fecha === iso(now) ? 'Hoy' : dayTxt(x.fecha), items: [], tot: 0 }; grupos.push(g); } const o = this.itemOf(x, c); o.v = (x.tipo === 'gasto' || x.monto < 0 ? '−' : x.tipo === 'ingreso' ? '+' : '') + '\u00a0' + f(Math.abs(x.monto)); o.s = o.s.split(' · ').slice(1).join(' · ') || TIPO_NAME[x.tipo]; o.dot = x.tipo === 'gasto' ? 'var(--c' + (CAT_IDX[x.cat] + 1) + ')' : 'var(--ok)'; g.items.push(o); if (x.tipo === 'gasto') g.tot += x.monto; });
    grupos.forEach((g) => { g.tot = g.tot > 0 ? '− ' + f(g.tot) : ''; });
    const h = now.getHours();
    const sy = this.syncView();
    return { syT: this.session ? (sy.cls === 'ok' ? 'Al día en todos tus equipos' : sy.cls === 'busy' ? 'Sincronizando…' : sy.title) : 'Solo en este equipo', syC: this.session ? sy.cls : 'err', openSy: () => this.openEd('datos'), saludo: h < 12 ? 'Buenos días,' : h < 18 ? 'Buenas tardes,' : 'Buenas noches,', ini: (D.prefs.quien || D.perfil.nombre || '?').slice(0, 1).toUpperCase(), mes, dos: P.length > 1,
      neg, puede: f(Math.abs(R.puede)), puedeLbl: neg ? 'Este mes ' + (P.length > 1 ? 'les' : 'te') + ' faltan' : (P.length > 1 ? 'Este mes pueden ahorrar' : 'Este mes puedes ahorrar'), sinIng: im.ingreso <= 0, ...((n) => ({ aviso: n > 0, avisoTxt: (n === 1 ? 'Una tarjeta debe' : n + ' tarjetas deben') + ' plata y no has escrito cuánto se paga al mes. Cuando lo escribas, este número baja.' }))(D.tarjetas.filter((t) => t.usadoInicial > 0 && !(t.cuotaIni > 0) && cardCalc(t, D.movs, iso(now)).used > 0).length),
      nivel: neg || R.puede <= 0 ? 0 : Math.max(0, Math.min(100, Math.round(R.ahorrado / R.puede * 100))), ahorrado: f(R.ahorrado), queda: f(Math.max(0, R.queda)),
      cuenta: [['Entra', '+ ' + f(R.ingreso) + (im.ingresoEst ? ' (est.)' : ''), ''], ['Ya salió', '− ' + f(R.salio), ''], ['Falta pagar', '− ' + f(R.porPagar), ''], ['Gasto diario hasta fin de mes', '− ' + f(R.estimado), R.diario > 0 ? 'A su ritmo de ' + f(R.diario) + ' por día, ' + R.resto + ' días' : 'Se calcula con los gastos diarios que anoten']].map(([l, v, n]) => ({ l, v, n })),
      verC: !!s.mrVer, toggleC: () => this.setState({ mrVer: !s.mrVer }), verTxt: s.mrVer ? 'Ocultar cuenta' : 'Ver la cuenta',
      sueldos: sueldosMes(D, mk).map((p) => ({ nombre: p.nombre, total: p.total > 0 ? f(p.total) : 'Sin anotar', cls: p.total > 0 ? '' : 'nada', sub: p.total <= 0 ? 'Toca para escribirlo' : (now.getDate() > 15 && !p.q2 ? 'Falta la segunda quincena' : 'Sueldo de ' + mes) })), openSueldos: () => this.openEd('sueldos'),
      cats, dTot: sel ? sel.val : f(s.tab === 'inicio' && !s.splash ? s.shown : per.total), dLbl: sel ? sel.n : 'Gastado', perLbl: per.label,
      pagos: R.pagos.map(pago), prox: pend.slice(0, 3).map(pago), hayPagos: R.pagos.length > 0, hayPend: pend.length > 0, nPend: pend.length, porPagar: f(R.porPagar), pagosTxt: hechos + ' de ' + R.pagos.length + ' pagados', pagosW: R.pagos.length ? Math.round(hechos / R.pagos.length * 100) : 0,
      openFijos: () => this.openEd('fijos'), goDeudas: () => { this.go('deudas'); }, openAj: () => this.setState({ panel: true, welcome: false }),
      deuda: f(DD.total), dTj: f(DD.tarjetas), dCr: f(DD.creditos), dTjW: DD.total > 0 ? Math.round(DD.tarjetas / DD.total * 100) : 0, sinDeuda: DD.total <= 0, finTxt: DD.fin ? 'Terminan los créditos en ' + DD.fin.txt + ' (' + DD.fin.meses + (DD.fin.meses === 1 ? ' cuota' : ' cuotas') + ')' : '',
      tjs: D.tarjetas.map((t, i) => { const x = cardCalc(t, D.movs, iso(now)); return { nombre: t.nombre + (t.ult4 ? ' •• ' + t.ult4 : ''), used: f(x.used), cupo: f(t.cupo), w: cards[i].w, alto: cards[i].w >= 80, falta: x.falta > 0 ? 'Este mes: ' + f(x.falta) : (x.pagoMes > 0 ? 'Mes pagado' : (x.used > 0 && !(t.cuotaIni > 0) && t.usadoInicial > 0 ? 'Agrega cuánto pagas al mes' : 'Nada por pagar')), cuotas: x.faltanC > 0 ? (x.faltanC === 1 ? 'Falta 1 cuota' : 'Faltan ' + x.faltanC + ' cuotas') : '', open: () => (x.used > 0 && !(t.cuotaIni > 0) && t.usadoInicial > 0 && x.pagoMes <= 0 ? (this.openEd('tarjetas'), setTimeout(() => this.edEdit(t), 0)) : this.openTj(t.id)) }; }),
      crs: credx.map(({ c: k, x }) => ({ nombre: k.name, saldo: f(x.saldo), cuota: f(x.cuotaTot) + '/mes', w: Math.max(0, Math.min(100, Math.round((1 - x.saldo / k.monto) * 100))), falta: x.saldo > 0 ? 'Faltan ' + (x.n - x.k) + ' cuotas · hasta ' + x.endTxt : 'Pagado', open: () => this.openCr(k.id) })),
      personas: P.length > 1 ? [null].concat(P).map((n) => ({ label: n || 'Los dos', cls: quien === n ? 'on' : '', pick: () => this.setState({ mrQ: n }) })) : [], grupos, sinMovs: !movs.length,
      lim, metaV, metaTxt: f(metaV), metaW: Math.min(100, Math.round(metaV / lim * 100)), limTxt: f(lim), metaIn: (e) => this.setState({ mrMeta: +e.target.value }), metaSet: (e) => { const v = +e.target.value; this.mut((d) => { d.metaMensual = v; d.plan = 'custom'; }); this.setState({ mrMeta: null }); },
      metaMsg: metaV <= 0 ? (P.length > 1 ? 'Muevan' : 'Mueve') + ' la barra para poner una meta.' : (metaV > Math.max(0, R.puede) ? 'Es ' + f(metaV - Math.max(0, R.puede)) + ' más de lo que alcanza este mes.' : 'Alcanza, y ' + (P.length > 1 ? 'les' : 'te') + ' quedan ' + f(R.puede - metaV) + ' libres.'), metaMal: metaV > Math.max(0, R.puede),
      metaPct: metaV > 0 ? Math.max(0, Math.min(100, Math.round(R.ahorrado / metaV * 100))) : 0, ahorrarFalta: f(Math.max(0, metaV - R.ahorrado)) };
  }

  /* ============ valores para la vista ============ */
  vals() {
    const s = this.state, D = s.data, lk = this.look(), c = CFG[lk], p = this.per(), now = new Date(), f = fmt;
    const dark = this.isDark(), mode = dark ? 'dark' : 'light';
    const y = now.getFullYear(), mI = now.getMonth(), todayIso = iso(now);
    // categorías
    const Cc = 339.29; let cum = 0; const donut = {};
    const cats = ['Diario', 'Tarjetas', 'Vehículo', 'Hogar'].map((name, i) => {
      const v = p.cats[i], fr = p.total > 0 ? v / p.total : 0, len = fr * Cc;
      donut['d' + i] = len.toFixed(1) + ' ' + (Cc - len).toFixed(1); donut['o' + i] = (-cum).toFixed(1); cum += len;
      const w = c.catW === 'grow' ? Math.round(fr * 1000) : (c.catW === 'rel' ? Math.min(100, Math.round(fr / 0.4 * 100)) : Math.round(fr * 100));
      return { name, val: f(v), pct: Math.round(fr * 100) + '%', w, color: c.cat[i], delay: 150 + i * 80 };
    });
    const pIdx = { q: 0, m: 1, a: 2 }[s.period], pT = [[0, 84], [104, 48], [172, 48]];
    const periods = ['q', 'm', 'a'].map((id, i) => ({ label: c.periods[i], w: pT[i][1], cls: s.period === id ? 'on' : '', pick: () => this.setPeriod(id) }));
    const sIds = ['diario', 'tarjetas', 'vehiculo'], sT = [[0, 64], [84, 76], [180, 80]], subIdx = sIds.indexOf(s.sub);
    const subs = sIds.map((id, i) => ({ label: c.subs[i], w: sT[i][1], cls: s.sub === id ? 'on' : '', pick: () => this.setState({ sub: id }) }));
    const hasPrev = p.prev > 0, delta = hasPrev ? Math.round((p.total - p.prev) / p.prev * 1000) / 10 : 0;
    const usedPct = p.ingreso > 0 ? Math.min(100, Math.round(p.total / p.ingreso * 100)) : 0;
    const tabIdx = { inicio: 0, gastos: 1, cerditos: 3, plan: 4 }[s.tab];
    const tb = {}; ['inicio', 'gastos', 'cerditos', 'deudas', 'plan'].forEach((t) => { tb[t] = s.tab === t ? 'on' : ''; });
    // movimientos
    const pm = this.sortMovs(D.movs.filter((x) => x.fecha >= iso(p.from) && x.fecha <= iso(p.to)));
    const all = this.sortMovs(D.movs);
    const it = (arr) => arr.map((x, i) => Object.assign(this.itemOf(x, c), { delay: 120 + Math.min(i, 8) * 55 }));
    const daysIn = Math.max(1, Math.floor((Math.min(now, p.to) - p.from) / 864e5) + 1);
    const hoy = D.movs.filter((x) => x.fecha === todayIso && x.tipo === 'gasto').reduce((a, x) => a + x.monto, 0);
    // tarjetas
    const cards = D.tarjetas.map((t, i) => {
      const used = Math.max(0, (t.usadoInicial || 0) + D.movs.filter((x) => x.tarjetaId === t.id).reduce((a, x) => a + (x.tipo === 'pagoTarjeta' ? -x.monto : (x.tipo === 'gasto' ? x.monto : 0)), 0));
      const pagoD = nextDayOfMonth(t.pago, now), corteD = nextDayOfMonth(t.corte, now);
      const cc = cardCalc(t, D.movs, todayIso);
      return { open: () => this.openTj(t.id), name: t.nombre, last: t.ult4 ? '•• ' + t.ult4 : '', cupo: t.cupo, used, pagoD, pagoMesTxt: f(cc.falta), corte: corteD ? corteD.getDate() + ' ' + MES[corteD.getMonth()] : '—', pago: pagoD ? pagoD.getDate() + ' ' + MES[pagoD.getMonth()] : '—',
        usedTxt: f(used), cupoTxt: f(t.cupo), dispTxt: f(Math.max(0, t.cupo - used)), w: t.cupo > 0 ? Math.min(100, Math.round(used / t.cupo * 100)) : 0,
        bg: c.tjBg[i % c.tjBg.length], solid: c.tjSolid[i % c.tjSolid.length], delay: 60 + i * 110 };
    });
    const nextPago = cards.filter((t) => t.pagoD).sort((a, b) => a.pagoD - b.pagoD)[0];
    const tarjPagoTxt = nextPago ? nextPago.pago : (cards.length ? 'sin fecha' : 'sin tarjetas');
    // vehículos
    const vs = D.vehiculos, vi = vs.length ? s.vehSel % vs.length : 0, V = vs[vi];
    let veh;
    if (V) {
      const cada = V.aceiteCada || (V.tipo === 'carro' ? 5000 : 3000), faltaKm = V.aceiteKm ? V.aceiteKm - V.km : null;
      const soatDays = V.soat ? Math.ceil((pDate(V.soat) - new Date(y, mI, now.getDate())) / 864e5) : null;
      const mCount = D.movs.filter((x) => x.cat === 'vehiculo' && x.tipo === 'gasto' && (x.vehiculoId === V.id || (!x.vehiculoId && vs.length === 1)) && x.fecha.slice(0, 7) === todayIso.slice(0, 7)).length;
      veh = { real: true, nombre: V.nombre, upper: V.nombre.toUpperCase(), kmTxt: miles(V.km || 0) + ' km', kmNum: miles(V.km || 0), movsTxt: mCount + ' este mes',
        aceiteKm: V.aceiteKm, faltaKm, aceiteAtTxt: V.aceiteKm ? miles(V.aceiteKm) + ' km' : '—', aceitePrevTxt: V.aceiteKm ? miles(Math.max(0, V.aceiteKm - cada)) + ' km' : '—',
        aceiteFaltaTxt: faltaKm === null ? 'sin dato' : (faltaKm < 0 ? 'vencido' : 'en ' + miles(faltaKm) + ' km'), faltanTxt: faltaKm === null ? 'sin dato' : (faltaKm < 0 ? 'vencido' : 'faltan ' + miles(faltaKm) + ' km'),
        faltaKmTxt: faltaKm === null ? '—' : (faltaKm < 0 ? 'vencido' : miles(faltaKm) + ' km'), aceitePct: V.aceiteKm ? Math.max(0, Math.min(100, Math.round((V.km - (V.aceiteKm - cada)) / cada * 100))) : 0,
        soatDays, soatTxt: V.soat ? dayTxt(V.soat) + ' ' + V.soat.slice(0, 4) : 'sin dato', tipo: V.tipo };
    } else veh = { real: false, nombre: 'Tu vehículo', upper: 'VEHÍCULO', kmTxt: '— km', kmNum: '—', movsTxt: '0 este mes', aceiteAtTxt: '—', aceitePrevTxt: '—', aceiteFaltaTxt: 'sin dato', faltanTxt: 'sin dato', faltaKmTxt: '—', aceitePct: 0, soatTxt: 'sin dato', faltaKm: null, soatDays: null };
    const vehLbl = V ? (V.tipo === 'carro' ? 'Carro' : 'Moto') : 'Vehículo';
    const vehMovs = this.sortMovs(D.movs.filter((x) => x.cat === 'vehiculo' && x.tipo === 'gasto' && (!V || vs.length === 1 || x.vehiculoId === V.id))).slice(0, 30);
    // cerditos
    const since90 = iso(new Date(Date.now() - 90 * 864e5));
    const pigs = D.cerditos.map((g, i) => {
      const ap = D.movs.filter((x) => x.tipo === 'aporte' && x.cerditoId === g.id);
      const amt = (g.inicial || 0) + ap.reduce((a, x) => a + x.monto, 0), pct = g.meta > 0 ? Math.min(100, Math.round(amt / g.meta * 100)) : 0;
      const rate = ap.filter((x) => x.fecha >= since90).reduce((a, x) => a + x.monto, 0) / 6;
      return { id: g.id, open: () => this.openPig(g.id), name: g.nombre, when: g.fecha ? MES[+g.fecha.slice(5, 7) - 1] + ' ' + g.fecha.slice(0, 4) : 'sin fecha', amt: f(amt), goal: f(g.meta), pct, pctTxt: pct + '%', faltaN: Math.max(0, g.meta - amt), faltan: f(Math.max(0, g.meta - amt)), level: 100 - pct, rate, amtN: amt,
        color: c.pig[i % c.pig.length], delay: 100 + i * 90,
        add: () => { this.mut((d) => d.movs.push({ id: uid(), fecha: iso(new Date()), ts: Date.now(), tipo: 'aporte', cat: 'cerdito', monto: 50000, nota: 'Aporte rápido', cerditoId: g.id })); } };
    });
    const pigTotal = pigs.reduce((a, g) => a + g.amtN, 0);
    // plan
    const pl = PLANS[D.plan] || PLANS.bal, ingresoMes = this.per('m').ingreso, meta = D.plan === 'custom' ? Math.round(D.metaMensual || 0) : Math.round(ingresoMes * pl.p);
    const saved = Array.from({ length: 12 }, (_, i) => D.movs.filter((x) => x.tipo === 'aporte' && x.fecha.slice(0, 7) === y + '-' + pad(i + 1)).reduce((a, x) => a + x.monto, 0));
    const max = Math.max.apply(null, saved.concat([meta, 1]));
    const bars = MES.map((m, i) => { const real = i <= mI, v = real ? saved[i] : meta; return { m: m.charAt(0).toUpperCase(), h: Math.max(c.bar[1], Math.round(v / max * c.bar[0])), cls: real ? (i === mI ? 'bar real cur' : 'bar real') : 'bar proj', delay: 80 + i * 45 }; });
    const plans = Object.keys(PLANS).map((id) => ({ n: id === 'custom' && D.metaMensual ? 'Mi meta' : PLANS[id].n, d: id === 'custom' && D.metaMensual ? fmt(D.metaMensual) + '/mes' : c.planD[id], cls: D.plan === id ? 'on' : '', pick: () => { this.mut((d) => { d.plan = id; }); if (id === 'custom') this.openEd('meta'); } }));
    const savedCur = saved[mI];
    // créditos
    const credx = D.creditos.map((cr) => ({ c: cr, x: credCalc(cr, now) }));
    const credits = credx.map((o, i) => ({ open: () => this.openCr(o.c.id), name: o.c.name, cuotaTxt: f(o.x.cuotaTot || o.x.cuota), saldoTxt: f(o.x.saldo), prog: Math.round(o.x.k / o.x.n * 100), kTxt: o.x.saldo > 0 ? o.x.k + ' de ' + o.x.n + ' cuotas · toca para pagar o editar' : '¡Pagado!',
      tasaTxt: pctTxt(o.c.tasa) + (o.c.tipo === 'mv' ? ' M.V.' : ' E.A.'), plazoTxt: o.x.n + ' meses', iniTxt: o.x.iniTxt, endTxt: o.x.endTxt, intTxt: f(o.x.totalInt), montoTxt: f(o.c.monto), color: c.cred[i % c.cred.length], delay: 120 + i * 90 }));
    const act = credx.filter((o) => o.x.saldo > 0), cuotaTot = act.reduce((a, o) => a + o.x.cuotaTot, 0), saldoTot = act.reduce((a, o) => a + o.x.saldo, 0);
    const cp = this.cfParsed(), cfOk = cp.monto > 0 && cp.tasa > 0 && cp.plazo > 0 && /^\d{4}-\d{2}$/.test(cp.inicio), cpx = cfOk ? credCalc(cp, now) : null;
    // asistente
    const q = this.per('q');
    const recs = this.buildRecs({ credx, cards, pigs, meta, savedCur, q, veh });
    // racha y reto
    const days = new Set(D.movs.map((x) => x.fecha));
    let racha = 0, dd = new Date(y, mI, now.getDate()); if (!days.has(iso(dd))) dd = new Date(dd - 864e5);
    while (days.has(iso(dd))) { racha++; dd = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate() - 1); }
    const mon = new Date(y, mI, now.getDate() - ((now.getDay() + 6) % 7));
    const reto = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, i) => { const di = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)); return { l, bg: days.has(di) ? '#3cc59a' : (di === todayIso ? '#ffc94d' : 'rgba(255,255,255,.55)'), ok: days.has(di) }; });
    // mov seleccionado
    const ms = s.movSel && D.movs.find((x) => x.id === s.movSel);
    let movD = null;
    if (ms) {
      const itx = this.itemOf(ms, c);
      movD = { tipo: TIPO_NAME[ms.tipo], cat: itx.cat, monto: fmt(ms.monto), nota: ms.nota || '—', fecha: dayTxt(ms.fecha) + ' ' + ms.fecha.slice(0, 4), dest: itx.dest || 'Sin asociar',
        delTxt: s.movConfirm ? 'Toca de nuevo para eliminar' : 'Eliminar movimiento', delCls: s.movConfirm ? 'ap-go danger' : 'ap-go',
        del: () => (s.movConfirm ? this.delMov(ms.id) : this.setState({ movConfirm: true })) };
    }
    // formulario rápido
    const map = ADD_MAP[s.addCat], tOpts = map.need === 'isub' ? ISUB_OPTS : (map.need === 'ahorro' ? [{ id: '', nombre: 'Ahorro general' }].concat(D.cerditos) : (map.need ? D[map.need] : []));
    const tSel = s.mvTarget != null && tOpts.some((o) => o.id === s.mvTarget) ? s.mvTarget : (tOpts[0] && tOpts[0].id);
    const mvTargets = tOpts.map((o) => ({ label: o.nombre, cls: o.id === tSel ? 'on' : '', pick: () => this.setState({ mvTarget: o.id }) }));
    const mvCuotasOn = map.tipo === 'gasto' && map.cat === 'tarjeta', mvC = s.mvCuotas || 1, mvM = num(s.mv.monto);
    const mvCuotas = [1, 2, 3, 6, 12, 24, 36].map((n) => ({ label: n === 1 ? '1 (contado)' : String(n), cls: n === mvC ? 'on' : '', pick: () => this.setState({ mvCuotas: n }) }));
    const mvCuotaTxt = mvC > 1 && mvM > 0 ? mvC + ' cuotas de ' + f(Math.round(mvM / mvC)) + ' al mes' : 'Se cobra completa en el próximo extracto';
    const looks = LOOKS.map((L) => { const t = L[mode]; return { name: L.name, desc: L.desc, font: L.font, weight: L.weight, fstyle: L.fstyle, rad: L.rad, bg: t.bg, fg: t.fg, edge: t.edge, a0: t.a[0], a1: t.a[1], a2: t.a[2], on: lk === L.id, cls: lk === L.id ? 'on' : '', pick: () => this.pickLook(L.id) }; });
    const thIdx = { light: 0, dark: 1, auto: 2 }[D.prefs.theme] || 0;
    const nombre = this.state.data.prefs.quien || (this.shared() && this.myName()) || D.perfil.nombre || 'hola';
    const cfM = num(s.mv.monto);
    return {
      appCls: 'app ' + mode + ' l-' + lk, isMr: lk === 'mr', mr: lk === 'mr' ? this.mrVals(credx, cards, meta) : {}, themeCls: mode,
      isNb: lk === 'nb', isVt: lk === 'vt', isLb: lk === 'lb', isAl: lk === 'al',
      splashOn: !!s.splash, splashCls: s.splash === 'out' ? 'splash out' : 'splash',
      isInicio: s.tab === 'inicio', isGastos: s.tab === 'gastos', isCerditos: s.tab === 'cerditos', isPlan: s.tab === 'plan', isDeudas: s.tab === 'deudas',
      tb, pillX: 'translateX(calc(' + tabIdx + ' * (100% + 8px)))',
      goInicio: () => this.go('inicio'), goGastos: () => this.go('gastos'), goCerditos: () => this.go('cerditos'), goPlan: () => this.go('plan'),
      goTarjetas: () => this.setState({ tab: 'gastos', sub: 'tarjetas' }), goVehiculo: () => this.setState({ tab: 'gastos', sub: 'vehiculo' }),
      replay: () => this.replay(), openLook: () => this.setState({ panel: true, welcome: false, sheet: false }),
      per: p, periods, segX: 'translateX(' + (pIdx * 100) + '%)', subX: 'translateX(' + (subIdx * 100) + '%)', uX: pT[pIdx][0], uW: pT[pIdx][1], sX: sT[subIdx][0], sW: sT[subIdx][1],
      shownTxt: f(s.shown), ingresoTxt: f(p.ingreso) + (p.ingresoEst ? ' (est.)' : ''), libreTxt: f(p.ingreso - p.total), usedPct,
      deltaTxt: hasPrev ? (delta < 0 ? '↓ ' : '↑ ') + String(Math.abs(delta)).replace('.', ',') + '%' : '• nuevo',
      deltaWord: hasPrev ? String(Math.abs(delta)).replace('.', ',') + '% ' + (delta < 0 ? 'menos' : 'más') : 'primer periodo',
      needle: s.splash ? -90 : Math.round(-90 + usedPct * 1.8),
      cats, donut, vehTxt: f(p.cats[2]), tarjTotalTxt: f(cards.reduce((a, t) => a + t.used, 0)), tarjPagoTxt, tarjPagoUp: tarjPagoTxt.toUpperCase(), reto, retoPts: reto.filter((r) => r.ok).length + '/7',
      subs, isDiario: s.sub === 'diario', isTarjetas: s.sub === 'tarjetas', isVehiculo: s.sub === 'vehiculo',
      diario: it(pm).slice(0, 60), noMovs: pm.length === 0, consumos: it(this.sortMovs(D.movs.filter((x) => x.tarjetaId))).slice(0, 30), vehiculo: it(vehMovs), recientes: it(all.slice(0, 3)), tj: cards,
      tarjAddTxt: cards.length ? '+ Agregar otra tarjeta' : '+ Agrega tu primera tarjeta', openTarjetas: () => this.openEd('tarjetas'), openVehiculos: () => this.openEd('vehiculos'),
      hoyTxt: f(hoy), promTxt: f(p.total / daysIn),
      veh, vehLbl, vehUp: vehLbl.toUpperCase(), noVeh: !V, vehMulti: vs.length > 1, vehNext: vs.length > 1 ? vs[(vi + 1) % vs.length].nombre : '', nextVeh: () => this.setState({ vehSel: s.vehSel + 1 }),
      pigs, pigTotalTxt: f(pigTotal), pigCount: pigs.length, newPig: () => this.openEd('cerditos'),
      lg: { ahorro: short(pigTotal), meses: saved.slice(0, mI + 1).filter((v) => meta > 0 && v >= meta).length, llenos: pigs.filter((g) => g.pct >= 100).length },
      plans, plan: { n: pl.n, d: c.planD[D.plan] }, metaTxt: f(meta), metaQTxt: f(meta / 2), bars, goalH: Math.round(meta / max * c.bar[0]),
      anualTxt: f(saved.reduce((a, b) => a + b, 0) + meta * (11 - mI)), septTxt: f(savedCur), septPct: meta > 0 ? Math.min(100, Math.round(savedCur / meta * 100)) : 0, faltaSeptTxt: f(Math.max(0, meta - savedCur)),
      sv: { mesTxt: f(savedCur), anioTxt: f(saved.reduce((a, b) => a + b, 0)), metaAnualTxt: f(meta * 12), anioPct: meta > 0 ? Math.round(saved.reduce((a, b) => a + b, 0) / (meta * 12) * 100) : 0 },
      openAhorro: () => this.openEd('ahorro'),
      ctlWarnOn: !!this.state.ctlWarn, ctlWarn: this.state.ctlWarn || {}, closeWarn: () => this.setState({ ctlWarn: null }),
      ctl: this.ctls(), hasCtl: (this.state.data.controles || []).length > 0, noCtl: !(this.state.data.controles || []).length, openCtl: () => this.openEd('controles'), porPer: this.porPersona(), hasPorPer: !!this.porPersona(),
      mesNombre: cap(MESL[mI]), mesLower: MESL[mI], mesCorto: MES[mI], anio: y,
      fechaLarga: cap(DIAS[now.getDay()]) + ', ' + now.getDate() + ' de ' + MESL[mI], fechaCorta: cap(DIAS[now.getDay()]).slice(0, 3) + '. ' + now.getDate() + ' ' + MES[mI] + ' ' + y,
      fechaAl: cap(DIAS[now.getDay()]) + ' ' + now.getDate() + ' · quincena ' + (now.getDate() > 15 ? 2 : 1) + ' de ' + MES[mI], edicion: mI * 2 + (now.getDate() > 15 ? 2 : 1), qRange: q.range,
      nombre, racha,
      sheetOn: s.sheet, openSheet: () => this.setState({ sheet: true, mvErr: '' }), closeSheet: () => this.setState({ sheet: false, mvErr: '' }), save: () => this.saveMov(),
      addCats: ADDS.map((label, i) => ({ label, cls: s.addCat === i ? 'on' : '', pick: () => this.setState({ addCat: i, mvErr: '' }) })),
      mv: { monto: cfM > 0 ? miles(cfM) : '', nota: s.mv.nota }, mvMonto: (e) => this.setState({ mv: Object.assign({}, s.mv, { monto: e.target.value.replace(/\D/g, '') }), mvErr: '' }), mvNota: (e) => this.setState({ mv: Object.assign({}, this.state.mv, { nota: e.target.value }) }),
      mvHasTargets: mvTargets.length > 0, mvTargets, mvCuotasOn, mvCuotas, mvCuotaTxt, mvTargetLbl: { tarjetas: '¿Con qué tarjeta?', vehiculos: '¿Qué vehículo?', cerditos: '¿A qué cerdito?', isub: '¿Qué tipo de ingreso?', ahorro: '¿A dónde va?' }[map.need] || '', mvHasErr: !!s.mvErr, mvErr: s.mvErr,
      toastOn: s.toast,
      panelOn: s.panel, closePanel: () => { this.setState({ panel: false, welcome: false }); }, looks, showAcc: !s.welcome,
      apTitle: s.welcome ? 'Elige tu estilo' : 'Ajustes',
      apSub: s.welcome ? 'Tu app viene con 5 estilos y tema claro u oscuro. Cámbialo cuando quieras con el botón de paleta.' : 'Tus cuentas, la nube y la apariencia de la app.',
      accRows: [
        { label: this.session ? 'Cambiar mi clave' : 'Entrar a mi cuenta', sub: this.session ? 'Usuario ' + userOf(this.session.user.email) : 'Con tu usuario y tu clave', color: '#5d9cec', open: () => this.openEd(this.session ? 'clave' : 'datos') },
        { label: 'Sueldos del mes', sub: (() => { const q = this.qIncome(qk(todayIso)); return 'Esta quincena: ' + f(q.total) + (q.est ? ' (estimado)' : ''); })(), color: '#22b573', open: () => this.openEd('sueldos') },
        { label: 'Vivienda y pagos fijos', sub: D.fijos.length ? D.fijos.length + ' · ' + f(D.fijos.reduce((a, x) => a + x.monto, 0)) + '/mes' : 'Arriendo, servicios, internet…', color: '#ee6545', open: () => this.openEd('fijos') },
        { label: 'Perfil', sub: D.perfil.nombre ? D.perfil.nombre + ' · salario estimado ' + f(D.perfil.ingresoQuincena) : 'Tu nombre y salario estimado', color: '#7a5cff', open: () => this.openEd('perfil') },
        { label: 'Tarjetas', sub: D.tarjetas.length ? D.tarjetas.length + ' registradas' : 'Ninguna todavía', color: '#6fa8ff', open: () => this.openEd('tarjetas') },
        { label: 'Vehículos', sub: vs.length ? vs.map((x) => x.nombre).join(', ') : 'Ninguno todavía', color: '#ff6b3d', open: () => this.openEd('vehiculos') },
        { label: 'Cerditos', sub: pigs.length ? pigs.length + ' · ' + f(pigTotal) : 'Ninguno todavía', color: '#ff6f91', open: () => this.openEd('cerditos') },
        { label: 'Los dos en la app', sub: (this.state.data.personas || []).length > 1 ? this.state.data.personas.join(' y ') + (this.state.data.prefs.quien ? ' · este celular: ' + this.state.data.prefs.quien : '') : 'Quién usa cada celular', color: '#e86aa6', open: () => this.openEd('pareja') },
        { label: 'Controles de gasto', sub: (this.state.data.controles || []).length ? this.state.data.controles.length + ' activos' : 'Límites por categoría o persona', color: '#22b573', open: () => this.openEd('controles') },
        { label: 'Créditos', sub: credits.length ? credits.length + ' · cuotas ' + f(cuotaTot) + '/mes' : 'Ninguno todavía', color: '#3cc59a', open: () => this.openEd('creditos') },
        { label: 'Seguridad del teléfono', sub: lock.enabled() ? 'PIN activo' + (lock.hasBio() ? ' · huella / Face ID' : '') + ' · datos cifrados' : 'Sin bloqueo · actívalo', color: '#e5484d', open: () => this.openEd('seguridad') },
        { label: 'Nube y copia de seguridad', sub: this.syncView().title, color: '#ffc94d', open: () => this.openEd('datos') }
      ],
      th: { light: D.prefs.theme === 'light' ? 'on' : '', dark: D.prefs.theme === 'dark' ? 'on' : '', auto: D.prefs.theme === 'auto' ? 'on' : '' }, themeX: 'translateX(' + (thIdx * 100) + '%)',
      setLight: () => this.mut((d) => { d.prefs.theme = 'light'; }), setDark: () => this.mut((d) => { d.prefs.theme = 'dark'; }), setAuto: () => this.mut((d) => { d.prefs.theme = 'auto'; }),
      replayFromPanel: () => this.replay(),
      morphOn: !!s.morph, morphCls: s.morph && s.morph.out ? 'morph out' : 'morph', morphBg: s.morph ? s.morph.bg : 'transparent',
      credits, credCount: credits.length, credCuotaTxt: f(cuotaTot), credSaldoTxt: f(saldoTot), credPctTxt: ingresoMes > 0 ? pctTxt(cuotaTot / ingresoMes * 100) : '—',
      openCred: () => this.setState({ cred: true, panel: false, sheet: false, ed: null }), closeCred: () => this.setState({ cred: false }), saveCred: () => this.saveCred(), credOn: s.cred, cf: s.cf,
      cfName: (e) => this.setCf('name', e.target.value), cfMonto: (e) => this.setCf('monto', e.target.value.replace(/[^0-9]/g, '')),
      cfTasa: (e) => this.setCf('tasa', e.target.value.replace(/[^0-9.,]/g, '')), cfPlazo: (e) => this.setCf('plazo', e.target.value.replace(/[^0-9]/g, '')), cfInicio: (e) => this.setCf('inicio', e.target.value),
      cfEa: () => this.setCf('tipo', 'ea'), cfMv: () => this.setCf('tipo', 'mv'), cfTipo: { ea: s.cf.tipo === 'ea' ? 'on' : '', mv: s.cf.tipo === 'mv' ? 'on' : '' }, cfTipoX: s.cf.tipo === 'mv' ? 'translateX(100%)' : 'translateX(0%)',
      cfMontoTxt: cp.monto > 0 ? f(cp.monto) : 'Escribe el monto sin puntos', cfOk, cfCls: cfOk ? 'ap-go' : 'ap-go off',
      cfCargos: s.cf.cargos && num(s.cf.cargos) > 0 ? miles(num(s.cf.cargos)) : '', cfSetCargos: (e) => this.setCf('cargos', e.target.value.replace(/[^0-9]/g, '')), cfBaseTxt: cpx ? 'Sin seguros la cuota sería ' + f(cpx.cuota) + '. Si tu extracto dice más, escribe aquí la diferencia.' : 'Seguro de vida, de todo riesgo, cuota de manejo… lo que el banco suma cada mes.', cfCuotaLbl: cpx && cpx.cargos > 0 ? 'cuota total · ' + f(cpx.cargos) + ' de seguros' : 'cuota mensual', cfCuotaTxt: cpx ? f(cpx.cuotaTot || cpx.cuota) : '—', cfIntTxt: cpx ? f(cpx.totalInt) : '—', cfEndTxt: cpx ? cpx.endTxt : '—', cfKTxt: cpx ? cpx.k + ' de ' + cpx.n : '—', cfSaldoTxt: cpx ? f(cpx.saldo) : '—',
      recs, tip: recs[0], recCount: recs.length, openAsist: () => this.openAsist(), closeAsist: () => this.setState({ asist: false }),
      asistOn: s.asist, asistLoading: s.asist && s.asistStep < 3, asistDone: s.asist && s.asistStep >= 3, asistMsg: ['Revisando tus gastos…', 'Calculando tus créditos…', 'Buscando oportunidades de ahorro…'][Math.min(2, s.asistStep)],
      edOn: !!s.ed, ed: s.ed ? this.edView(credx, cards, pigs) : {}, closeEd: () => this.closeEd(),
      sync: this.syncView(), syncNow: () => this.pull(), openClave: () => this.openEd('clave'), logout: () => this.logout(), exportData: () => this.exportData(), importData: (e) => this.importData(e), skipCloud: () => { lsSet('mf-sinnube', '1'); this.setState({ ed: null }); this.finishWelcome(); },
      movOn: !!movD, movD: movD || {}, closeMov: () => this.setState({ movSel: null, movConfirm: false }),
      logoutAll: () => this.logout(true),
      pigOn: !!this.pigView(), pg: this.pigView() || {}, crOn: !!this.crView(), crv: this.crView() || {}, tjOn: !!this.tjView(), tjv: this.tjView() || {},
      gateOn: s.gate && !s.splash, gt: { user: s.gUser, pass: s.gPass, err: s.gErr, busy: s.gBusy, txt: s.gMotivo === 'entrar' ? 'Entra para ver y guardar tus cuentas al día en este equipo.' : s.gMotivo === 'salir' ? 'Cerraste la sesión.' : 'Se cerró por 15 minutos sin usarla.',
        setUser: (e) => this.setState({ gUser: e.target.value.toLowerCase().replace(/\s/g, ''), gErr: '' }), setPass: (e) => this.setState({ gPass: e.target.value, gErr: '' }), go: (e) => { e.preventDefault(); this.abrir(); } },
      lockOn: s.locked, lk: { title: 'Mis Finanzas', msg: s.lockMsg, msgCls: s.lockErr ? 'err' : '', hasBio: lock.hasBio(), bio: () => this.unlockBio(), olvidoTxt: s.lockOlv ? 'Toca otra vez: borra este celular y entra con tu clave' : 'Olvidé el PIN', olvido: () => { if (!this.state.lockOlv) return this.setState({ lockOlv: true }); lock.forget(); location.reload(); },
        dots: [0, 1, 2, 3, 4, 5].map((i) => ({ cls: i < s.lockPin.length ? 'on' : '' })),
        keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => ({ label: k === 'del' ? '⌫' : k, aria: k === 'del' ? 'Borrar' : (k ? 'Número ' + k : ''), cls: k === '' ? 'hide' : (k === 'del' ? 'ghost' : ''), press: () => k && this.pressKey(k) })) }
    };
  }
  syncView() {
    const s = this.state.sync, ago = s.last ? Math.max(0, Math.round((Date.now() - s.last) / 60000)) : null;
    const agoTxt = ago === null ? '' : (ago < 1 ? 'hace un momento' : 'hace ' + ago + ' min'), who = 'usuario ' + userOf(s.email);
    if (!this.sb) return { cls: '', title: 'Solo en este teléfono', txt: 'Tus datos se guardan aquí.', logged: false };
    if (!this.session) return { cls: s.status === 'err' ? 'err' : '', title: 'Nube lista · inicia sesión', txt: s.msg || 'Entra con tu usuario para sincronizar.', logged: false };
    if (!this.aal2) return { cls: 'busy', title: 'Falta el código de dos pasos', txt: 'Escribe el código de tu app autenticadora para sincronizar.', logged: false };
    const t = { ok: ['ok', 'Sincronizado', 'Última sincronización ' + agoTxt + ' · ' + who], busy: ['busy', 'Sincronizando…', who], offline: ['', 'Sin conexión', 'Se guarda en el teléfono y se sube cuando vuelva el internet.'], err: ['err', 'Error de sincronización', s.msg], idle: ['busy', 'Conectando…', who] }[s.status] || ['', 'Conectado', who];
    return { cls: t[0], title: t[1], txt: t[2], logged: true };
  }
  edView(credx, cards, pigs) {
    const ed = this.state.ed, D = this.state.data, k = ed.kind, f = fmt, F = ed.form || {};
    const fld = (id, label, o) => Object.assign({ id: 'ed-' + id, label, isInput: true, isChoice: false, type: 'text', mode: 'text', ph: '', value: F[id] == null ? '' : F[id], ac: 'off', hasHint: false, hint: '',
      set: (e) => this.setEdF(id, o && o.numeric ? e.target.value.replace(/[^0-9]/g, '') : e.target.value) }, o || {}, o && o.hint ? { hasHint: true } : {});
    const money = (id, label, o) => { const n = num(F[id]); return fld(id, label, Object.assign({ numeric: true, mode: 'numeric', ph: '$ 0', value: n > 0 ? miles(n) : '' }, o || {})); };
    const choice = (id, label, opts) => ({ id: 'ed-' + id, label, isInput: false, isChoice: true, hasHint: false, opts: opts.map(([v, l]) => ({ label: l, cls: F[id] === v ? 'on' : '', pick: () => this.setEdF(id, v) })) });
    const del = (id) => ({ delTxt: ed.confirm === id ? '¿Seguro?' : 'Eliminar', delCls: ed.confirm === id ? 'danger' : '', del: () => this.edDel(id) });
    const base = { title: '', sub: '', canClose: !ed.welcome, hasList: false, listTitle: '', items: [], empty: false, emptyTxt: '', hasForm: true, formTitle: '', fields: [], hasErr: !!ed.err, err: ed.err, saveTxt: 'Guardar', saveCls: ed.busy ? 'ap-go off' : 'ap-go', save: () => this.edSave(), hasAlt: false, altTxt: '', alt: null, hasAlt2: false, alt2Txt: '', alt2: null, hasNote: false, note: '', hasQr: false, qr: '', secret: '', otpUri: '', copySecret: null, copyTxt: 'Copiar clave', hasMeter: false, meterW: 0, meterC: '', meterTxt: '', hasOk: !!ed.ok, ok: ed.ok || '', hasSave: true, hasCode: false, code: '', copyCode: null, copyCodeTxt: 'Copiar código', hasCancelEdit: !!ed.editId, cancelEdit: () => this.setState({ ed: Object.assign({}, ed, { editId: null, form: this.edDefaults(k), err: '' }) }), isDatos: false, welcome: !!ed.welcome };
    const editing = !!ed.editId;
    if (k === 'perfil') return Object.assign(base, { title: ed.welcome ? '¡Bienvenido!' : 'Perfil', sub: ed.welcome ? 'Dos datos y empezamos. Luego proteges la app, conectas la nube y eliges el estilo.' : 'Tu nombre y tu salario estimado por quincena.', formTitle: 'Tus datos',
      fields: [fld('nombre', '¿Cómo te llamas?', { ph: 'Tu nombre', ac: 'given-name' }), money('ingresoQuincena', 'Salario estimado por quincena', { hint: 'Se usa solo en las quincenas donde no registres lo que realmente recibiste (Ajustes → Sueldos del mes).' })], saveTxt: ed.welcome ? 'Continuar' : 'Guardar' });
    if (k === 'ahorro') {
      const mk = iso(new Date()).slice(0, 7), list = this.sortMovs(D.movs.filter((x) => x.tipo === 'aporte' && x.fecha.slice(0, 7) === mk));
      const tot = list.reduce((a, x) => a + x.monto, 0);
      return Object.assign(base, { title: 'Registrar ahorro', sub: 'Lo que guardes suma a tu meta del mes y del año. Puedes dejarlo como ahorro general o meterlo en un cerdito.', hasList: true, listTitle: 'Este mes · ' + f(tot),
        items: list.map((x) => ({ name: (x.monto < 0 ? '− ' : '+ ') + f(Math.abs(x.monto)) + (x.nota ? ' · ' + x.nota : ''), sub: dayTxt(x.fecha) + ' · ' + (x.cerditoId ? (D.cerditos.find((g) => g.id === x.cerditoId) || { nombre: '(eliminado)' }).nombre : 'Ahorro general'), color: x.monto < 0 ? '#e5484d' : '#22b573', canEdit: false,
          delTxt: ed.confirm === x.id ? '¿Seguro?' : 'Borrar', delCls: ed.confirm === x.id ? 'danger' : '', del: () => { if (this.state.ed.confirm !== x.id) return this.setState({ ed: Object.assign({}, this.state.ed, { confirm: x.id }) }); this.mut((d) => { d.movs = d.movs.filter((m) => m.id !== x.id); }); this.setState({ ed: Object.assign({}, this.state.ed, { confirm: null, ok: 'Borrado.' }) }); } })),
        empty: !list.length, emptyTxt: 'Aún no registras ahorro este mes.', formTitle: 'Nuevo ahorro',
        fields: [money('monto', '¿Cuánto guardaste?'), choice('destino', '¿A dónde va?', [['', 'Ahorro general']].concat(D.cerditos.map((g) => [g.id, g.nombre]))), fld('nota', 'Nota (opcional)', { ph: 'Ej. ahorro de la quincena' })], saveTxt: 'Guardar ahorro' });
    }
    if (k === 'pareja') {
      const names = [F.p1, F.p2].map((x) => String(x || '').trim()).filter(Boolean);
      return Object.assign(base, { title: ed.firstQuien ? '¿Quién usa este celular?' : 'Los dos en la app', canClose: true,
        sub: 'Escriban sus nombres y elijan quién usa este celular. Así cada gasto queda marcado con quién lo anotó y cada uno puede tener sus propios controles de gasto.',
        hasNote: true, note: this.shared() ? 'Sus dos usuarios ya están unidos: cada uno entra con su propio usuario y clave, y los dos ven las mismas cuentas.' : 'Para compartir: entren los dos con el mismo usuario y clave (Ajustes → Nube). Lo que anote uno le aparece al otro en segundos.',
        formTitle: '', fields: [fld('p1', 'Nombre 1', { ph: 'Ej. Patrick' }), fld('p2', 'Nombre 2', { ph: 'Ej. Natalia' }),
          { id: 'ed-quien', label: '¿Quién usa este celular?', isInput: false, isChoice: true, hasHint: false, opts: names.map((n) => ({ label: n, cls: F.quien === n ? 'on' : '', pick: () => this.setEdF('quien', n) })) }],
        saveTxt: 'Guardar' });
    }
    if (k === 'clave') return Object.assign(base, { title: ed.firstClave ? 'Pon tu propia clave' : 'Cambiar mi clave', sub: (ed.firstClave ? 'La que usaste es temporal. ' : '') + 'Usuario: ' + userOf((this.session && this.session.user.email) || ''), canClose: !ed.firstClave,
      hasNote: true, note: 'Mínimo 8 caracteres. Deja que el celular la guarde cuando te lo pregunte, así no se pierde.', hasOk: !!ed.ok, ok: ed.ok || '',
      fields: [fld('c1', 'Clave nueva', { type: 'password', ac: 'new-password' }), fld('c2', 'Repite la clave nueva', { type: 'password', ac: 'new-password' })], saveTxt: ed.busy ? 'Un momento…' : 'Guardar clave',
      hasAlt: !!ed.firstClave, altTxt: 'Ahora no', alt: () => this.setState({ ed: null }) });
    if (k === 'fijos') {
      const P = D.personas || [];
      return Object.assign(base, { title: 'Vivienda y pagos fijos', sub: 'Arriendo o hipoteca, administración, luz, agua, gas, internet… Lo que se paga todos los meses.', hasList: true, listTitle: 'Todos los meses · ' + f(D.fijos.reduce((a, x) => a + x.monto, 0)),
        items: D.fijos.map((x) => Object.assign({ name: x.nombre + ' · ' + f(x.monto), sub: TIPOS_FIJO[x.tipo] + (x.dia ? ' · el ' + x.dia : '') + (P.length > 1 ? ' · paga' + (x.quien === 'todos' ? 'n los dos' : ' ' + x.quien) : ''), color: '#ee6545', canEdit: true, edit: () => this.edEdit(x) }, del(x.id))),
        empty: !D.fijos.length, emptyTxt: 'Aún no hay pagos fijos.', formTitle: editing ? 'Editar pago fijo' : 'Agregar pago fijo', saveTxt: editing ? 'Guardar cambios' : 'Agregar', hasOk: !!ed.ok, ok: ed.ok || '',
        fields: [fld('nombre', '¿Qué pagan?', { ph: 'Ej. Arriendo, Luz, Internet' }), choice('tipo', 'Tipo', Object.entries(TIPOS_FIJO)), money('monto', 'Valor al mes', { hint: 'Si cambia cada mes (luz, agua), pon un aproximado: al pagarlo escribes el valor real.' }), fld('dia', 'Día de pago (opcional)', { numeric: true, mode: 'numeric', ph: 'Ej. 5' })]
          .concat(P.length > 1 ? [choice('quien', '¿Quién lo paga?', [['todos', 'Los dos']].concat(P.map((n) => [n, n])))] : []) });
    }
    if (k === 'pagarFijo') {
      const x = D.fijos.find((o) => o.id === ed.fijoId) || { nombre: '' }, mk = mesDe(new Date()), ya = D.movs.find((m) => m.fijoId === ed.fijoId && m.fijoMes === mk);
      return Object.assign(base, { title: x.nombre, sub: ya ? 'Pagado el ' + dayTxt(ya.fecha) + ': ' + f(ya.monto) + '.' : 'Pago de ' + MESL[new Date().getMonth()] + '. Se anota como gasto de la casa.', formTitle: ya ? 'Corregir el pago' : 'Registrar el pago',
        fields: [money('monto', '¿Cuánto pagaron?'), fld('fecha', 'Fecha', { type: 'date' })], saveTxt: ya ? 'Guardar cambio' : 'Marcar como pagado',
        hasAlt: true, altTxt: 'Editar este pago fijo', alt: () => { this.openEd('fijos'); setTimeout(() => this.edEdit(x), 0); },
        hasAlt2: !!ya, alt2Txt: 'Quitar el pago de este mes', alt2: () => { this.mut((d) => { d.movs = d.movs.filter((m) => m.id !== ya.id); }, { recount: true }); this.setState({ ed: null }); } });
    }
    if (k === 'sueldos') {
      const P = personasDe(D), now = new Date(), ms = [-2, -1, 0, 1].map((n) => mesDe(new Date(now.getFullYear(), now.getMonth() + n, 1))), [yy, mm] = F.mk.split('-').map(Number), prev = mesDe(new Date(yy, mm - 2, 1));
      const total = P.reduce((a, _, i) => a + num(F['q1_' + i]) + num(F['q2_' + i]) + num(F['ex_' + i]), 0), hayPrev = sueldosMes(D, prev).some((p) => p.q1 + p.q2 > 0);
      const ver = (mk, form) => this.setState({ ed: Object.assign({}, this.state.ed, { form: form || this.sueldoForm(mk), err: '', ok: '' }) });
      return Object.assign(base, { title: 'Sueldos del mes', sub: 'Escribe lo que le llega a cada uno. Déjalo vacío si todavía no ha llegado.', formTitle: (P.length > 1 ? 'Entre los dos: ' : 'Total: ') + f(total), hasOk: !!ed.ok, ok: ed.ok || '',
        fields: [{ id: 'ed-mk', label: 'Mes', isInput: false, isChoice: true, hasHint: false, opts: ms.map((mk) => ({ label: cap(MESL[+mk.slice(5) - 1]), cls: F.mk === mk ? 'on' : '', pick: () => ver(mk) })) }]
          .concat(...P.map((n, i) => [money('q1_' + i, n + ' · primera quincena'), money('q2_' + i, n + ' · segunda quincena'), money('ex_' + i, n + ' · extras, recargos y otros')])),
        saveTxt: 'Guardar sueldos', hasAlt: hayPrev, altTxt: 'Copiar los sueldos de ' + MESL[+prev.slice(5) - 1],
        alt: () => { const a = this.sueldoForm(prev), o = Object.assign({}, this.state.ed.form); P.forEach((_, i) => { o['q1_' + i] = a['q1_' + i]; o['q2_' + i] = a['q2_' + i]; }); ver(F.mk, o); } });
    }
    if (k === 'controles') {
      const P = D.personas || [], CAT = { todo: 'Todos los gastos', diario: 'Diario', tarjeta: 'Tarjeta', vehiculo: 'Vehículo', hogar: 'Hogar' };
      const qOpts = [['todos', 'Los dos']].concat(P.map((n) => [n, n]));
      return Object.assign(base, { title: 'Controles de gasto', sub: 'Pon un límite a lo que gastan: por categoría, por mes o quincena, de los dos o de cada uno. La app te avisa cuando te acercas.',
        hasList: true, listTitle: 'Controles', items: this.ctls().map((c) => Object.assign({ name: c.nombre, sub: c.usadoTxt + ' de ' + c.limTxt + ' · ' + c.quienTxt, color: c.color, canEdit: true, edit: () => this.edEdit(c.raw) }, del(c.id))),
        empty: !D.controles.length, emptyTxt: 'Aún no tienen controles. Crea el primero abajo.',
        formTitle: editing ? 'Editar control' : 'Nuevo control', saveTxt: editing ? 'Guardar cambios' : 'Crear control', hasOk: !!ed.ok, ok: ed.ok || '',
        fields: [fld('nombre', 'Nombre', { ph: 'Ej. Mercado, Salidas, Gasolina' }), money('limite', 'Límite de gasto'),
          choice('periodo', 'Cada', [['m', 'Mes'], ['q', 'Quincena']]),
          choice('cat', 'Qué gastos cuenta', Object.entries(CAT)),
          choice('quien', 'De quién', P.length > 1 ? qOpts : [['todos', 'Todos']])] });
    }
    if (k === 'meta') return Object.assign(base, { title: 'Mi meta de ahorro', sub: 'Fija cuánto quieres guardar cada mes. Lo que abones a tus cerditos cuenta para esta meta.', formTitle: 'Meta mensual',
      fields: [money('metaMensual', '¿Cuánto quieres ahorrar al mes?', { hint: 'Tu ingreso de este mes: ' + f(this.per('m').ingreso) + '. Como referencia, el 20% sería ' + f(this.per('m').ingreso * 0.2) + '.' })], saveTxt: 'Guardar meta' });
    if (k === 'ingresos') {
      const keys = []; let kk = qk(iso(new Date())); for (let i = 0; i < 6; i++) { keys.push(kk); kk = qPrev(kk); }
      return Object.assign(base, { title: 'Ingresos por quincena', sub: 'Registra lo que realmente recibiste: salario, extras, recargos y otros. Donde no registres salario uso tu estimado (' + f(D.perfil.ingresoQuincena) + ').', hasList: true, listTitle: 'Últimas quincenas',
        items: keys.map((key, i) => { const q = this.qIncome(key); return { name: (i === 0 ? 'Esta quincena · ' : '') + qLabel(key) + ' · ' + f(q.total), sub: q.est ? 'Salario estimado' + (q.by.extra + q.by.otro > 0 ? ' + extras/otros ' + f(q.by.extra + q.by.otro) : '') : 'Salario ' + f(q.by.salario) + ' · extras ' + f(q.by.extra) + ' · otros ' + f(q.by.otro), color: q.est ? '#9aa0a6' : '#22b573', canEdit: true, edit: () => this.setState({ ed: Object.assign({}, this.state.ed, { form: this.incForm(key), err: '', ok: '' }) }), delTxt: 'Ver', delCls: '', del: () => this.setState({ ed: Object.assign({}, this.state.ed, { form: this.incForm(key), err: '', ok: '' }) }) }; }),
        formTitle: 'Quincena ' + qLabel(F.q || keys[0]), fields: [{ id: 'ed-q', label: 'Quincena', isInput: false, isChoice: true, hasHint: false, opts: keys.map((key) => ({ label: qLabel(key), cls: F.q === key ? 'on' : '', pick: () => this.setState({ ed: Object.assign({}, this.state.ed, { form: this.incForm(key), err: '', ok: '' }) }) })) },
          money('salario', 'Salario recibido', { hint: 'Déjalo vacío para usar el estimado.' }), money('extra', 'Horas extra y recargos'), money('otro', 'Otros ingresos', { hint: 'Ventas, bonos, arriendos, etc.' })],
        saveTxt: 'Guardar quincena' });
    }
    if (k === 'seguridad') {
      const on = lock.enabled(), pinF = (id, label, o) => fld(id, label, Object.assign({ numeric: true, mode: 'numeric', type: 'password', ph: '••••••', ac: 'off' }, o || {}));
      const o2 = Object.assign(base, { title: ed.welcome ? 'Protege tu app' : 'Seguridad del teléfono', sub: 'Un PIN de 6 números cifra tus datos dentro de este teléfono. La app se bloquea sola si la dejas más de 1 minuto.' });
      if (!on) return Object.assign(o2, { formTitle: 'Crear PIN', hasNote: true, note: 'Si olvidas el PIN no se pueden recuperar los datos del teléfono; si usas la nube, entras de nuevo con tu usuario y se descargan.',
        fields: [pinF('pin', 'PIN nuevo (6 números)'), pinF('pin2', 'Repite el PIN')], saveTxt: ed.busy ? 'Cifrando…' : 'Activar bloqueo',
        hasAlt: !!ed.bioOk || !!ed.welcome, altTxt: ed.welcome ? 'Ahora no' : 'Activar huella / Face ID', alt: () => (ed.welcome ? this.secNext() : this.secBio()) });
      return Object.assign(o2, { formTitle: 'Cambiar PIN', hasNote: true, note: 'Bloqueo activo · datos cifrados (AES-256)' + (lock.hasBio() ? ' · huella / Face ID activa' : ''),
        fields: [pinF('pinOld', 'PIN actual'), pinF('pin', 'PIN nuevo'), pinF('pin2', 'Repite el PIN nuevo')], saveTxt: ed.busy ? 'Un momento…' : 'Cambiar PIN',
        hasAlt: true, altTxt: ed.welcome ? 'Continuar' : (lock.hasBio() ? 'Quitar huella / Face ID' : 'Activar huella / Face ID (usa el PIN actual)'), alt: () => (ed.welcome ? this.secNext() : this.secBio()),
        hasAlt2: !ed.welcome, alt2Txt: ed.confirmOff ? 'Confirmar: quitar bloqueo' : 'Quitar bloqueo', alt2: () => this.secDisable() });
    }
    if (k === 'tarjetas') return Object.assign(base, { title: 'Tarjetas de crédito', sub: 'Lo que compres con ellas se suma a lo usado; los pagos lo restan.', hasList: true, listTitle: 'Tus tarjetas',
      items: D.tarjetas.map((t, i) => Object.assign({ name: t.nombre + (t.ult4 ? ' •• ' + t.ult4 : ''), sub: 'Usado ' + cards[i].usedTxt + ' de ' + f(t.cupo) + (t.pago ? ' · paga el ' + t.pago : ''), color: '#6fa8ff', canEdit: true, edit: () => this.edEdit(t) }, del(t.id))),
      empty: !D.tarjetas.length, emptyTxt: 'Aún no tienes tarjetas.', formTitle: editing ? 'Editar tarjeta' : 'Agregar tarjeta', saveTxt: editing ? 'Guardar cambios' : 'Agregar tarjeta',
      fields: [fld('nombre', 'Nombre', { ph: 'Ej. Visa Oro' }), fld('ult4', 'Últimos 4 dígitos (opcional)', { numeric: true, mode: 'numeric', ph: '4821' }), money('cupo', 'Cupo total'), money('usadoInicial', 'Deuda actual en la tarjeta', { hint: 'Lo que debes hoy. Los consumos que registres se suman a esto.' }), money('cuotaIni', '¿Cuánto pagas al mes de esa deuda?', { hint: 'Míralo en el extracto. Con esto te digo cuántas cuotas faltan y lo cuento en los pagos del mes.' }),
        fld('corte', 'Día de corte', { numeric: true, mode: 'numeric', ph: 'Ej. 28' }), fld('pago', 'Día de pago', { numeric: true, mode: 'numeric', ph: 'Ej. 12' })] });
    if (k === 'vehiculos') return Object.assign(base, { title: 'Vehículos', sub: 'Tu moto o carro: kilometraje, aceite y SOAT.', hasList: true, listTitle: 'Tus vehículos',
      items: D.vehiculos.map((v) => Object.assign({ name: v.nombre, sub: (v.tipo === 'carro' ? 'Carro' : 'Moto') + ' · ' + miles(v.km || 0) + ' km' + (v.soat ? ' · SOAT ' + dayTxt(v.soat) : ''), color: '#ff6b3d', canEdit: true, edit: () => this.edEdit(v) }, del(v.id))),
      empty: !D.vehiculos.length, emptyTxt: 'Aún no tienes vehículos.', formTitle: editing ? 'Editar vehículo' : 'Agregar vehículo', saveTxt: editing ? 'Guardar cambios' : 'Agregar vehículo',
      fields: [fld('nombre', 'Nombre', { ph: 'Ej. Mi moto' }), choice('tipo', 'Tipo', [['moto', 'Moto'], ['carro', 'Carro']]), fld('km', 'Kilometraje actual', { numeric: true, mode: 'numeric', ph: 'Ej. 11520', value: num(F.km) > 0 ? String(num(F.km)) : '' }),
        fld('aceiteKm', 'Próximo cambio de aceite (km)', { numeric: true, mode: 'numeric', ph: 'Ej. 12000', value: num(F.aceiteKm) > 0 ? String(num(F.aceiteKm)) : '' }), fld('aceiteCada', 'Cambias el aceite cada (km)', { numeric: true, mode: 'numeric', ph: F.tipo === 'carro' ? '5000' : '3000' }),
        fld('soat', 'SOAT vence', { type: 'date' })] });
    if (k === 'cerditos') return Object.assign(base, { title: 'Cerditos', sub: 'Metas de ahorro. Abónales con + en la pantalla Cerditos o desde el botón +.', hasList: true, listTitle: 'Tus cerditos',
      items: D.cerditos.map((g, i) => Object.assign({ name: g.nombre, sub: pigs[i].amt + ' de ' + f(g.meta) + ' · ' + pigs[i].pctTxt, color: '#ff6f91', canEdit: true, edit: () => this.openPig(g.id) }, del(g.id))),
      empty: !D.cerditos.length, emptyTxt: 'Aún no tienes cerditos.', formTitle: editing ? 'Editar cerdito' : 'Nuevo cerdito', saveTxt: editing ? 'Guardar cambios' : 'Crear cerdito',
      fields: [fld('nombre', 'Nombre', { ph: 'Ej. Viaje a Cartagena' }), money('meta', '¿Cuánto quieres ahorrar?'), money('inicial', 'Ya tengo ahorrado (opcional)'), fld('fecha', 'Meta para (opcional)', { type: 'month' })] });
    if (k === 'creditos') return Object.assign(base, { title: 'Créditos', sub: 'Calculo cuota, saldo e intereses con la tasa y el plazo.', hasList: true, listTitle: 'Tus créditos',
      items: D.creditos.map((cr, i) => Object.assign({ name: cr.name, sub: f(credx[i].x.cuotaTot || credx[i].x.cuota) + '/mes · saldo ' + f(credx[i].x.saldo), color: '#3cc59a', canEdit: true, edit: () => this.openCr(cr.id, 'editar') }, del(cr.id))),
      empty: !D.creditos.length, emptyTxt: 'Aún no tienes créditos.', formTitle: '', saveTxt: '+ Agregar crédito' });
    // datos / nube
    const cf = this.state.cloudForm, setC = (key, clean) => (e) => this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { [key]: clean ? clean(e.target.value) : e.target.value }), ed: Object.assign({}, this.state.ed, { err: '' }) });
    const cfld = (id, label, o) => Object.assign({ id: 'cl-' + id, label, isInput: true, isChoice: false, type: 'text', mode: 'text', ph: '', value: cf[id], ac: 'off', hasHint: false, hint: '', set: setC(id, o && o.clean) }, o || {}, o && o.hint ? { hasHint: true } : {});
    const stage = this.authStage(), crear = cf.modo === 'crear';
    const o = Object.assign(base, { title: ed.welcome ? 'Hola, entra a tu cuenta' : 'Nube y copia de seguridad', sub: ed.welcome ? 'Entra con tu usuario y tu clave. Nada más: sin códigos.' : 'Tus datos siempre se guardan en el teléfono; la nube es la copia sincronizada y protegida.', isDatos: true });
    if (stage === 'config') return Object.assign(o, { formTitle: 'Conectar Supabase (avanzado)', fields: [cfld('url', 'Project URL', { type: 'url', mode: 'url', ph: 'https://xxxx.supabase.co' }), cfld('key', 'Clave anon / publishable', { ph: 'eyJhbGciOi… o sb_publishable_…' })], saveTxt: 'Conectar' });
    if (stage === 'login') {
      const pc = passCheck(cf.password, cf.user), colors = ['#e5484d', '#f76b15', '#f5a524', '#46a758', '#22b573'];
      const modo = { id: 'cl-modo', label: '¿Ya tienes usuario?', isInput: false, isChoice: true, hasHint: false, opts: [['entrar', 'Entrar'], ['crear', 'Crear usuario']].map(([v, l]) => ({ label: l, cls: cf.modo === v ? 'on' : '', pick: () => this.setState({ cloudForm: Object.assign({}, this.state.cloudForm, { modo: v }), ed: Object.assign({}, this.state.ed, { err: '' }) }) })) };
      const fields = [modo, cfld('user', 'Usuario', { ph: 'ej. natalia', ac: 'username', clean: (v) => v.toLowerCase().replace(/\s/g, '') }), cfld('password', 'Contraseña', { type: 'password', ph: crear ? 'Mínimo 8 caracteres' : 'Tu contraseña', ac: crear ? 'new-password' : 'current-password' })];
      if (crear) fields.push(cfld('password2', 'Repite la contraseña', { type: 'password', ac: 'new-password' }));
      return Object.assign(o, { formTitle: crear ? 'Crear usuario' : 'Entrar', fields, saveTxt: ed.busy ? 'Un momento…' : (crear ? 'Crear usuario' : 'Entrar'),
        hasMeter: crear && cf.password.length > 0, meterW: (pc.score + 1) * 20, meterC: colors[pc.score], meterTxt: pc.ok ? 'Contraseña fuerte ✓' : 'Falta: ' + pc.missing.join(', '),
        hasNote: crear, note: crear ? 'Creen un solo usuario para los dos (ej. "familia"). Cada uno entra con ese mismo usuario y clave en su celular.' : 'Usen el mismo usuario y clave en los dos celulares para ver y anotar todo juntos.',
        hasAlt: !this.cloud.builtin, altTxt: 'Usar otro proyecto de Supabase', alt: () => this.resetCloud() });
    }
    if (stage === 'enroll') {
      const ei = this.enrollInfo || {};
      return Object.assign(o, { formTitle: 'Activa la verificación en dos pasos', hasNote: true, note: '1) Si ya habías agregado Mis Finanzas antes en tu autenticador, bórrala. 2) Agrega esta clave: escanea el QR, toca "Abrir autenticador" o pégala. 3) Escribe aquí el código de 6 dígitos. No compartas esta clave ni fotos de ella.',
        hasQr: !!ei.qr, qr: ei.qr || '', secret: ei.secret || '', otpUri: ei.uri || '#', copyTxt: this.state.copied ? 'Copiada ✓' : 'Copiar clave',
        copySecret: () => { try { navigator.clipboard.writeText(ei.secret); this.setState({ copied: true }); setTimeout(() => this.setState({ copied: false }), 2000); } catch (e) {} },
        fields: [cfld('code', 'Código de 6 dígitos', { mode: 'numeric', ph: '123456', ac: 'one-time-code', clean: (v) => v.replace(/\D/g, '').slice(0, 6) })], saveTxt: ed.busy ? 'Verificando…' : 'Verificar y activar',
        hasAlt: true, altTxt: 'Cancelar y salir', alt: () => this.logout() });
    }
    if (stage === 'verify') return Object.assign(o, { formTitle: 'Código de verificación', hasNote: true, note: 'Abre tu app autenticadora y escribe el código de 6 dígitos de "Mis Finanzas".',
      fields: [cfld('code', 'Código de 6 dígitos', { mode: 'numeric', ph: '123456', ac: 'one-time-code', clean: (v) => v.replace(/\D/g, '').slice(0, 6) })], saveTxt: ed.busy ? 'Verificando…' : 'Verificar',
      hasAlt: true, altTxt: 'Salir', alt: () => this.logout() });
    return Object.assign(o, { hasForm: false });
  }
  render() {
    const v = this.vals();
    const tc = document.querySelector('meta[name=theme-color]');
    const L = LOOKS.find((x) => x.id === this.look());
    if (tc && L) tc.setAttribute('content', L[this.isDark() ? 'dark' : 'light'].bg);
    return view(v, html);
  }
}

render(h(App), document.getElementById('app'));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
