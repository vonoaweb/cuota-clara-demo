/* corregir-meses.js — cambiar qué meses cubre un pago, o de qué casa es (Mallorca, 22-dic-2026).
 *
 * El caso: un recibo que venía del sistema anterior con enero 2027 por $3,000 y sin diciembre. Se corrige el mes
 * sin tocar el folio ni el dinero. Los pagos adelantados que se trajeron están en dos lados: como pago de la casa
 * (cubre sus meses) y como ingreso del histórico (mueve el banco y los reportes). Aquí se corrigen los dos juntos.
 */
window.CC = window.CC || {};

CC.CorregirMeses = (function () {
  'use strict';
  var MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function esc(t) { return CC.ui.esc(t); }
  function inicio() { return CC.Store.condominio().inicio || '0000-00'; }
  function nombre(per) { return CC.fmt.periodo(per); }
  function numero(n) { return r2(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function clave(unidadId) { var u = CC.Store.unidad(unidadId); return u ? String(u.clave) : ''; }
  function ingresosHist() { var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive(); return (mv && mv.ingresos) || []; }

  /** El ingreso del histórico que es el mismo recibo que este pago. */
  function gemelo(p) {
    if (!p || !p.folioCV) return null;
    var c = clave(p.unidadId);
    return ingresosHist().filter(function (x) { return String(x.folio) === String(p.folioCV) && String(x.casa) === c; })[0] || null;
  }
  /** Al revés: el pago de la casa que corresponde a un ingreso del histórico. */
  function pagoDeHist(x) {
    if (!x || !x.folio || !x.casa) return null;
    return CC.Store.todosLosPagos().filter(function (p) { return !p.cancelado && String(p.folioCV || '') === String(x.folio) && clave(p.unidadId) === String(x.casa); })[0] || null;
  }

  /** Lo que cubre hoy el pago: sus meses, los otros conceptos y lo que queda a favor. */
  function reparto(p) {
    var x = CC.Model.repartoPagos(p.unidadId)[p.id] || { lineas: [], aFavor: 0 }, por = {}, otras = [];
    x.lineas.forEach(function (l) {
      if (l.tipo === 'cuota') por[l.periodo] = r2((por[l.periodo] || 0) + l.monto);
      else otras.push({ cargoId: l.cargoId, monto: l.monto, concepto: l.concepto });
    });
    return { meses: Object.keys(por).sort().map(function (k) { return { per: k, monto: por[k] }; }), otras: otras, aFavor: r2(x.aFavor) };
  }

  /** Los dos selectores, mes y año. */
  function selectores(per, attr) {
    var a = Number(per.slice(0, 4)), hoy = Number(CC.per.hoy().slice(0, 4)), anios = [], y;
    for (y = Math.min(a, hoy - 2); y <= Math.max(a, hoy + 2); y++) anios.push(y);
    return '<select class="input" ' + attr + '="m" aria-label="Mes">' + MES.map(function (m, i) {
      var v = ('0' + (i + 1)).slice(-2); return '<option value="' + v + '"' + (v === per.slice(5) ? ' selected' : '') + '>' + m + '</option>';
    }).join('') + '</select><select class="input" ' + attr + '="a" aria-label="Año">' + anios.map(function (n) { return '<option' + (n === a ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select>';
  }

  function html(p) {
    return '<div style="margin-top:16px"><span class="field__lab">Meses que cubre este pago</span><div id="cmFilas"></div>' +
      '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn btn--sm btn--soft" id="cmMas">' + CC.ui.icono('mas', 'i--sm') + ' Agregar mes</button><span class="field__hint" id="cmSuma" style="margin:0"></span></div></div>';
  }

  /** Conecta el editor. Regresa { meses, tocado } vivo. monto() y unidad() leen la ventana. */
  function conectar(cuerpo, p, monto, unidad) {
    var r = reparto(p), e = { meses: r.meses, otras: r.otras, tocado: false };
    var caja = cuerpo.querySelector('#cmFilas'), sumaEl = cuerpo.querySelector('#cmSuma');
    function suma() { return r2(e.meses.concat(e.otras).reduce(function (a, m) { return a + (Number(m.monto) || 0); }, 0)); }
    e.pintarSuma = function () {
      var t = r2(monto()), s = suma(), d = r2(t - s);
      sumaEl.innerHTML = !e.meses.length && !e.otras.length
        ? 'Sin meses fijos: <strong>' + esc(CC.fmt.money2(t)) + ' queda como saldo a favor</strong> y se descuenta solo al generar cada mes.'
        : 'Repartido ' + esc(CC.fmt.money2(s)) + ' de ' + esc(CC.fmt.money2(t)) + (Math.abs(d) < 0.005 ? '. Cuadra.' : d > 0 ? '. <strong>Quedan ' + esc(CC.fmt.money2(d)) + ' a favor.</strong>' : '. <strong style="color:var(--crit)">Sobran ' + esc(CC.fmt.money2(-d)) + ' en los meses.</strong>');
    };
    function pintar() {
      caja.innerHTML = e.meses.map(function (m, i) {
        return '<div class="mesfila" data-cmfila="' + i + '">' + selectores(m.per, 'data-cmsel') + '<input class="input num" type="text" inputmode="decimal" data-monto data-cmmonto value="' + esc(m.monto) + '" aria-label="Monto de ' + esc(nombre(m.per)) + '">' +
          '<button type="button" class="iconbtn" data-cmquita title="Quitar este mes">' + CC.ui.icono('cerrar', 'i--sm') + '</button></div>';
      }).join('') + e.otras.map(function (o) { return '<p class="field__hint" style="margin-top:8px">También cubre: ' + esc(o.concepto) + ' · ' + esc(CC.fmt.money2(o.monto)) + '</p>'; }).join('');
      caja.querySelectorAll('[data-cmfila]').forEach(function (f) {
        var m = e.meses[Number(f.getAttribute('data-cmfila'))], s = f.querySelectorAll('select');
        s.forEach(function (x) { x.onchange = function () { m.per = s[1].value + '-' + s[0].value; e.tocado = true; }; });
        f.querySelector('[data-cmmonto]').addEventListener('input', function (ev) { m.monto = r2(CC.Importar.numero(ev.target.value)); e.tocado = true; e.pintarSuma(); });
        f.querySelector('[data-cmquita]').onclick = function () { e.meses.splice(e.meses.indexOf(m), 1); e.tocado = true; pintar(); };
      });
      e.pintarSuma();
    }
    cuerpo.querySelector('#cmMas').onclick = function () {
      var u = CC.Store.unidad(unidad()), cuota = u ? CC.Model.cuota(u) : 0, resta = r2(monto() - suma()), l = e.meses.map(function (m) { return m.per; }).sort();
      e.meses.push({ per: l.length ? CC.per.suma(l[l.length - 1], 1) : CC.per.hoy(), monto: resta > 0 ? Math.min(resta, cuota || resta) : 0 });
      e.tocado = true; pintar();
    };
    pintar();
    return e;
  }

  function alto(t) { var e = new Error(t); e.bloqueo = true; throw e; }

  /** Revisa los meses pedidos contra la casa. Lanza un aviso claro si algo no se puede; si no, dice qué cargos faltan. */
  function revisar(p, unidadId, monto, meses, otras) {
    var u = CC.Store.unidad(unidadId), rep = CC.Model.repartoPagos(unidadId), usado = {}, quien = {}, vistos = {}, casa = 'la casa ' + u.clave;
    if (unidadId !== p.unidadId && otras.length) alto('Este pago también cubre ' + otras[0].concepto + ', que es de la otra casa: elimínalo y regístralo en ' + casa);
    Object.keys(rep).forEach(function (id) {
      if (id === p.id) return;
      rep[id].lineas.forEach(function (l) { usado[l.cargoId] = r2((usado[l.cargoId] || 0) + l.monto); quien[l.cargoId] = rep[id].pago; });
    });
    var total = r2(meses.concat(otras).reduce(function (a, m) { return a + m.monto; }, 0));
    if (total > monto + 0.005) alto('Los meses suman ' + CC.fmt.money2(total) + ' y el pago es de ' + CC.fmt.money2(monto));
    var pm = CC.HistorialPagos.porMes(u, CC.HistorialPagos.registros(u).filter(function (r) { return r.pagoId !== p.id; }));
    return meses.map(function (m) {
      if (!(m.monto > 0)) alto('Falta el monto de ' + nombre(m.per).toLowerCase());
      if (vistos[m.per]) alto(nombre(m.per) + ' está dos veces');
      vistos[m.per] = 1;
      var c = CC.Store.cargos().filter(function (k) { return k.unidadId === unidadId && k.tipo === 'cuota' && k.periodo === m.per; });
      var elegido = c.filter(function (k) { return Number(k.monto) - (usado[k.id] || 0) > 0.005; })[0], ya = pm[m.per];
      if (c.length && !elegido) alto(nombre(m.per) + ' ya está pagado en ' + casa + (quien[c[0].id] ? ' con el recibo ' + (quien[c[0].id].folioCV || CC.Comprobantes.folio('P-', quien[c[0].id].folio)) : ''));
      if (!c.length && m.per < inicio()) alto(nombre(m.per) + (ya && ya.pagado > 0 ? ' ya está pagado en ' + casa + (ya.reg ? ' con el recibo ' + ya.reg.folio : '') : ' no aparece como adeudo de ' + casa));
      var cabe = elegido ? r2(Number(elegido.monto) - (usado[elegido.id] || 0)) : CC.Model.cuota(u);
      if (m.monto > cabe + 0.005) alto('En ' + nombre(m.per).toLowerCase() + ' caben ' + CC.fmt.money2(cabe) + '; lo demás va en otro mes');
      if (!elegido && CC.Store.mesCerrado(m.per)) alto(nombre(m.per) + ' ya está cerrado');
      return { mes: m, cargo: elegido || null, nuevo: elegido ? null : cuotaDe(u, m.per) };
    });
  }
  function cuotaDe(u, per) {
    return { unidadId: u.id, periodo: per, tipo: 'cuota', concepto: 'Cuota de mantenimiento ' + nombre(per), monto: CC.Model.cuota(u), fechaVence: CC.per.vence(per, CC.Store.condominio().diaVencimiento) };
  }

  /** El ingreso del histórico queda igual que el pago: fecha, casa, monto, cuenta, forma y meses. */
  function igualarHist(p, x, montoAntes, motivo) {
    if (!x) return;
    var r = reparto(p), ini = inicio();
    // si el recibo traía además meses de antes, esos se conservan
    var viejas = Number(x.monto) > montoAntes + 0.005 ? CC.HistorialPagos.partes(x.concepto, x.monto).filter(function (k) { var m = CC.HistorialPagos.mesDe(k.concepto); return !m || m < ini; }) : [];
    var txt = viejas.map(function (k) { return k.concepto + ' ' + numero(k.monto); })
      .concat(r.meses.map(function (m) { return 'Mantenimiento ' + nombre(m.per) + ' ' + numero(m.monto); }))
      .concat(r.otras.map(function (o) { return o.concepto + ' ' + numero(o.monto); }))
      .concat(r.aFavor > 0.005 ? ['Mantenimiento saldo a favor ' + numero(r.aFavor)] : []).join(' ');
    CC.Store.ajustarHistorico('ing', x, Object.assign({}, x, { fecha: p.fecha, casa: clave(p.unidadId), cuenta: p.cuenta, forma: p.metodo, monto: r2(Number(x.monto) - montoAntes + Number(p.monto)), concepto: txt }), motivo || 'Capturado con error');
  }

  /**
   * Guarda la corrección del pago. ed es lo que regresó conectar(); si no tocaron los meses ni la casa, solo cambian los datos.
   * Regresa el pago o null si no había nada que cambiar.
   */
  function guardar(p, cambios, unidadId, ed) {
    var otraCasa = unidadId !== p.unidadId, x = gemelo(p), montoAntes = Number(p.monto), viejos = {}, nuevos = [], r;
    if (x && cambios.fecha.slice(0, 7) >= inicio()) alto('Este recibo es de antes de ' + nombre(inicio()).toLowerCase() + ': la fecha tiene que ser anterior');
    if (ed.tocado || otraCasa) {
      var plan = revisar(p, unidadId, cambios.monto, ed.meses, ed.otras);
      (CC.Model.repartoPagos(p.unidadId)[p.id] || { lineas: [] }).lineas.forEach(function (l) { viejos[l.cargoId] = 1; });
      (p.aplica || []).forEach(function (a) { viejos[a.cargoId] = 1; });
      if ([CC.per.de(p.fecha), p.periodo, CC.per.de(cambios.fecha)].some(function (m) { return CC.Store.mesCerrado(m); })) alto('El mes de este pago ya está cerrado. El comité tendría que reabrirlo');
      nuevos = plan.filter(function (k) { return k.nuevo; }).map(function (k) { return k.nuevo; });
      if (nuevos.length) CC.Store.agregarCargos(nuevos);
      cambios.aplica = plan.map(function (k) { return { cargoId: (k.cargo || k.nuevo).id, monto: k.mes.monto }; }).concat(ed.otras.map(function (o) { return { cargoId: o.cargoId, monto: o.monto }; }));
      if (!cambios.aplica.length) cambios.aplica = null;
      var primero = ed.meses.map(function (m) { return m.per; }).sort()[0], del = CC.per.de(cambios.fecha);
      cambios.periodo = primero && primero > del ? primero : p.periodo <= del ? p.periodo : del;
      if (otraCasa) cambios.unidadId = unidadId;
      if (p.enCondoVive) cambios.nota = ed.meses.length ? 'Pagado por adelantado en el sistema anterior: ' + ed.meses.map(function (m) { return nombre(m.per).toLowerCase(); }).join(', ') : cambios.nota;
    } else if ((!p.aplica || !p.aplica.length) && cambios.fecha) {
      cambios.periodo = CC.per.de(cambios.fecha);
    }
    try { r = CC.Store.editarPago(p.id, cambios); }
    catch (e) { nuevos.forEach(function (c) { CC.Store.borrarCargo(c.id); }); throw e; }
    if (!r) return null;
    // las cuotas de meses que no han llegado y que ya nadie paga se quitan: se generan cuando toque
    var tocados = {};
    CC.Store.pagos().forEach(function (q) { if (!q.cancelado) (q.aplica || []).forEach(function (a) { tocados[a.cargoId] = 1; }); });
    if (cambios.aplica !== undefined) Object.keys(viejos).forEach(function (id) {
      var c = CC.Store.cargo(id);
      if (c && c.tipo === 'cuota' && !tocados[id] && c.periodo > CC.per.hoy() && !CC.Store.mesCerrado(c.periodo)) CC.Store.borrarCargo(id);
    });
    igualarHist(CC.Store.pago(p.id), x, montoAntes);
    return r;
  }

  /** Un recibo del histórico que en realidad pagó meses que ya son de Cuota Clara: se vuelve pago adelantado de la casa. */
  function revisarAdelantoHist(x) {
    var u = CC.Store.unidades().filter(function (k) { return String(k.clave) === String(x.casa); })[0], ini = inicio();
    var meses = CC.HistorialPagos.partes(x.concepto, x.monto).map(function (k) { return { per: CC.HistorialPagos.mesDe(k.concepto), monto: k.monto }; }).filter(function (m) { return m.per && m.per >= ini; });
    if (!meses.length) return null;
    if (!u) alto('Para pasarlo a ' + nombre(meses[0].per).toLowerCase() + ' falta la casa');
    var total = r2(meses.reduce(function (a, m) { return a + m.monto; }, 0));
    var plan = revisar({ id: '', unidadId: u.id }, u.id, total, meses, []);
    return function () {
      var nuevos = plan.filter(function (k) { return k.nuevo; }).map(function (k) { return k.nuevo; });
      if (nuevos.length) CC.Store.agregarCargos(nuevos);
      CC.Store.agregarPago({ unidadId: u.id, fecha: x.fecha, monto: total, metodo: x.forma, cuenta: x.cuenta || 'banco', periodo: meses.map(function (m) { return m.per; }).sort()[0],
        referencia: String(x.folio), folioCV: x.folio, enCondoVive: true, aplica: plan.map(function (k) { return { cargoId: (k.cargo || k.nuevo).id, monto: k.mes.monto }; }),
        nota: 'Pagado por adelantado en el sistema anterior: ' + meses.map(function (m) { return nombre(m.per).toLowerCase(); }).join(', ') });
    };
  }

  /* ---------- Meses salteados ----------
   * Mallorca, 22-dic-2026: quitaron una anualidad para corregirla cuando la nueva ya estaba registrada. La nueva se
   * había ido a los meses siguientes, y quedó 2028 pagado y 2027 sin pagar.
   */
  /** Los pagos vivos de la casa que cubren cuotas de meses que no han llegado, del más viejo al más nuevo. */
  function conAdelanto(unidadId) {
    var hoy = CC.per.hoy(), rep = CC.Model.repartoPagos(unidadId);
    return Object.keys(rep).map(function (id) { return rep[id].pago; }).filter(function (p) {
      return !p.cancelado && rep[p.id].lineas.some(function (l) { return l.tipo === 'cuota' && l.periodo > hoy; });
    }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.folio || 0) - (b.folio || 0); });
  }
  /** Los meses sin pagar que quedaron antes del último adelantado. [] si van corridos. */
  function huecos(unidadId) {
    var a = CC.HistorialPagos.adelanto(unidadId, CC.per.hoy()), hoy = CC.per.hoy(), ini = inicio(), pagado = {}, out = [];
    if (!a) return out;
    CC.Model.situacion(unidadId, '9999-12').lineas.forEach(function (l) { if (l.cargo.tipo === 'cuota' && l.pendiente <= 0.005) pagado[l.cargo.periodo] = 1; });
    a.meses.forEach(function (m) { pagado[m.periodo] = 1; });
    for (var p = hoy >= ini ? hoy : ini; p < a.hasta; p = CC.per.suma(p, 1)) if (!pagado[p]) out.push(p);
    return out;
  }
  /** Recorre los pagos adelantados para que cubran desde el primer mes sin pagar. No mueve dinero ni folios. */
  function acomodar(unidadId) {
    var hoy = CC.per.hoy(), ini = inicio(), base = hoy >= ini ? hoy : ini, u = CC.Store.unidad(unidadId), n = 0;
    conAdelanto(unidadId).forEach(function (p) {
      var rep = CC.Model.repartoPagos(unidadId), r = reparto(p), usado = {}, meses = r.meses.filter(function (m) { return m.per < base; });
      var bolsa = r2(r.aFavor + r.meses.reduce(function (a, m) { return a + (m.per >= base ? m.monto : 0); }, 0));
      Object.keys(rep).forEach(function (id) { if (id !== p.id) rep[id].lineas.forEach(function (l) { usado[l.cargoId] = r2((usado[l.cargoId] || 0) + l.monto); }); });
      for (var per = base, g = 0; bolsa > 0.005 && g < 60; per = CC.per.suma(per, 1), g++) {
        var c = CC.Store.cargos().filter(function (k) { return k.unidadId === unidadId && k.tipo === 'cuota' && k.periodo === per; });
        var libre = c.filter(function (k) { return Number(k.monto) - (usado[k.id] || 0) > 0.005; })[0];
        if (c.length && !libre) continue;
        var toma = Math.min(bolsa, libre ? r2(Number(libre.monto) - (usado[libre.id] || 0)) : CC.Model.cuota(u));
        if (!(toma > 0.005)) break;
        meses.push({ per: per, monto: r2(toma) }); bolsa = r2(bolsa - toma);
      }
      var igual = JSON.stringify(meses) === JSON.stringify(r.meses);
      if (!igual && guardar(p, { monto: Number(p.monto), fecha: p.fecha, nota: p.enCondoVive ? p.nota : 'Pago adelantado ' + meses.map(function (m) { return m.per; }).sort().filter(function (m, i, l) { return i === 0 || i === l.length - 1; }).map(CC.fmt.periodoCorto).join(' – ') }, unidadId, { meses: meses, otras: r.otras, tocado: true })) n++;
    });
    return n;
  }
  /** Recibos que se eliminaron del histórico pero siguen cubriendo meses (se podía antes de la 1.1.22). */
  function fantasmas(unidadId) {
    var quitados = {}, c = clave(unidadId);
    CC.Store.ajustesHistorico().forEach(function (a) { if (a.tipo === 'ing' && !a.nuevo && String(a.antes.casa) === c) quitados[String(a.antes.folio)] = 1; });
    return CC.Store.pagos().filter(function (p) { return p.unidadId === unidadId && !p.cancelado && p.folioCV && quitados[String(p.folioCV)] && !gemelo(p); });
  }
  function lista(l) {
    return l.length > 3 ? nombre(l[0]).toLowerCase() + ' a ' + nombre(l[l.length - 1]).toLowerCase() : l.map(function (m) { return nombre(m).toLowerCase(); }).join(', ');
  }
  /** El aviso de la casa, con su botón. */
  function aviso(u) {
    var f = fantasmas(u.id), h = huecos(u.id);
    if (!f.length && !h.length) return '';
    return '<div class="note note--meses"><div>' + (f.length
      ? '<strong>El recibo ' + esc(f.map(function (p) { return p.folioCV; }).join(', ')) + ' se eliminó, pero sus meses siguen contando como pagados.</strong> Por eso un pago nuevo se va a los meses siguientes.'
      : '<strong>Hay meses salteados: falta ' + esc(lista(h)) + '</strong> y ya están pagados meses posteriores, hasta ' + esc(nombre(CC.HistorialPagos.adelanto(u.id, CC.per.hoy()).hasta).toLowerCase()) + '.') +
      '</div><button type="button" class="btn btn--sm noprint" data-acomodar="' + esc(u.id) + '">Acomodar los meses</button></div>';
  }
  function conectarAviso(raiz) {
    raiz.querySelectorAll('[data-acomodar]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-acomodar');
        try {
          fantasmas(id).forEach(function (p) { CC.Store.cancelarPago(p.id, 'Su recibo ya se había eliminado del histórico'); });
          acomodar(id);
        } catch (e) { CC.ui.toast(e.message || 'No se pudo acomodar', 'crit'); return; }
        var a = CC.HistorialPagos.adelanto(id, CC.per.hoy());
        CC.ui.toast(a ? 'Listo: pagado hasta ' + nombre(a.hasta).toLowerCase() : 'Listo', 'good'); CC.redibujar();
      };
    });
  }

  /** El resumen de cobranza del sistema anterior con las correcciones ya puestas: lo que se movió de mes o de casa, y lo eliminado. */
  function resumen() {
    var cv = CC.Store.cobranzaCondoVive() || {}, aj = CC.Store.ajustesHistorico().filter(function (a) { return a.tipo === 'ing' && a.antes.casa; });
    if (!aj.length || !cv.Mantenimiento) return cv;
    var man = JSON.parse(JSON.stringify(cv.Mantenimiento)), ini = inicio();
    aj.forEach(function (a) {
      [[a.antes, -1], [a.nuevo, 1]].forEach(function (k) {
        if (!k[0]) return;
        CC.HistorialPagos.partes(k[0].concepto, k[0].monto).forEach(function (q) {
          var per = CC.HistorialPagos.mesDe(q.concepto), t = per && per < ini && man[per.slice(0, 4)], i = per ? Number(per.slice(5)) - 1 : 0;
          if (!t) return;
          var f = (t.casas || {})[k[0].casa];
          // lo que está como adeudo no se toca: eso lo llevan los cargos de la casa
          if (!f || Number(f[i]) < 0) return;
          f[i] = Math.max(0, r2((Number(f[i]) || 0) + k[1] * q.monto)) || null;
          if (t.ingresos) t.ingresos[i] = r2((Number(t.ingresos[i]) || 0) + k[1] * q.monto);
        });
      });
    });
    return Object.assign({}, cv, { Mantenimiento: man });
  }

  return { huecos: huecos, acomodar: acomodar, conAdelanto: conAdelanto, aviso: aviso, conectarAviso: conectarAviso, gemelo: gemelo, pagoDeHist: pagoDeHist, html: html, conectar: conectar, guardar: guardar, selectores: selectores, revisarAdelantoHist: revisarAdelantoHist, resumen: resumen, MES: MES };
})();
