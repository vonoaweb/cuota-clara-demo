/* historial-pagos.js — los pagos de una casa, fáciles de leer (Mallorca, 22-dic-2026).
 *
 *   - Lo que pagó por adelantado: qué meses, con qué recibo y hasta cuándo está pagada.
 *   - El año mes por mes: pagado, adelantado, abono o debe.
 *   - Registro por registro: fecha, folio, qué pagó con su monto, forma, cuenta y recibo.
 *
 * Solo lee: no mueve ningún saldo. Junta los pagos de este programa con los del histórico; si un
 * pago adelantado está en los dos lados (se trajo del sistema anterior), sale una sola vez.
 */
window.CC = window.CC || {};

CC.HistorialPagos = (function () {
  'use strict';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function r2(n) { return Math.round(n * 100) / 100; }
  function esc(t) { return CC.ui.esc(t); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }

  /**
   * Las cuotas de meses posteriores a «periodo» que la casa ya pagó. null si no hay.
   * { meses: [{ periodo, monto, folio, fecha, pagoId }], hasta, monto, corrido }
   */
  function adelanto(unidadId, periodo) {
    var rep = CC.Model.repartoPagos(unidadId), futuro = periodo >= CC.per.hoy();
    var porMes = {}, sobra = 0, ultimo = null, ultFavor = null;
    Object.keys(rep).forEach(function (id) {
      var x = rep[id], p = x.pago;
      if (p.cancelado || (!futuro && CC.per.de(p.fecha) > periodo)) return;
      if (x.aFavor > 0.005) {
        sobra = r2(sobra + x.aFavor);
        if (!ultFavor || p.fecha >= ultFavor.fecha) ultFavor = p;
      }
      x.lineas.forEach(function (l) {
        if (l.tipo !== 'cuota' || l.periodo <= periodo) return;
        var m = porMes[l.periodo] = porMes[l.periodo] || { periodo: l.periodo, monto: 0, cargo: 0, folio: '', fecha: '', pagoId: '' };
        m.monto = r2(m.monto + l.monto); m.cargo = Number(l.cargo.monto) || 0; m.folio = folioDe(p); m.fecha = p.fecha; m.pagoId = p.id;
      });
    });
    var u = CC.Store.unidad(unidadId), cuota = u ? CC.Model.cuota(u) : 0, monto = 0;
    CC.Store.cargos().forEach(function (c) {
      if (c.unidadId !== unidadId || c.tipo !== 'cuota') return;
      if (!ultimo || c.periodo > ultimo) ultimo = c.periodo;
      // el mes de regalo por pagar la anualidad
      if (c.periodo > periodo && !(Number(c.monto) > 0.005) && Object.keys(porMes).length) porMes[c.periodo] = { periodo: c.periodo, monto: 0, cargo: 0, folio: '', fecha: '', pagoId: '' };
    });
    // lo que quedó a favor sin mes marcado alcanza para los que siguen
    var ini = CC.Store.condominio().inicio || '';
    var base = ultimo && ultimo > periodo ? ultimo : (ini && ini > periodo ? CC.per.suma(ini, -1) : periodo);
    var sig = CC.per.suma(base, 1);
    for (var n = cuota > 0 ? Math.floor((sobra + 0.005) / cuota) : 0; n > 0; n--) {
      porMes[sig] = { periodo: sig, monto: cuota, cargo: cuota, folio: ultFavor ? folioDe(ultFavor) : '', fecha: ultFavor ? ultFavor.fecha : '', pagoId: ultFavor ? ultFavor.id : '', deFavor: true };
      sig = CC.per.suma(sig, 1);
    }
    var meses = Object.keys(porMes).sort().map(function (k) { return porMes[k]; }).filter(function (m) { return m.monto >= m.cargo - 0.005; });
    if (!meses.length) return null;
    var corrido = meses.every(function (m, i) { return m.periodo === CC.per.suma(periodo, i + 1); });
    meses.forEach(function (m) { monto = r2(monto + m.monto); });
    return { meses: meses, hasta: meses[meses.length - 1].periodo, monto: monto, corrido: corrido };
  }

  /** «Pagado hasta julio 2027» para las listas; vacío si no adelantó nada. */
  function etiqueta(unidadId, periodo, saldo) {
    var a = adelanto(unidadId, periodo);
    if (!a) return '';
    var t = a.corrido && !(saldo > 0.005) ? 'Pagado hasta ' + CC.fmt.periodoCorto(a.hasta)
      : 'Adelantó ' + CC.fmt.periodoCorto(a.meses[0].periodo) + (a.meses.length > 1 ? ' y ' + (a.meses.length - 1) + ' más' : '');
    return '<div class="adelanto" title="' + esc(a.meses.length + (a.meses.length === 1 ? ' mes adelantado: ' : ' meses adelantados: ') + CC.fmt.money2(a.monto)) + '">' + esc(t) + '</div>';
  }

  function folioDe(p) { return p.folioCV ? String(p.folioCV) : CC.Comprobantes.folio('P-', p.folio); }

  /** «Mantenimiento Enero 2027 1,500 Mantenimiento Febrero 2027 1,500» → un renglón por concepto. Si no cuadra con el monto, va completo. */
  function partes(concepto, monto) {
    var lista = [], actual = [], suma = 0;
    String(concepto || '').trim().split(/\s+/).forEach(function (t) {
      var previa = (actual[actual.length - 1] || '').toLowerCase();
      var esAnio = /^(19|20)\d\d$/.test(t) && MESES.indexOf(previa) >= 0;
      if (actual.length && !esAnio && /^\$?\d{1,3}(,\d{3})*(\.\d+)?$|^\$?\d+(\.\d+)?$/.test(t)) {
        var n = Number(t.replace(/[$,]/g, ''));
        lista.push({ concepto: actual.join(' '), monto: n }); suma = r2(suma + n); actual = [];
      } else actual.push(t);
    });
    return !actual.length && lista.length && Math.abs(suma - monto) < 0.011 ? lista : [{ concepto: String(concepto || 'Pago'), monto: monto }];
  }

  /** El mes de una parte de mantenimiento ("2027-01") o ''. */
  function mesDe(concepto) {
    var m = /mantenimiento\s+([a-z]+)\s+(\d{4})/i.exec(concepto || ''), i = m ? MESES.indexOf(m[1].toLowerCase()) : -1;
    return i < 0 ? '' : m[2] + '-' + dos(i + 1);
  }

  /** Todos los pagos de la casa, del más nuevo al más viejo, con lo que cubrió cada uno. */
  function registros(u) {
    var rep = CC.Model.repartoPagos(u.id), traidos = {}, lista = [];
    CC.Store.todosLosPagos().forEach(function (p) {
      if (p.unidadId !== u.id) return;
      if (p.folioCV && !p.cancelado) traidos[String(p.folioCV)] = Number(p.monto) || 0;
      var x = rep[p.id], ls = x ? x.lineas.map(function (l) { return { concepto: l.concepto + (l.completo ? '' : ' (abono)'), monto: l.monto, periodo: l.tipo === 'cuota' ? l.periodo : '' }; }) : [];
      if (x && x.aFavor > 0.005) ls.push({ concepto: 'Queda a favor', monto: x.aFavor, periodo: '' });
      lista.push({ fecha: p.fecha, folio: folioDe(p), forma: p.metodo, cuenta: p.cuenta, referencia: p.folioCV ? '' : p.referencia, monto: Number(p.monto) || 0,
        partes: ls.length ? ls : [{ concepto: p.nota || 'Pago a cuenta', monto: Number(p.monto) || 0, periodo: '' }], cancelado: p.cancelado ? p.motivoCancelacion || 'sin motivo' : '', pagoId: p.id });
    });
    var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
    ((mv && mv.ingresos) || []).forEach(function (x, i) {
      if (String(x.casa) !== String(u.clave)) return;
      // si el recibo también está como pago de la casa, aquí solo va lo que ese pago no traiga (los meses de antes)
      var tr = traidos[String(x.folio)] || 0, monto = r2((Number(x.monto) || 0) - tr), ini = CC.Store.condominio().inicio || '9999-99';
      if (tr && monto <= 0.005) return;
      lista.push({ fecha: x.fecha, folio: String(x.folio || ''), forma: x.forma, cuenta: x.cuenta, referencia: '', monto: monto,
        partes: partes(x.concepto, Number(x.monto) || 0).filter(function (k) { var m = mesDe(k.concepto); return !tr || !m || m < ini; }).map(function (k) { return { concepto: k.concepto, monto: k.monto, periodo: mesDe(k.concepto) }; }), cancelado: '', ref: 'ing-' + i });
    });
    return lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.folio < b.folio ? 1 : -1; });
  }

  /** El año mes por mes: { "2026-01": { estado, pagado, debe, reg } }. */
  function porMes(u, regs) {
    var m = {}, hoy = CC.per.hoy();
    function de(p) { return m[p] = m[p] || { periodo: p, pagado: 0, debe: 0, reg: null }; }
    regs.forEach(function (r) {
      if (r.cancelado) return;
      r.partes.forEach(function (k) { if (!k.periodo) return; var c = de(k.periodo); c.pagado = r2(c.pagado + k.monto); if (!c.reg || r.fecha > c.reg.fecha) c.reg = r; });
    });
    // el resumen de cobranza del sistema anterior manda en sus meses: trae lo pagado aunque el recibo no diga el mes
    var cv = (CC.CorregirMeses.resumen() || {}).Mantenimiento || {};
    Object.keys(cv).forEach(function (a) {
      ((cv[a].casas || {})[u.clave] || []).forEach(function (v, i) { if (Number(v) > 0) de(a + '-' + dos(i + 1)).pagado = Number(v); });
    });
    CC.Model.situacion(u.id, '9999-12').lineas.forEach(function (l) {
      if (l.cargo.tipo !== 'cuota') return;
      var c = de(l.cargo.periodo);
      c.debe = r2(c.debe + l.pendiente);
      if (!c.pagado && l.pendiente <= 0.005) { c.pagado = Number(l.cargo.monto) || 0; c.cubierto = true; }
    });
    // lo que alcanza con su saldo a favor, aunque el pago no traiga ese mes marcado
    var a = adelanto(u.id, hoy), ultimo = regs.filter(function (r) { return r.pagoId && !r.cancelado; })[0];
    ((a && a.meses) || []).forEach(function (x) {
      var c = de(x.periodo);
      if (c.pagado > 0.005 || c.debe > 0.005) return;
      c.pagado = x.monto; c.cubierto = true;
      if (x.pagoId) {
        var r = regs.filter(function (z) { return z.pagoId === x.pagoId; })[0];
        if (r) c.reg = r;
      } else if (ultimo) c.reg = ultimo;
    });
    Object.keys(m).forEach(function (p) {
      var c = m[p];
      c.estado = c.debe > 0.005 ? (c.pagado > 0.005 ? 'abono' : p > hoy ? 'nada' : 'debe') : c.pagado > 0.005 || c.cubierto ? (p > hoy ? 'adelantado' : 'pagado') : 'nada';
    });
    return m;
  }

  var TEXTO = { pagado: 'Pagado', adelantado: 'Adelantado', abono: 'Abonó', debe: 'Debe', nada: 'Sin registro' };

  function botonRecibo(r, texto, clase) {
    return '<button type="button" class="' + clase + '" ' + (r.pagoId ? 'data-recpago="' + esc(r.pagoId) + '"' : 'data-histrec="' + esc(r.ref) + '"') + ' title="Ver el recibo ' + esc(r.folio) + '">' + texto + '</button>';
  }

  function calendario(u, regs) {
    var m = porMes(u, regs), anios = {};
    anios[CC.per.hoy().slice(0, 4)] = 1;
    Object.keys(m).forEach(function (p) { if (m[p].estado !== 'nada') anios[p.slice(0, 4)] = 1; });
    return '<div class="panelbox"><div class="panelbox__head"><h3>Mantenimiento mes por mes</h3><span class="muted" style="font-size:12.5px">Toca un mes para ver su recibo</span></div><div class="panelbox__body">' +
      Object.keys(anios).sort().reverse().map(function (a) {
        var total = 0, celdas = MESES.map(function (nombre, i) {
          var c = m[a + '-' + dos(i + 1)] || { estado: 'nada', pagado: 0, debe: 0 }, futuro = c.estado === 'nada' && a + '-' + dos(i + 1) > CC.per.hoy();
          total = r2(total + c.pagado);
          var dentro = '<span class="mespago__mes">' + nombre.slice(0, 3) + '</span><strong>' + (futuro ? 'Por venir' : TEXTO[c.estado]) + '</strong>' +
            '<span class="mespago__monto">' + (c.estado === 'nada' ? '—' : esc(CC.fmt.money2(c.estado === 'debe' ? c.debe : c.pagado))) + '</span>' +
            (c.estado === 'abono' ? '<small>debe ' + esc(CC.fmt.money2(c.debe)) + '</small>' : c.reg && c.estado !== 'debe' ? '<small>' + esc(CC.fmt.fechaCorta(c.reg.fecha)) + '</small>' : '');
          return c.reg && c.estado !== 'debe' ? botonRecibo(c.reg, dentro, 'mespago mespago--' + c.estado) : '<div class="mespago mespago--' + c.estado + '">' + dentro + '</div>';
        }).join('');
        return '<div class="mespago__anio"><h4>' + a + ' <span class="muted">pagado ' + esc(CC.fmt.money2(total)) + '</span></h4><div class="mespago__fila">' + celdas + '</div></div>';
      }).join('') + '</div></div>';
  }

  function detalle(u, regs) {
    var anios = {}, sel = CC.vistas.unidad._anioPagos || 'todos';
    regs.forEach(function (r) { var a = String(r.fecha).slice(0, 4); anios[a] = (anios[a] || 0) + 1; });
    if (sel !== 'todos' && !anios[sel]) sel = 'todos';
    var ver = regs.filter(function (r) { return sel === 'todos' || String(r.fecha).slice(0, 4) === sel; });
    var vivos = ver.filter(function (r) { return !r.cancelado; }), total = vivos.reduce(function (a, r) { return r2(a + r.monto); }, 0);
    var chip = function (v, t, n) { return '<button type="button" class="chip' + (sel === v ? ' is-on' : '') + '" data-aniopagos="' + esc(v) + '">' + esc(t) + ' <em class="chip__n">' + n + '</em></button>'; };
    return '<div class="panelbox"><div class="panelbox__head"><h3>Pagos de la casa, registro por registro</h3>' +
      '<button type="button" class="btn btn--sm noprint" data-accion="pagoUnidad">' + CC.ui.icono('mas', 'i--sm') + ' Registrar pago</button></div>' +
      (Object.keys(anios).length > 1 ? '<div class="chips noprint" style="padding:12px 18px">' + chip('todos', 'Todos', regs.length) + Object.keys(anios).sort().reverse().map(function (a) { return chip(a, a, anios[a]); }).join('') + '</div>' : '') +
      '<div class="tablewrap"><table class="ledger" id="tablaHistPagos"><thead><tr><th>Fecha</th><th>Folio</th><th>Qué pagó</th><th>Forma</th><th>Cuenta</th><th class="r">Total</th><th class="noprint"></th></tr></thead><tbody>' +
      (ver.map(function (r) {
        var fecha = '<td class="mono" style="white-space:nowrap">' + esc(CC.fmt.fechaCorta(r.fecha)) + '</td><td class="mono" style="white-space:nowrap">' + esc(r.folio || '—') + '</td>';
        if (r.cancelado) return '<tr class="row--cancelado">' + fecha + '<td colspan="3" class="muted">Cancelado: ' + esc(r.cancelado) + '</td><td class="r muted">' + esc(CC.fmt.money2(r.monto)) + '</td><td class="noprint"></td></tr>';
        return '<tr>' + fecha + '<td><ul class="quepago">' + r.partes.map(function (k) {
          return '<li><span>' + esc(k.concepto) + (k.periodo > CC.per.de(r.fecha) && k.periodo ? ' <em class="adelanto">por adelantado</em>' : '') + '</span><span class="mono">' + esc(CC.fmt.money2(k.monto)) + '</span></li>';
        }).join('') + '</ul></td><td>' + esc(r.forma || '—') + (r.referencia ? '<div class="muted mono" style="font-size:11.5px">' + esc(r.referencia) + '</div>' : '') + '</td><td style="white-space:nowrap">' + esc(r.cuenta === 'caja' ? 'Caja chica' : 'Banco') + '</td>' +
          '<td class="r strong">' + esc(CC.fmt.money2(r.monto)) + '</td><td class="r noprint" style="white-space:nowrap">' + botonRecibo(r, 'recibo', 'linkbtn') + ' ' +
          (r.pagoId ? '<button type="button" class="linkbtn" data-corpago="' + esc(r.pagoId) + '">editar</button> <button type="button" class="linkbtn" data-quitapago="' + esc(r.pagoId) + '" style="color:var(--crit)">eliminar</button>'
            : '<button type="button" class="linkbtn" data-recedit="hist|' + esc(r.ref) + '">editar</button> <button type="button" class="linkbtn" data-recdel="hist|' + esc(r.ref) + '" style="color:var(--crit)">eliminar</button>') + '</td></tr>';
      }).join('') || '<tr><td colspan="7"><div class="empty"><strong>Sin pagos</strong></div></td></tr>') + '</tbody>' +
      (vivos.length ? '<tfoot><tr><td colspan="5">' + vivos.length + (vivos.length === 1 ? ' pago' : ' pagos') + '</td><td class="r">' + esc(CC.fmt.money2(total)) + '</td><td class="noprint"></td></tr></tfoot>' : '') + '</table></div></div>';
  }

  /** La pestaña Pagos de la casa. */
  function pestana(u) { var regs = registros(u); return calendario(u, regs) + detalle(u, regs); }

  /** En Cobranza: las casas que ya pagaron meses que no han llegado, con cada mes y su recibo. */
  function panelAdelantos(periodo) {
    var filas = [], total = 0;
    CC.Model.padron(periodo).forEach(function (x) {
      var a = adelanto(x.unidad.id, periodo);
      if (!a) return;
      total = r2(total + a.monto);
      var grupos = [];
      a.meses.forEach(function (m) {
        var g = grupos[grupos.length - 1];
        if (!g || g.pagoId !== m.pagoId) { g = { folio: m.folio, fecha: m.fecha, pagoId: m.pagoId, meses: [] }; grupos.push(g); }
        g.meses.push(m);
      });
      filas.push('<tr class="fila-clic" data-casa="' + esc(x.unidad.id) + '"><td><a href="#/unidad/' + esc(x.unidad.id) + '" class="strong">' + esc(x.unidad.clave) + '</a><div class="muted" style="font-size:11px">' + esc(x.unidad.inquilino || x.unidad.propietario || '') + '</div></td>' +
        '<td>' + grupos.map(function (g) {
          return '<div>' + g.meses.map(function (m) { return esc(CC.fmt.periodoCorto(m.periodo)); }).join(', ') + (g.pagoId ? ' <button type="button" class="linkbtn noprint" data-recpago="' + esc(g.pagoId) + '">recibo ' + esc(g.folio) + '</button> <small class="muted">' + esc(CC.fmt.fechaCorta(g.fecha)) + '</small>' : ' <small class="muted">con su saldo a favor</small>') + '</div>';
        }).join('') + '</td><td class="c">' + a.meses.length + '</td><td><strong>' + esc(CC.fmt.periodoCorto(a.hasta)) + '</strong></td><td class="r strong">' + esc(CC.fmt.money2(a.monto)) + '</td></tr>');
    });
    if (!filas.length) return '';
    return '<div class="panelbox" id="adelantos"><div class="panelbox__head"><h3>Pagaron por adelantado</h3><span class="eyebrow">' + filas.length + (filas.length === 1 ? ' casa' : ' casas') + '</span></div>' +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th>Casa</th><th>Meses ya pagados</th><th class="c">Meses</th><th>Pagado hasta</th><th class="r">Monto</th></tr></thead><tbody>' + filas.join('') + '</tbody>' +
      '<tfoot><tr><td colspan="4">Total adelantado, después de ' + esc(CC.fmt.periodo(periodo).toLowerCase()) + '</td><td class="r">' + esc(CC.fmt.money2(total)) + '</td></tr></tfoot></table></div></div>';
  }

  /** En el Panel: un renglón con las casas que adelantaron. */
  function avisoPanel(periodo) {
    var l = CC.Model.padron(periodo).filter(function (x) { return adelanto(x.unidad.id, periodo); });
    if (!l.length) return '';
    return '<div class="note note--adelanto"><div><strong>' + l.length + (l.length === 1 ? ' casa pagó' : ' casas pagaron') + ' meses por adelantado:</strong> ' + l.map(function (x) {
      return '<a class="enlace" href="#/unidad/' + esc(x.unidad.id) + '">casa ' + esc(x.unidad.clave) + '</a> (hasta ' + esc(CC.fmt.periodoCorto(adelanto(x.unidad.id, periodo).hasta)) + ')';
    }).join(', ') + '.</div></div>';
  }

  return { adelanto: adelanto, etiqueta: etiqueta, registros: registros, porMes: porMes, partes: partes, mesDe: mesDe, pestana: pestana, panelAdelantos: panelAdelantos, avisoPanel: avisoPanel };
})();
