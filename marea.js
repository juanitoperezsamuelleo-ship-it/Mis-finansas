/* Estilo Marea: superficies suaves, coral de día y turquesa de noche. */
export default function marea(v, html) {
  const m = v.mr;
  const ico = (d, s = 22) => html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d}></path></svg>`;
  const I = { casa: 'M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z', lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', tarjeta: 'M3 7.5A2.5 2.5 0 0 1 5.500 5h13A2.500 2.500 0 0 1 21 7.500v9a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500zM3 10h18M7 15h4', gota: 'M12 3.500c3.500 4 6 7 6 10.200a6 6 0 0 1-12 0C6 10.500 8.500 7.500 12 3.500z', mas: 'M12 5v14M5 12h14', camp: 'M6 16.500V11a6 6 0 1 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', x: 'M6 6l12 12M18 6 6 18', ok: 'M5 12.500 10 17l9-10', ir: 'M9 6l6 6-6 6' };
  const tanque = (w, cls) => html`<div class=${'mr-tank ' + (cls || '')} role="img" aria-label=${w + '% ahorrado'}><div class=${'mr-liq' + (w > 0 ? '' : ' no')} style=${'height:' + (w > 0 ? Math.max(7, w) : 0) + '%'}></div><b>${w}%</b></div>`;
  const pagos = (l) => l.map((p) => html`<button class=${'mr-pay ' + p.cls} onClick=${p.open}><span class="mr-chk">${p.cls === 'ok' ? ico(I.ok, 16) : null}</span><span class="g"><b>${p.nombre}</b><small>${p.sub}</small></span><span class="r"><b>${p.monto}</b><small>${p.est}</small></span></button>`);
  const seg = html`<div class="mr-seg">${v.periods.map((p) => html`<button class=${p.cls} onClick=${p.pick}>${p.label}</button>`)}</div>`;
  const cab = (t, extra) => html`<div class="mr-h"><h1>${t}</h1>${extra || null}</div>`;

  const inicio = () => html`<div class="scroll" key="i"><div class="mr-col">
    <header class="mr-top"><div class="g"><small>${m.saludo}</small><h1>${v.nombre}</h1><button class="mr-sy" onClick=${m.openSy}><span class=${'sync-dot ' + m.syC}></span>${m.syT}</button></div>
      <button class="mr-rnd" onClick=${m.goDeudas} aria-label=${'Pagos pendientes: ' + m.nPend}>${ico(I.camp)}${m.hayPend ? html`<em>${m.nPend}</em>` : null}</button>
      <button class="mr-rnd" onClick=${m.openAj} aria-label="Ajustes"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"></path><circle cx="16" cy="7" r="2.700"></circle><circle cx="8" cy="17" r="2.700"></circle></svg></button></header>

    <section class=${'mr-card mr-hero' + (m.neg ? ' neg' : '')}>
      <div class="mr-hr"><div class="g"><h2>${m.puedeLbl}</h2><div class="mr-big">${m.puede}</div>
        <p>${m.sinIng ? 'Escribe los sueldos del mes para calcularlo.' : m.neg ? 'Con lo que entra no alcanza para lo que falta pagar.' : html`Ya guardaste <b>${m.ahorrado}</b>. Quedan <b>${m.queda}</b> por guardar.`}</p></div>${tanque(m.nivel)}</div>
      ${m.aviso ? html`<button class="mr-avi" onClick=${v.openTarjetas}><span class="g">${m.avisoTxt}</span>${ico(I.ir, 18)}</button>` : null}
      ${m.verC ? html`<dl class="mr-cta">${m.cuenta.map((c) => html`<div><dt>${c.l}${c.n ? html`<small>${c.n}</small>` : null}</dt><dd>${c.v}</dd></div>`)}</dl>` : null}
      <div class="mr-2"><button class="mr-btn go" onClick=${v.openAhorro}>Guardar plata</button><button class="mr-btn" onClick=${m.toggleC} aria-expanded=${m.verC}>${m.verTxt}</button></div>
    </section>

    <section><div class="mr-h2"><h2>Sueldos de ${m.mes}</h2><button class="mr-lnk" onClick=${m.openSueldos}>Escribir</button></div>
      <div class=${'mr-sue n' + Math.min(2, m.sueldos.length)}>${m.sueldos.map((p) => html`<button class=${'mr-well ' + p.cls} onClick=${m.openSueldos}><small>${p.nombre}</small><b>${p.total}</b><small>${p.sub}</small></button>`)}</div></section>

    <section class="mr-card">${seg}
      <div class="mr-don"><div class="mr-ring"><svg viewBox="0 0 150 150" aria-hidden="true">${m.cats.map((c) => html`<circle class=${c.cls} cx="75" cy="75" r="58" fill="none" stroke-width=${c.on ? 21 : 16} stroke-dasharray=${c.dash} stroke-dashoffset=${c.off} transform="rotate(-90 75 75)" style=${'stroke:' + c.color} onClick=${c.pick}></circle>`)}</svg><div class="mr-hub"><small>${m.dLbl}</small><b>${m.dTot}</b></div></div>
        <div class="g mr-leg">${m.cats.map((c) => html`<button class=${c.cls} onClick=${c.pick} aria-pressed=${c.on}><i style=${'background:' + c.color}></i><span>${c.n}</span><b>${c.pct}</b></button>`)}</div></div>
    </section>

    ${m.hayPagos ? html`<section class="mr-card"><div class="mr-h2 in"><h2>Falta pagar <b>${m.porPagar}</b></h2><button class="mr-lnk" onClick=${m.goDeudas}>Ver todos</button></div>${m.hayPend ? pagos(m.prox) : html`<p class="mr-p">Todo lo de ${m.mes} está pagado.</p>`}</section>`
      : html`<button class="mr-card mr-add" onClick=${m.openFijos}><span class="g"><b>Agrega el arriendo y los servicios</b><small>Así la cuenta del mes sale completa</small></span>${ico(I.mas)}</button>`}
    ${v.tip ? html`<button class="mr-card mr-add" onClick=${v.openAsist}><span class="g"><b>${v.tip.title}</b><small>Ver ${v.recCount} recomendaciones</small></span>${ico(I.ir)}</button>` : null}
  </div></div>`;

  const gastos = () => html`<div class="scroll" key="g"><div class="mr-col">${cab('Movimientos')}${seg}
    ${m.personas.length ? html`<div class="mr-chips">${m.personas.map((p) => html`<button class=${'mr-chip ' + p.cls} onClick=${p.pick}>${p.label}</button>`)}</div>` : null}
    ${m.sinMovs ? html`<div class="mr-card mr-vac"><b>No hay movimientos aquí</b><p>Toca + para anotar un gasto, un ingreso o un ahorro.</p></div>` : null}
    ${m.grupos.map((g) => html`<section key=${g.k}><div class="mr-h2"><h2>${g.t}</h2><span>${g.tot}</span></div><div class="mr-card mr-list">${g.items.map((r) => html`<button class="mr-row" onClick=${r.open}><i style=${'background:' + r.dot}></i><span class="g"><b>${r.t}</b><small>${r.s}</small></span><b class="n">${r.v}</b></button>`)}</div></section>`)}
    ${v.veh.real ? html`<section><div class="mr-h2"><h2>${v.veh.nombre}</h2><button class="mr-lnk" onClick=${v.openVehiculos}>Editar</button></div><div class="mr-card mr-3"><div><small>Kilometraje</small><b>${v.veh.kmTxt}</b></div><div><small>Aceite</small><b>${v.veh.aceiteFaltaTxt}</b></div><div><small>SOAT</small><b>${v.veh.soatTxt}</b></div></div></section>` : null}
  </div></div>`;

  const deudas = () => html`<div class="scroll" key="d"><div class="mr-col">${cab('Pagos y deudas')}
    <section class="mr-card"><h2 class="mr-t">Deben en total</h2><div class="mr-big">${m.deuda}</div>
      ${m.sinDeuda ? html`<p class="mr-p">No tienen deudas registradas.</p>` : html`<div class="mr-split"><span style=${'width:' + m.dTjW + '%'}></span></div><div class="mr-spl"><span><i></i>Tarjetas <b>${m.dTj}</b></span><span><i class="b"></i>Créditos <b>${m.dCr}</b></span></div>${m.finTxt ? html`<p class="mr-p">${m.finTxt}</p>` : null}`}</section>

    <section><div class="mr-h2"><h2>Pagos de ${m.mes}</h2><button class="mr-lnk" onClick=${m.openFijos}>+ Vivienda o fijo</button></div>
      ${m.hayPagos ? html`<div class="mr-card"><div class="mr-prg"><span>${m.pagosTxt}</span><b>Falta ${m.porPagar}</b></div><div class="mr-bar"><span style=${'width:' + m.pagosW + '%'}></span></div>${pagos(m.pagos)}</div>`
      : html`<div class="mr-card mr-vac"><b>Aquí va lo que pagan cada mes</b><p>Arriendo o hipoteca, administración, luz, agua, gas, internet.</p><button class="mr-btn go" onClick=${m.openFijos}>Agregar el primero</button></div>`}</section>

    <section><div class="mr-h2"><h2>Tarjetas</h2><button class="mr-lnk" onClick=${v.openTarjetas}>+ Tarjeta</button></div>
      ${m.tjs.map((t) => html`<button class="mr-card mr-deu" onClick=${t.open}><div class="mr-prg"><b>${t.nombre}</b><b>${t.used}</b></div><div class=${'mr-bar' + (t.alto ? ' mal' : '')}><span style=${'width:' + t.w + '%'}></span></div><div class="mr-prg s"><span>${t.falta}</span><span>${t.cuotas || 'Cupo ' + t.cupo}</span></div></button>`)}
      ${m.tjs.length ? null : html`<p class="mr-p">Sin tarjetas registradas.</p>`}</section>

    <section><div class="mr-h2"><h2>Créditos</h2><button class="mr-lnk" onClick=${v.openCred}>+ Crédito</button></div>
      ${m.crs.map((c) => html`<button class="mr-card mr-deu" onClick=${c.open}><div class="mr-prg"><b>${c.nombre}</b><b>${c.saldo}</b></div><div class="mr-bar b"><span style=${'width:' + c.w + '%'}></span></div><div class="mr-prg s"><span>${c.falta}</span><span>${c.cuota}</span></div></button>`)}
      ${m.crs.length ? null : html`<p class="mr-p">Sin créditos registrados.</p>`}</section>
    <button class="mr-card mr-add" onClick=${v.openAsist}><span class="g"><b>¿Cuál pagar primero?</b><small>Recomendaciones con sus propios números</small></span>${ico(I.ir)}</button>
  </div></div>`;

  const ahorro = () => html`<div class="scroll" key="a"><div class="mr-col">${cab('Ahorro')}
    <section class="mr-card"><div class="mr-hr"><div class="g"><h2 class="mr-t">Ahorrado en ${m.mes}</h2><div class="mr-big">${m.ahorrado}</div><p>De una meta de <b>${m.metaTxt}</b>. Faltan <b>${m.ahorrarFalta}</b>.</p></div>${tanque(m.metaPct)}</div>
      <button class="mr-btn go w" onClick=${v.openAhorro}>Registrar ahorro</button></section>
    <section class="mr-card"><div class="mr-prg"><label for="mr-meta">Meta del mes</label><b class="mr-mid">${m.metaTxt}</b></div>
      <input id="mr-meta" class="mr-rng" type="range" min="0" max=${m.lim} step="10000" value=${m.metaV} onInput=${m.metaIn} onChange=${m.metaSet} style=${'--w:' + m.metaW + '%'} />
      <div class="mr-prg s"><span>$ 0</span><span>${m.limTxt}</span></div><p class=${'mr-p' + (m.metaMal ? ' mal' : '')}>${m.metaMsg}</p></section>
    <section class="mr-card mr-3"><div><small>Este año</small><b>${v.sv.anioTxt}</b></div><div><small>Meta del año</small><b>${v.sv.metaAnualTxt}</b></div><div><small>Avance</small><b>${v.sv.anioPct}%</b></div></section>
    <section><div class="mr-h2"><h2>Cerditos</h2><button class="mr-lnk" onClick=${v.newPig}>+ Cerdito</button></div>
      ${v.pigs.length ? html`<div class="mr-pigs">${v.pigs.map((g) => html`<button class="mr-card" onClick=${g.open}>${tanque(g.pct, 'h')}<b>${g.name}</b><small>${g.amt} de ${g.goal}</small></button>`)}</div>` : html`<p class="mr-p">Un cerdito es una meta con nombre: el viaje, la cuota inicial, una emergencia.</p>`}</section>
    <section><div class="mr-h2"><h2>Controles de gasto</h2><button class="mr-lnk" onClick=${v.openCtl}>+ Control</button></div>
      ${v.ctl.map((c) => html`<button class="mr-card mr-deu" onClick=${c.open}><div class="mr-prg"><b>${c.nombre}</b><b>${c.usadoTxt} <small>de ${c.limTxt}</small></b></div><div class=${'mr-bar' + (c.pct >= 100 ? ' mal' : c.pct >= 80 ? ' ojo' : ' b')}><span style=${'width:' + c.w + '%'}></span></div><div class="mr-prg s"><span>${c.quienTxt}</span><span>${c.estado}</span></div></button>`)}
      ${v.noCtl ? html`<p class="mr-p">Ponle un límite al mercado, a las salidas o a la gasolina, para los dos o para cada uno.</p>` : null}</section>
  </div></div>`;

  const tab = (id, l, d, go) => html`<button class=${'mr-tab ' + (v.tb[id] || '')} onClick=${go} aria-current=${v.tb[id] ? 'page' : null}>${ico(d)}<span>${l}</span></button>`;
  return html`<div class=${'mr ' + v.themeCls}>
    <div class="mr-sky" aria-hidden="true"><i></i><i></i><i></i></div>
    ${v.isInicio ? inicio() : v.isGastos ? gastos() : v.isDeudas ? deudas() : ahorro()}
    <nav class="mr-nav">${tab('inicio', 'Inicio', I.casa, v.goInicio)}${tab('gastos', 'Gastos', I.lista, v.goGastos)}
      <button class="mr-fab" onClick=${v.openSheet} aria-label="Anotar movimiento">${ico(I.mas, 26)}</button>
      ${tab('deudas', 'Deudas', I.tarjeta, m.goDeudas)}${tab(v.isCerditos ? 'cerditos' : 'plan', 'Ahorro', I.gota, v.goPlan)}</nav>
    ${v.sheetOn ? html`<div class="mr-scrim" onClick=${v.closeSheet}></div><div class="mr-sheet" role="dialog" aria-label="Anotar movimiento">
      <div class="mr-h2 in"><h2>Anotar</h2><button class="mr-rnd s" onClick=${v.closeSheet} aria-label="Cerrar">${ico(I.x, 18)}</button></div>
      <label class="mr-l" for="mr-monto">Monto</label><input id="mr-monto" class="mr-in big" value=${v.mv.monto} onInput=${v.mvMonto} inputmode="numeric" placeholder="$ 0" />
      <div class="mr-l">¿Qué es?</div><div class="mr-chips w">${v.addCats.map((a) => html`<button class=${'mr-chip ' + a.cls} onClick=${a.pick}>${a.label}</button>`)}</div>
      ${v.mvHasTargets ? html`<div class="mr-l">${v.mvTargetLbl}</div><div class="mr-chips w">${v.mvTargets.map((a) => html`<button class=${'mr-chip ' + a.cls} onClick=${a.pick}>${a.label}</button>`)}</div>` : null}
      ${v.mvCuotasOn ? html`<div class="mr-l">¿A cuántas cuotas?</div><div class="mr-chips w">${v.mvCuotas.map((a) => html`<button class=${'mr-chip ' + a.cls} onClick=${a.pick}>${a.label}</button>`)}</div><p class="mr-p">${v.mvCuotaTxt}</p>` : null}
      <label class="mr-l" for="mr-nota">Nota</label><input id="mr-nota" class="mr-in" value=${v.mv.nota} onInput=${v.mvNota} placeholder="Ej. mercado de la semana" />
      ${v.mvHasErr ? html`<div class="ap-err" role="alert">${v.mvErr}</div>` : null}
      <button class="mr-btn go w" onClick=${v.save}>Guardar</button></div>` : null}
    ${v.toastOn ? html`<div class="toast mr-toast" role="status">${ico(I.ok, 18)}Guardado</div>` : null}
    ${v.splashOn ? html`<div class=${'mr-spl0 ' + v.splashCls}><div class="mr-peb"><div class="mr-liq"></div></div><b>Mis Finanzas</b></div>` : null}
  </div>`;
}
