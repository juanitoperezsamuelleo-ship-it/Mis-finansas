/* Cuentas del mes: qué entra, qué sale, qué falta pagar y cuánto se puede ahorrar.
   Funciones puras (sin interfaz) para poder probarlas aparte. */
const pad = (n) => String(n).padStart(2, '0');
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
export const mesDe = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1);
export const TIPOS_FIJO = { vivienda: 'Vivienda', servicios: 'Servicios', otro: 'Otro pago fijo' };

/* nombres de la casa; si aún no los han escrito, una sola persona */
export function personasDe(D) { const P = (D.personas || []).filter(Boolean); return P.length ? P : [D.perfil.nombre || 'Yo']; }
export function duenoDe(x, P) { return P.includes(x.de) ? x.de : (P.includes(x.por) ? x.por : P[0]); }

/* sueldos de un mes por persona: {nombre, q1, q2, extra, total} */
export function sueldosMes(D, mk) {
  const P = personasDe(D), ing = D.movs.filter((x) => x.tipo === 'ingreso' && x.fecha.slice(0, 7) === mk);
  return P.map((nombre) => {
    const m = ing.filter((x) => duenoDe(x, P) === nombre), sal = m.filter((x) => x.sub === 'salario');
    const q1 = sum(sal.filter((x) => +x.fecha.slice(8, 10) <= 15), (x) => x.monto), q2 = sum(sal.filter((x) => +x.fecha.slice(8, 10) > 15), (x) => x.monto);
    const extra = sum(m.filter((x) => x.sub !== 'salario'), (x) => x.monto);
    return { nombre, q1, q2, extra, total: q1 + q2 + extra };
  });
}

/* deja los ingresos de una persona en un mes con los valores dados */
export function ponerSueldo(d, mk, nombre, nv, hoy, uid) {
  const P = personasDe(d), cur = sueldosMes(d, mk).find((s) => s.nombre === nombre) || { q1: 0, q2: 0, extra: 0 };
  const hk = mesDe(hoy) === mk ? hoy.getDate() : 0;
  const suyo = (x) => x.tipo === 'ingreso' && x.fecha.slice(0, 7) === mk && duenoDe(x, P) === nombre;
  const add = (sub, dia, monto, nota) => d.movs.push({ id: uid(), fecha: mk + '-' + pad(dia), ts: Date.now(), tipo: 'ingreso', cat: 'ingreso', sub, monto, nota, de: nombre });
  [['q1', 1], ['q2', 16]].forEach(([q, ini]) => {
    if (nv[q] === cur[q]) return;
    const en = (x) => (+x.fecha.slice(8, 10) > 15) === (q === 'q2');
    d.movs = d.movs.filter((x) => !(suyo(x) && x.sub === 'salario' && en(x)));
    const dia = (hk > 15) === (q === 'q2') && hk ? hk : ini;
    if (nv[q] > 0) add('salario', dia, nv[q], 'Sueldo de ' + nombre);
  });
  if (nv.extra !== cur.extra) {
    if (nv.extra > cur.extra) add('extra', hk || 1, nv.extra - cur.extra, 'Extras de ' + nombre);
    else { d.movs = d.movs.filter((x) => !(suyo(x) && x.sub !== 'salario')); if (nv.extra > 0) add('extra', hk || 1, nv.extra, 'Extras de ' + nombre); }
  }
}

/* pagos del mes: vivienda y fijos, créditos y tarjetas */
export function pagosMes(D, hoy, calc) {
  const mk = mesDe(hoy), out = [];
  (D.fijos || []).forEach((x) => {
    const m = D.movs.find((v) => v.fijoId === x.id && v.fijoMes === mk);
    out.push({ clase: 'fijo', id: x.id, nombre: x.nombre, tipo: TIPOS_FIJO[x.tipo] || TIPOS_FIJO.otro, quien: x.quien || 'todos', dia: x.dia || 0, monto: m ? m.monto : x.monto, pagado: !!m });
  });
  D.creditos.forEach((c) => {
    const [y, m] = String(c.inicio).split('-').map(Number), el = (hoy.getFullYear() - y) * 12 + hoy.getMonth() + 1 - m, x = calc.credito(c, hoy);
    const p = (c.pagos || []).find((v) => v.mes === mk), viejo = D.movs.find((v) => v.credId === c.id && v.cuotaMes === mk);
    if (!p && !viejo && (el < 1 || el > x.n)) return;
    out.push({ clase: 'credito', id: c.id, nombre: c.name, tipo: 'Crédito', quien: 'todos', dia: c.dia || 0, monto: Math.round(p ? p.monto : viejo ? viejo.monto : x.cuota + x.cargos), pagado: !!(p || viejo) });
  });
  const iso = mk + '-' + pad(hoy.getDate());
  D.tarjetas.forEach((t) => {
    const c = calc.tarjeta(t, D.movs, iso); if (!(c.pagoMes > 0)) return;
    out.push({ clase: 'tarjeta', id: t.id, nombre: t.nombre, tipo: 'Tarjeta', quien: 'todos', dia: t.pago || 0, monto: Math.round(c.falta > 0 ? c.falta : c.pagadoPeriodo), pagado: c.falta <= 0 });
  });
  return out.sort((a, b) => a.pagado - b.pagado || (a.dia || 99) - (b.dia || 99));
}

/* cuánto se puede ahorrar este mes, contando plata que entra y sale de verdad:
   las compras con tarjeta cuentan cuando se paga la tarjeta, no al comprar. */
export function resumenMes(D, hoy, ingreso, calc) {
  const mk = mesDe(hoy), y = hoy.getFullYear(), m = hoy.getMonth(), ult = new Date(y, m + 1, 0).getDate(), enMes = D.movs.filter((x) => x.fecha.slice(0, 7) === mk);
  let salio = sum(enMes, (x) => (x.tipo === 'gasto' && !x.tarjetaId) || x.tipo === 'pagoTarjeta' ? x.monto : 0);
  // cuotas y abonos de créditos marcados como pagados pero no anotados como gasto
  D.creditos.forEach((c) => {
    salio += sum((c.pagos || []).filter((p) => p.mes === mk && !D.movs.some((x) => x.pagoId === p.id)), (p) => p.monto);
    salio += sum((c.abonos || []).filter((a) => a.fecha.slice(0, 7) === mk && !D.movs.some((x) => x.abonoId === a.id)), (a) => a.monto);
  });
  const pagos = pagosMes(D, hoy, calc), porPagar = sum(pagos.filter((p) => !p.pagado), (p) => p.monto);
  // gasto diario esperado hasta fin de mes: promedio de los últimos 30 días
  const dia = (n) => { const d = new Date(y, m, hoy.getDate() - n); return mesDe(d) + '-' + pad(d.getDate()); };
  const corr = D.movs.filter((x) => x.tipo === 'gasto' && !x.tarjetaId && (x.cat === 'diario' || x.cat === 'vehiculo') && x.fecha > dia(30) && x.fecha <= dia(0));
  let dias = 30;
  const gs = D.movs.filter((x) => x.tipo === 'gasto');
  if (gs.length) { const p0 = gs.reduce((a, x) => (x.fecha < a ? x.fecha : a), '9999'); if (p0 > dia(30)) dias = Math.max(7, Math.round((new Date(y, m, hoy.getDate()) - new Date(p0 + 'T00:00')) / 864e5) + 1); }
  const diario = Math.round(sum(corr, (x) => x.monto) / dias), resto = ult - hoy.getDate(), estimado = diario * resto;
  const ahorrado = sum(enMes, (x) => (x.tipo === 'aporte' ? x.monto : 0)), puede = Math.round(ingreso - salio - porPagar - estimado);
  return { ingreso, salio, porPagar, pagos, diario, resto, estimado, ahorrado, puede, queda: puede - ahorrado };
}

/* foto de todas las deudas */
export function deudas(D, hoy, calc) {
  const iso = mesDe(hoy) + '-' + pad(hoy.getDate());
  const tj = sum(D.tarjetas, (t) => calc.tarjeta(t, D.movs, iso).used), cr = sum(D.creditos, (c) => calc.credito(c, hoy).saldo);
  let fin = null;
  D.creditos.forEach((c) => { const x = calc.credito(c, hoy); if (x.saldo > 0 && (!fin || x.n - x.k > fin.meses)) fin = { meses: x.n - x.k, txt: x.endTxt }; });
  return { tarjetas: tj, creditos: cr, total: tj + cr, fin };
}
