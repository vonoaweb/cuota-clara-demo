/* views/informes.js — los reportes que pidió la administración de Mallorca (13-nov-2026),
 * como los que sacaba de CondoVive:
 *   - Mensual y Acumulado: estado de resultados (ingresos por concepto, gastos fijos,
 *     variables y otros, cada uno con su desglose; resumen financiero y bancario).
 *   - Ingresos y Egresos: la lista, con buscador ("escribo vigilancia y me dice cuánto").
 *   - Tabla de cobranza: lo que pagó cada casa de cada mes del año.
 *   - Saldos: todas las casas con su saldo. Morosos histórico: desde cuándo debe cada una.
 *   - Anual (14-dic-2026): el año mes por mes, cada concepto de ingreso y de gasto con su total.
 *   - Recargos (dic-2026): los de cada casa, pagados o no, y "Poner recargo" a quien sea.
 * Todo se puede ver de banco, de efectivo (caja chica) o junto, imprimir y bajar a Excel.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

(function () {
  var cuenta = '';          // '' todas, 'banco', 'caja'
  var alcance = 'mes';      // para Ingresos y Egresos: 'mes' o 'anio'
  var soloDeben = true;     // Saldos
  var soloConRecargo = true; // Recargos
  var ZOOM_KEY = 'cuotaclara.infZoom';
  var ANCHO_KEY = 'cuotaclara.infAncho';
  var zoomModo = (function () {
    try { return window.localStorage.getItem(ZOOM_KEY) || 'auto'; } catch (e) { return 'auto'; }
  })();
  var sinMenu = (function () {
    try { return window.localStorage.getItem(ANCHO_KEY) === '1'; } catch (e) { return false; }
  })();
  var zoomActual = 1;
  var esc = function (s) { return CC.ui.esc(s); };
  var m2 = function (n) { return CC.fmt.money2(n); };
  var m2s = function (n) { return (n < -0.005 ? '-' : '') + CC.fmt.money2(Math.abs(n)); };
  var pct = function (n, t) { return t ? (n / t * 100).toFixed(2) + '%' : '—'; };

  var PESTANAS = [
    ['mensual', 'Mensual'], ['acumulado', 'Acumulado'], ['anual', 'Anual'], ['ingresos', 'Ingresos'], ['egresos', 'Egresos'],
    ['cobranza', 'Tabla de cobranza'], ['saldos', 'Saldos'], ['morosos', 'Histórico de morosidad'], ['deudas', 'Deudas por concepto'], ['recargos', 'Recargos']
  ];
  var NOMBRE_CUENTA = { banco: 'Banco', caja: 'Caja chica' };
  function nombreCuenta(id) { var c = id && CC.Store.cuenta(id); return c ? c.nombre : (NOMBRE_CUENTA[id] || id || ''); }
  /** En qué reportes aplica el filtro de cuenta; en los demás no se toma en cuenta ni se dice. */
  var CON_CUENTA = ['mensual', 'acumulado', 'anual', 'ingresos', 'egresos'];
  function ponCuenta(tab) { return cuenta && CON_CUENTA.indexOf(tab) >= 0 ? nombreCuenta(cuenta) : ''; }
  var tabActual = 'mensual';
  var conDesglose = false;   // estado de resultados: cada concepto con sus movimientos

  function pestana(ctx) { return PESTANAS.some(function (p) { return p[0] === ctx.param; }) ? ctx.param : 'mensual'; }
  function primerMes(per) { return per.slice(0, 4) + '-01'; }

  /** "Periodo: [mes] [año]": en Reportes es el único selector (el de arriba se esconde para no repetirlo). */
  function mostrar(ctx, tab, conSep) {
    var anios = {}, hoy = CC.per.hoy();
    CC.Model.periodos().forEach(function (p) { if (p <= CC.per.suma(hoy, 12)) anios[p.slice(0, 4)] = 1; });
    anios[ctx.periodo.slice(0, 4)] = 1;
    var conMes = tab !== 'anual' && tab !== 'cobranza';
    return '<span class="inf__mostrar"><span class="field__lab">Periodo</span>' +
      (conMes ? '<select class="select" id="infMes" aria-label="Mes">' + MESES_N.map(function (m, i) {
        var v = (i < 9 ? '0' : '') + (i + 1);
        return '<option value="' + v + '"' + (ctx.periodo.slice(5, 7) === v ? ' selected' : '') + '>' + esc(m.charAt(0).toUpperCase() + m.slice(1)) + '</option>';
      }).join('') + '</select>' : '') +
      '<select class="select" id="infAnio" aria-label="Año">' + Object.keys(anios).sort().map(function (a) {
        return '<option' + (a === ctx.periodo.slice(0, 4) ? ' selected' : '') + '>' + a + '</option>';
      }).join('') + '</select></span>' + (conSep ? '<span class="inf__sep"></span>' : '');
  }
  function irAPeriodo(per) {
    var sel = document.getElementById('selPeriodo');
    if (!sel) return;
    if (!Array.prototype.some.call(sel.options, function (o) { return o.value === per; })) {
      var o = document.createElement('option'); o.value = per; o.textContent = CC.fmt.periodo(per); sel.appendChild(o);
    }
    sel.value = per;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Controles de tamaño y ancho completo para ver reportes de muchas columnas sin batallar. */
  function controlesTamano() {
    var pctTxt = Math.round(zoomActual * 100) + '%';
    return '<span class="inf__zoom" role="group" aria-label="Tamaño del reporte">' +
      '<span class="field__lab">Tamaño</span>' +
      '<button type="button" class="inf__zbtn" id="infZoomMenos" title="Hacer más chico" aria-label="Hacer más chico">−</button>' +
      '<button type="button" class="inf__zval" id="infZoomVal" title="Volver a tamaño normal (100%)">' + pctTxt + '</button>' +
      '<button type="button" class="inf__zbtn" id="infZoomMas" title="Hacer más grande" aria-label="Hacer más grande">+</button>' +
      '<button type="button" class="chip' + (zoomModo === 'auto' ? ' is-on' : '') + '" id="infZoomAuto" title="Ajustar automáticamente para que quepa todo en la pantalla">Ajustar</button>' +
      '<button type="button" class="chip' + (sinMenu ? ' is-on' : '') + '" id="infAncho" title="Esconder o mostrar el menú de la izquierda para ver más ancho">' +
        (sinMenu ? 'Mostrar menú' : 'Ocultar menú') + '</button>' +
      '</span>';
  }

  function aplicarZoom(raiz) {
    if (!raiz) return;
    var hoja = raiz.querySelector('.recibo.inf');
    if (!hoja) return;
    hoja.style.zoom = '';
    var z = 1;
    if (zoomModo === 'auto') {
      var minRatio = 1;
      hoja.querySelectorAll('.tablewrap').forEach(function (w) {
        if (w.closest('.er2__det') || w.closest('.split') || w.closest('[hidden]')) return;
        var t = w.querySelector('table');
        if (!t || !w.clientWidth) return;
        if (t.scrollWidth > w.clientWidth + 2) {
          minRatio = Math.min(minRatio, (w.clientWidth - 2) / t.scrollWidth);
        }
      });
      z = minRatio < 0.995 ? Math.max(0.48, Math.floor(minRatio * 100) / 100) : 1;
    } else {
      z = Math.max(0.5, Math.min(1.25, Number(zoomModo) || 1));
    }
    zoomActual = z;
    hoja.style.zoom = Math.abs(z - 1) < 0.005 ? '' : String(z);
    var v = raiz.querySelector('#infZoomVal');
    if (v) v.textContent = Math.round(z * 100) + '%';
    var bAuto = raiz.querySelector('#infZoomAuto');
    if (bAuto) bAuto.classList.toggle('is-on', zoomModo === 'auto');
    var bMenos = raiz.querySelector('#infZoomMenos');
    if (bMenos) bMenos.disabled = z <= 0.505;
    var bMas = raiz.querySelector('#infZoomMas');
    if (bMas) bMas.disabled = z >= 1.245;
  }

  function guardarZoom(val) {
    zoomModo = val;
    try { window.localStorage.setItem(ZOOM_KEY, val); } catch (e) { /* sin persistencia */ }
  }

  function esRutaInformes() { return /^#\/informes(\/|$)/.test(location.hash || ''); }
  window.addEventListener('hashchange', function () {
    if (!esRutaInformes()) document.documentElement.classList.remove('inf-sin-menu', 'inf-un-periodo');
  });
  var _resizeZoom = null;
  window.addEventListener('resize', function () {
    if (!esRutaInformes() || zoomModo !== 'auto') return;
    clearTimeout(_resizeZoom);
    _resizeZoom = setTimeout(function () { aplicarZoom(document.getElementById('view')); }, 120);
  });

  function encabezado(ctx, tab) {
    var conCuenta = CON_CUENTA.indexOf(tab) >= 0, esEstado = tab === 'mensual' || tab === 'acumulado';
    var soloAlcance = tab === 'recargos';
    var ctrl = controlesTamano();
    return '<div class="inf__tabs noprint" role="tablist">' + PESTANAS.map(function (p) {
      return '<a class="chip' + (p[0] === tab ? ' is-on' : '') + '" href="#/informes/' + p[0] + '" role="tab">' + esc(p[1]) + '</a>';
    }).join('') + '</div>' +
      (conCuenta ? '<div class="inf__filtros noprint">' + mostrar(ctx, tab, true) + '<span class="field__lab">Cuenta</span>' +
        [['', 'Todas']].concat(CC.Store.cuentas().map(function (k) { return [k.id, k.nombre]; })).map(function (c) {
          return '<button type="button" class="chip' + (cuenta === c[0] ? ' is-on' : '') + '" data-infcuenta="' + esc(c[0]) + '">' + esc(c[1]) + '</button>';
        }).join('') +
        (tab === 'ingresos' || tab === 'egresos'
          ? '<span class="inf__sep"></span>' + [['mes', 'Este mes'], ['anio', 'Todo el año']].map(function (a) {
              return '<button type="button" class="chip' + (alcance === a[0] ? ' is-on' : '') + '" data-infalcance="' + a[0] + '">' + a[1] + '</button>';
            }).join('')
          : '') + (esEstado ? '<span class="inf__sep"></span><button type="button" class="chip' + (conDesglose ? ' is-on' : '') + '" id="infDesglose" aria-pressed="' + conDesglose + '">Con desglose</button>' : '') + ctrl + '</div>'
        : soloAlcance ? '<div class="inf__filtros noprint">' + mostrar(ctx, tab, true) + '<span class="field__lab">Ver</span>' + [['mes', 'Este mes'], ['anio', 'Todo el año']].map(function (a) {
            return '<button type="button" class="chip' + (alcance === a[0] ? ' is-on' : '') + '" data-infalcance="' + a[0] + '">' + a[1] + '</button>';
          }).join('') + ctrl + '</div>' : '<div class="inf__filtros noprint">' + mostrar(ctx, tab, false) + ctrl + '</div>');
  }

  function titulo(ctx, nombre, desde, hasta) {
    var c = CC.Store.condominio();
    return '<div class="inf__titulo"><p class="eyebrow">' + esc(c.nombre || '') + '</p><h2>' + esc(nombre) + '</h2>' +
      '<p class="muted">Del ' + esc(fechaLarga(desde, false)) + ' al ' + esc(fechaLarga(hasta, true)) +
      (CON_CUENTA.indexOf(tabActual) >= 0 ? ' · ' + esc(ponCuenta(tabActual) ? 'Cuenta: ' + ponCuenta(tabActual) : 'Todas las cuentas') : '') + '</p></div>';
  }

  /* ---------- Estado de resultados (mensual o acumulado) ----------
   * Mallorca, 21-dic-2026: "que se vea de manera profesional conforme a un estado de resultados":
   * primero los ingresos con sus conceptos, luego los egresos con los suyos (fijos, variables y otros)
   * y al final el resultado: ingresos − egresos, y con el saldo inicial, el saldo final.
   * Los meses de antes de empezar salen de CondoVive tal cual (CC.Model.resultadosCompletos). */
  var MESES_N = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function diaFinal(per) { return new Date(Number(per.slice(0, 4)), Number(per.slice(5, 7)), 0).getDate(); }
  function fechaLarga(per, ultimo) {
    return (ultimo ? diaFinal(per) : 1) + ' de ' + MESES_N[Number(per.slice(5, 7)) - 1] + ' de ' + per.slice(0, 4);
  }
  function detalleMovs(x) {
    return '<div class="tablewrap"><table class="ledger ledger--chico"><thead><tr><th>Fecha</th><th>Folio</th><th>Casa / usuario</th><th>Concepto</th><th>Forma</th><th>Cuenta</th><th class="r">Monto</th></tr></thead><tbody>' +
      x.movs.map(function (m) {
        return '<tr><td class="mono">' + esc(CC.fmt.fechaCorta(m.fecha)) + '</td><td class="mono">' + esc(m.folio) + '</td><td>' + esc(m.quien) + '</td>' +
          '<td>' + esc(m.detalle) + '</td><td>' + esc(m.forma) + '</td><td>' + esc(nombreCuenta(m.cuenta)) + '</td>' +
          '<td class="r">' + esc(m2(m.monto)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function tablaResultados(r, desde, hasta, abierto, cta) {
    var f = r.financiero, ti = r.totalIngresos, n = 0, out = [];
    function concepto(x) {
      var id = 'erd' + (n++), hay = x.movs && x.movs.length;
      out.push('<tr class="er2__con' + (hay && abierto ? ' is-abierto' : '') + '"' + (hay ? ' data-erdet="' + id + '"' : '') + '><td>' + (hay ? '<span class="enlace">' + esc(x.concepto) + '</span>' : esc(x.concepto)) +
        (hay ? ' <small class="muted">(' + x.movs.length + ')</small>' : '') + '</td><td>' + esc(m2(x.total)) + '</td><td>' + pct(x.total, ti) + '</td></tr>');
      if (hay) out.push('<tr class="er2__det" id="' + id + '"' + (abierto ? '' : ' hidden') + '><td colspan="3">' + detalleMovs(x) + '</td></tr>');
    }
    var fila = function (clase, a, b, c) { out.push('<tr class="' + clase + '"><td>' + a + '</td><td>' + (b === null ? '' : b) + '</td><td>' + (c || '') + '</td></tr>'); };
    fila('er2__sec', 'Ingresos', null, '');
    if (r.ingresos.length) r.ingresos.forEach(concepto); else fila('er2__con', '<span class="muted">Sin ingresos</span>', esc(m2(0)), '');
    fila('er2__tot er2__tot--bien', 'Total de ingresos', esc(m2(ti)), ti ? '100.00%' : '—');
    fila('er2__sec', 'Egresos', null, '');
    [['Gastos fijos', r.fijos, r.totalFijos], ['Gastos variables', r.variables, r.totalVariables], ['Otros gastos', r.otros, r.totalOtros]].forEach(function (g) {
      if (!g[1].length) return;
      fila('er2__sub', esc(g[0]), null, '');
      g[1].forEach(concepto);
      fila('er2__subtot', 'Total ' + esc(g[0].toLowerCase()), esc(m2(g[2])), pct(g[2], ti));
    });
    if (!r.fijos.length && !r.variables.length && !r.otros.length) fila('er2__con', '<span class="muted">Sin egresos</span>', esc(m2(0)), '');
    fila('er2__tot er2__tot--mal', 'Total de egresos', esc(m2(r.totalEgresos)), pct(r.totalEgresos, ti));
    out.push(filasResumen({ inicial: f.inicial, ingresos: ti, egresos: r.totalEgresos, traspasos: f.traspasos, final: f.final, cuenta: cta,
      desde: desde + '-01', hasta: ultimoDiaDe(hasta) }));
    return '<div class="tablewrap"><table class="ledger er2"><thead><tr><th>Concepto</th><th>Total</th><th>% vs total ingresos</th></tr></thead><tbody>' +
      out.join('') + '</tbody></table></div>';
  }
  function ultimoDiaDe(per) { var p = per.split('-'); return per + '-' + String(new Date(Number(p[0]), Number(p[1]), 0).getDate()).padStart(2, '0'); }
  /**
   * El "Resumen financiero" con los renglones que ya conocen: saldo inicial, ingresos, egresos, flujo y saldo
   * final, con su porcentaje contra el total de ingresos, y abajo la información de los cheques.
   */
  function filasResumen(o) {
    var ti = o.ingresos, flujo = Math.round((ti - o.egresos) * 100) / 100, NA = '<span class="muted">NA</span>';
    var chq = CC.Cheques.delPeriodo(o.desde, o.hasta, o.cuenta || null), sin = chq.filter(function (c) { return c.sinCobrar; }), tc = sin.reduce(function (a, c) { return a + c.monto; }, 0);
    var din = function (n) { return n === null ? 'sin dato' : '<span style="color:' + (n < -0.005 ? 'var(--crit)' : 'inherit') + '">' + esc(m2s(n)) + '</span>'; };
    var fila = function (clase, a, b, c) { return '<tr class="' + clase + '"><td>' + a + '</td><td>' + b + '</td><td>' + c + '</td></tr>'; };
    return fila('er2__sec', 'Resumen financiero', '', '') +
      fila('er2__res', 'Saldo inicial al ' + esc(CC.fmt.fechaLarga(o.desde)), din(o.inicial), NA) +
      fila('er2__tot er2__tot--bien', 'Ingresos', esc(m2(ti)), ti ? '100.00%' : '—') +
      fila('er2__tot er2__tot--mal', 'Egresos', esc(m2(o.egresos)), pct(o.egresos, ti)) +
      fila('er2__res strong', 'Flujo', din(flujo), pct(flujo, ti)) +
      (Math.abs(o.traspasos || 0) > 0.005 ? fila('er2__res', 'Traspasos entre cuentas', din(o.traspasos), NA) : '') +
      fila('er2__fin', 'Saldo final al ' + esc(CC.fmt.fechaLarga(o.hasta)), din(o.final), NA) +
      // Mallorca, 22-dic-2026: el cheque girado ya va en los egresos y en el saldo final; aquí solo se informa su estado
      (chq.length ? fila('er2__sec', 'Información de cheques (ya incluidos en los egresos)', '', '') +
        chq.map(function (c) { return fila('er2__chq', esc((c.sinCobrar ? 'Girado' : 'Pagado') + ' · ' + CC.fmt.fechaCorta(c.fecha) + ' · ' + (c.numero ? 'cheque ' + c.numero + ' · ' : '') + c.concepto), esc(m2(c.monto)), NA); }).join('') +
        fila('er2__res', 'Cheques girados sin cobrar', esc(m2(tc)), NA) +
        (tc > 0.005 ? fila('er2__res', 'Saldo antes de descontar los cheques sin cobrar', din(o.final === null ? null : Math.round((o.final + tc) * 100) / 100), NA) : '') : '');
  }
  function tablaResumen(o) {
    return '<div class="tablewrap"><table class="ledger er2 er2--res"><thead><tr><th>Concepto</th><th>Total</th><th>% vs total ingresos</th></tr></thead><tbody>' + filasResumen(o) + '</tbody></table></div>';
  }
  var ENLACE_CHEQUES = '<p class="noprint er2__chqs"><a class="enlace" href="#/cheques">Administrar cheques</a></p>';
  function caja(titulo, cuerpo) {
    return '<div class="panelbox"><div class="panelbox__head"><h3>' + esc(titulo) + '</h3></div><div class="panelbox__body">' + cuerpo + '</div></div>';
  }
  /** Ingresos, egresos y saldo de cada mes (de CondoVive o de aquí). */
  function serieMeses(desde, hasta) {
    var meses = [], ing = [], egr = [], sal = [];
    for (var p = desde; p <= hasta; p = CC.per.suma(p, 1)) {
      var r = CC.Model.resultadosMes(p, ponCuenta(tabActual) ? cuenta : null);
      meses.push(p); ing.push(r.totalIngresos); egr.push(r.totalEgresos); sal.push(r.financiero.final);
    }
    while (meses.length > 1 && !ing[0] && !egr[0]) { meses.shift(); ing.shift(); egr.shift(); sal.shift(); }
    return { meses: meses, ingresos: ing, egresos: egr, saldo: sal };
  }
  /** Las gráficas van aparte del documento: así se distingue qué trae el Excel. */
  function tituloGraficas() {
    return '<div class="section__head inf__graf"><h2>Gráficas</h2><p class="noprint">Salen al imprimir, después del reporte. El Excel lleva las tablas del reporte.</p></div>';
  }
  function graficasResultados(r, s) {
    var egresos = r.fijos.concat(r.variables, r.otros).map(function (x) { return { nombre: x.concepto, valor: x.total }; });
    return tituloGraficas() + '<div class="viz-root viz-graficas">' +
      caja('Ingresos contra egresos, mes por mes', CC.Graficas.barrasMes(s.meses, [
        { nombre: 'Ingresos', valores: s.ingresos, color: '--viz-1' }, { nombre: 'Egresos', valores: s.egresos, color: '--viz-2' }], { titulo: 'Ingresos contra egresos' })) +
      (s.saldo.some(function (n) { return n === null; }) ? '' : caja('Saldo final de cada mes', CC.Graficas.linea(s.meses, s.saldo, { nombre: 'Saldo final' }))) +
      caja('Ingresos por concepto', CC.Graficas.ranking(r.ingresos.map(function (x) { return { nombre: x.concepto, valor: x.total }; }), { color: '--viz-1', vacio: 'No hubo ingresos en este periodo.' })) +
      caja('Egresos por concepto', CC.Graficas.ranking(egresos, { color: '--viz-2', vacio: 'No hubo egresos en este periodo.' })) +
      caja('Gastos fijos, variables y otros', CC.Graficas.segmentos([
        { nombre: 'Gastos fijos', valor: r.totalFijos, color: '--viz-1' }, { nombre: 'Gastos variables', valor: r.totalVariables, color: '--viz-2' },
        { nombre: 'Otros gastos', valor: r.totalOtros, color: '--viz-3' }], { vacio: 'No hubo egresos en este periodo.' })) +
      '</div>';
  }

  function estado(ctx, acumulado) {
    var hasta = ctx.periodo, desde = acumulado ? primerMes(hasta) : hasta;
    var r = CC.Model.resultadosCompletos(desde, hasta, cuenta || null);
    var notas = '';
    if (r.juntas) {
      notas = '<p class="er2__nota" style="margin:0 0 10px">De los meses anteriores no se han cargado los movimientos por cuenta: esos meses muestran todas las cuentas juntas.</p>';
    }
    var bancos = CC.Historico.tablaCuentas(desde, hasta, cuenta || null);
    if (bancos) bancos = '<h3 class="inf__sec">Resumen bancario</h3>' + bancos;
    var s = serieMeses(acumulado ? desde : CC.per.suma(hasta, -11), hasta);
    return '<div class="recibo inf">' + titulo(ctx, acumulado ? 'Estado de resultados acumulado' : 'Estado de resultados mensual', desde, hasta) + notas +
      tablaResultados(r, desde, hasta, conDesglose, r.juntas ? null : cuenta) + ENLACE_CHEQUES + bancos +
      '<p class="field__hint noprint" style="margin-top:10px">Toca un concepto subrayado para ver sus movimientos.</p>' +
      '</div>' + graficasResultados(r, s);
  }

  /** Un mes del estado de resultados de CondoVive con la misma forma que CC.Model.estadoResultados. */
  function deHistorial(h) {
    var lista = function (o) {
      return Object.keys(o || {}).map(function (k) { return { concepto: k, total: o[k], movs: [] }; })
        .filter(function (x) { return Math.abs(x.total) > 0.005; });
    };
    var sum = function (l) { return l.reduce(function (a, x) { return a + x.total; }, 0); };
    var ing = lista(h.ingresos), fij = lista(h.fijos), vari = lista(h.variables), otr = lista(h.otros);
    var ti = sum(ing), te = sum(fij) + sum(vari) + sum(otr);
    var ini = Number(h.inicial) || 0, fin = h.final === null || h.final === undefined ? ini + ti - te : Number(h.final);
    return { ingresos: ing, fijos: fij, variables: vari, otros: otr, totalIngresos: ti, totalEgresos: te,
      financiero: { inicial: ini, ingresos: ti, egresos: te, flujo: ti - te, final: fin }, historial: true };
  }

  /* ---------- Reporte anual: el año mes por mes (Mallorca, 14-dic-2026) ---------- */
  function anual(ctx) {
    var anio = ctx.periodo.slice(0, 4), hoy = CC.per.hoy();
    var meses = [];
    for (var i = 1; i <= 12; i++) {
      var per = anio + '-' + (i < 10 ? '0' : '') + i;
      if (per <= hoy || per <= ctx.periodo) meses.push(per);
    }
    // Los meses de antes de usar el programa salen del estado de resultados de CondoVive (si lo trajeron),
    // tal cual (de una sola cuenta, de sus movimientos); desde el mes en que empezaron, de lo capturado aquí.
    var hist = CC.Store.historial ? CC.Store.historial() : null;
    var inicioCC = CC.Store.condominio().inicio || null;
    var reales = {};
    var porMes = meses.map(function (per) {
      var real = CC.Model.estadoResultados(per, per, cuenta || null);
      var h = hist && hist.meses && hist.meses[per];
      var usarH = h && (inicioCC ? per < inicioCC : !(real.totalIngresos || real.totalEgresos));
      if (!usarH) { reales[per] = 1; return real; }
      return cuenta ? CC.Model.resultadosMesHist(per, h, cuenta) : CC.Model.conPropios(deHistorial(h), per, null);
    });
    var juntas = porMes.some(function (r) { return r.juntas; });
    // los meses de antes de empezar a usar el programa no llevan nada: se quitan
    while (porMes.length > 1 && !(porMes[0].totalIngresos || porMes[0].totalEgresos) && !(hist && hist.meses && hist.meses[meses[0]])) { porMes.shift(); meses.shift(); }
    var mesesReales = meses.filter(function (per) { return reales[per]; });
    var hayHist = mesesReales.length < meses.length;
    var f = {
      inicial: porMes[0].financiero.inicial,
      ingresos: porMes.reduce(function (a, r) { return a + r.totalIngresos; }, 0),
      egresos: porMes.reduce(function (a, r) { return a + r.totalEgresos; }, 0),
      final: porMes[porMes.length - 1].financiero.final
    };
    f.flujo = f.ingresos - f.egresos;
    var sinSaldo = porMes.some(function (r) { return r.financiero.inicial === null || r.financiero.final === null; });
    var tras = porMes.map(function (r) { return sinSaldo ? 0 : Math.round((r.financiero.final - r.financiero.inicial - (r.totalIngresos - r.totalEgresos)) * 100) / 100; });
    var totTras = tras.reduce(function (a, b) { return a + b; }, 0);
    // ¿Cuadra el cambio de CondoVive a este programa? El saldo con que cerró el último mes de CondoVive
    // tiene que ser el saldo con que empezó el primer mes capturado aquí.
    var cuadre = '';
    var antes = !cuenta && mesesReales.length && hist && hist.meses ? hist.meses[CC.per.suma(mesesReales[0], -1)] : null;
    if (antes && antes.final !== null && antes.final !== undefined) {
      var k = meses.indexOf(mesesReales[0]);
      if (k >= 0) {
        var cerro = CC.Model.conPropios(deHistorial(antes), CC.per.suma(mesesReales[0], -1), null).financiero.final, empezo = porMes[k].financiero.inicial, dif = empezo - cerro;
        var mesAntes = CC.per.suma(mesesReales[0], -1);
        cuadre = Math.abs(dif) < 0.005
          ? '<p class="pill pill--good noprint" style="margin:0 0 10px">Cuadra: el cierre histórico de ' + esc(CC.fmt.periodo(mesAntes).toLowerCase()) + ' fue ' + esc(m2(cerro)) +
            ' y ' + esc(CC.fmt.periodo(meses[k]).toLowerCase()) + ' empezó con lo mismo.</p>'
          : '<div class="cta noprint" style="margin-bottom:10px;border-color:var(--crit-line);background:var(--crit-soft)"><div class="cta__txt"><strong>No cuadra por ' + esc(m2(Math.abs(dif))) + '.</strong> ' +
            '<span>El cierre histórico de ' + esc(CC.fmt.periodo(mesAntes).toLowerCase()) + ' fue ' + esc(m2(cerro)) + ' (banco y caja juntos), pero ' +
            esc(CC.fmt.periodo(meses[k]).toLowerCase()) + ' empezó con ' + esc(m2(empezo)) + '. Revisen el saldo inicial del banco y de la caja en Ajustes.</span></div></div>';
      }
    }
    // como la hoja que llevaban con CondoVive: con centavos, $0.00 donde no hubo, y "Acumulado"
    var corto = function (n) { return CC.fmt.money2(Math.abs(n) > 0.005 ? n : 0); };
    var signo = function (n) { return n < -0.005 ? '-' + CC.fmt.money2(-n) : CC.fmt.money2(Math.abs(n) > 0.005 ? n : 0); };
    var MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

    // cada concepto, con lo de cada mes (en orden alfabético, como en su hoja)
    function renglones(claves) {
      var orden = [], mapa = {};
      porMes.forEach(function (r, k) {
        claves.forEach(function (cl) {
          (r[cl] || []).forEach(function (f) {
            var id = f.concepto;
            if (!mapa[id]) { mapa[id] = { concepto: f.concepto, meses: meses.map(function () { return 0; }), total: 0 }; orden.push(id); }
            mapa[id].meses[k] += f.total; mapa[id].total += f.total;
          });
        });
      });
      return orden.map(function (id) { return mapa[id]; })
        .sort(function (a, b) { return a.concepto.localeCompare(b.concepto, 'es'); });
    }
    function filas(lista) {
      return lista.map(function (f) {
        return '<tr><td>' + esc(f.concepto.toUpperCase()) + '</td>' + f.meses.map(function (n) { return '<td class="r">' + esc(corto(n)) + '</td>'; }).join('') +
          '<td class="r strong">' + esc(corto(f.total)) + '</td></tr>';
      }).join('');
    }
    function suma(lista) {
      var v = meses.map(function () { return 0; }), t = 0;
      lista.forEach(function (f) { f.meses.forEach(function (n, k) { v[k] += n; }); t += f.total; });
      return { v: v, t: t };
    }
    // clase "signo": verde si queda a favor, rojo si no (como en su hoja anual)
    function total(nombre, valores, tot, estilo) {
      var tono = function (n) { return estilo === 'signo' && n !== null ? ' style="color:var(' + (n < -0.005 ? '--crit' : '--good') + ')"' : ''; };
      return '<tr class="anual__tot' + (estilo && estilo !== 'signo' ? ' ' + estilo : '') + '"' + '><td class="strong">' + esc(nombre) + '</td>' +
        valores.map(function (n) { return '<td class="r strong"' + tono(n) + '>' + esc(n === null ? 'sin dato' : signo(n)) + '</td>'; }).join('') +
        '<td class="r strong"' + tono(tot) + '>' + esc(tot === null ? '' : signo(tot)) + '</td></tr>';
    }
    function cabeza(nombre) {
      return '<tr class="anual__cab"><td colspan="' + (meses.length + 2) + '"><span class="anual__cabtxt">' + esc(nombre) + '</span></td></tr>';
    }
    function grupo(nombre, lista, nombreTotal) {
      if (!lista.length) return '';
      var t = suma(lista);
      return cabeza(nombre) + filas(lista) + total(nombreTotal, t.v, t.t);
    }
    var ing = renglones(['ingresos']);
    var fij = renglones(['fijos']), vari = renglones(['variables']), otr = renglones(['otros']);
    var tIng = porMes.map(function (r) { return r.totalIngresos; });
    var tEgr = porMes.map(function (r) { return r.totalEgresos; });

    var condNom = CC.Store.condominio().nombre || 'el condominio';
    var avisoHist = hayHist
      ? '<p class="field__hint noprint" style="margin-bottom:8px">Histórico de ' + esc(condNom) + ': ' + esc(CC.fmt.periodo(meses[0]).toLowerCase()) + ' a ' +
        esc(CC.fmt.periodo(meses[meses.length - 1 - mesesReales.length]).toLowerCase()) +
        (mesesReales.length ? '; desde ' + esc(CC.fmt.periodo(mesesReales[0]).toLowerCase()) + ', capturado en Cuota Clara.' : '.') + '</p>'
      : (!cuenta && !(CC.Store.historial && CC.Store.historial()) ? '<p class="field__hint noprint" style="margin-bottom:8px">¿Tienen el estado de resultados anterior? ' +
        '<button type="button" class="btn btn--sm btn--soft" id="bAnualCV">Traer historial anual</button> y aquí sale el año completo.</p>' : '');
    if (juntas) avisoHist = '<p class="er2__nota" style="margin:0 0 10px">De los meses anteriores no se han cargado los movimientos por cuenta: esos meses muestran todas las cuentas juntas.</p>';
    return '<div class="recibo inf">' + titulo(ctx, 'Estado de resultados anual ' + anio, meses[0], meses[meses.length - 1]) + avisoHist + cuadre +
      '<div class="tablewrap"><table class="ledger ledger--chico anual"><thead><tr><th>Concepto</th>' +
      meses.map(function (per) { return '<th class="r">' + esc(MESES[Number(per.slice(5, 7)) - 1]) + '</th>'; }).join('') +
      '<th class="r">ACUMULADO</th></tr></thead><tbody>' +
      grupo('Ingresos', ing, 'TOTAL INGRESOS') +
      grupo('Gastos fijos', fij, 'TOTAL GASTOS FIJOS') +
      grupo('Gastos variables', vari, 'TOTAL GASTOS VARIABLES') +
      grupo('Otros', otr, 'TOTAL OTROS') +
      cabeza('Resumen') +
      total('SALDO INICIAL', porMes.map(function (r) { return r.financiero.inicial; }), f.inicial, 'signo') +
      total('TOTAL INGRESOS', tIng, f.ingresos, 'anual__tot--bien') +
      total('TOTAL EGRESOS', tEgr, f.egresos, 'anual__tot--mal') +
      total('FLUJO', porMes.map(function (r) { return r.financiero.flujo; }), f.flujo, 'signo') +
      (tras.some(function (n) { return Math.abs(n) > 0.005; }) ? total('TRASPASOS ENTRE CUENTAS', tras, totTras) : '') +
      total('SALDO FINAL', porMes.map(function (r) { return r.financiero.final; }), f.final, 'signo') +
      '</tbody></table></div>' +
      '<h3 class="inf__sec">Resumen financiero ' + anio + '</h3>' + tablaResumen({ inicial: f.inicial, ingresos: f.ingresos, egresos: f.egresos, traspasos: totTras, final: f.final, cuenta: cuenta || null,
        desde: meses[0] + '-01', hasta: ultimoDiaDe(meses[meses.length - 1]) }) + ENLACE_CHEQUES +
      (function () {
        var t = CC.Historico.tablaCuentas(meses[0], meses[meses.length - 1], cuenta || null);
        return t ? '<h3 class="inf__sec">Resumen bancario ' + anio + '</h3>' + t : '';
      })() +
      '<p class="field__hint noprint" style="margin-top:10px">El año se cambia en «Periodo». Se imprime o se baja a Excel con los botones de arriba.</p></div>' + tituloGraficas() +
      '<div class="viz-root viz-graficas">' +
      caja('Ingresos contra egresos ' + anio, CC.Graficas.barrasMes(meses, [
        { nombre: 'Ingresos', valores: tIng, color: '--viz-1' }, { nombre: 'Egresos', valores: tEgr, color: '--viz-2' }], { titulo: 'Ingresos contra egresos ' + anio })) +
      (sinSaldo ? '' : caja('Saldo final de cada mes', CC.Graficas.linea(meses, porMes.map(function (r) { return r.financiero.final; }), { nombre: 'Saldo final' }))) +
      caja('Ingresos del año por concepto', CC.Graficas.ranking(ing.map(function (x) { return { nombre: x.concepto, valor: x.total }; }), { color: '--viz-1' })) +
      caja('Egresos del año por concepto', CC.Graficas.ranking(fij.concat(vari, otr).map(function (x) { return { nombre: x.concepto, valor: x.total }; }), { color: '--viz-2', cuantos: 10 })) +
      caja('Gastos fijos, variables y otros', CC.Graficas.segmentos([
        { nombre: 'Gastos fijos', valor: suma(fij).t, color: '--viz-1' }, { nombre: 'Gastos variables', valor: suma(vari).t, color: '--viz-2' },
        { nombre: 'Otros gastos', valor: suma(otr).t, color: '--viz-3' }])) +
      '</div>';
  }

  /* ---------- Listas de ingresos y egresos, con buscador ---------- */
  function mapaUsuariosPorClave() {
    var m = {};
    CC.Store.unidades().forEach(function (u) { m[String(u.clave)] = u.propietario || u.inquilino || ''; });
    return m;
  }

  function lista(ctx, tipo) {
    var anio = ctx.periodo.slice(0, 4);
    var desde = alcance === 'anio' ? anio + '-01' : ctx.periodo;
    var hasta = alcance === 'anio' ? anio + '-12' : ctx.periodo;
    var r = CC.Model.estadoResultados(desde, hasta, cuenta || null);
    var grupos = tipo === 'ingresos' ? r.ingresos : r.fijos.concat(r.variables, r.otros);
    var filas = [];
    grupos.forEach(function (g) { g.movs.forEach(function (m) { filas.push(Object.assign({ grupo: g.concepto }, m)); }); });
    var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
    var inicioCC = CC.Store.condominio().inicio || '9999-99';
    var usrPorClave = tipo === 'ingresos' ? mapaUsuariosPorClave() : {};
    if (mv) {
      (tipo === 'ingresos' ? mv.ingresos : mv.egresos).forEach(function (x) {
        var per = x.fecha.slice(0, 7), cta = x.cuenta || 'banco';
        if (per < desde || per > hasta || per >= inicioCC || (cuenta && cta !== cuenta)) return;
        var usr = usrPorClave[String(x.casa)] || '';
        if (tipo !== 'ingresos') {
          filas.push({ grupo: x.categoria, fecha: x.fecha, folio: x.folio, quien: x.proveedor, detalle: x.concepto, forma: x.forma, cuenta: cta, monto: x.monto });
          return;
        }
        // un pago con mantenimiento y recargos sale en un renglón por concepto, para que cada concepto sume lo suyo
        CC.Model.desglosarIngreso(x.concepto, x.monto).forEach(function (k) {
          filas.push({ grupo: k.concepto, fecha: x.fecha, folio: x.folio, casa: x.casa, usuario: usr,
            quien: 'Casa ' + x.casa + (usr ? ' · ' + usr : ''), detalle: x.concepto, forma: x.forma, cuenta: cta, monto: k.monto });
        });
      });
    }
    filas.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.folio < b.folio ? -1 : 1); });
    var total = filas.reduce(function (a, f) { return a + f.monto; }, 0);
    var esIng = tipo === 'ingresos';
    var ncol = esIng ? 9 : 8;
    return '<div class="recibo inf inf--lista">' + titulo(ctx, esIng ? 'Ingresos' : 'Egresos', desde, hasta) +
      '<div class="inf__buscar noprint">' +
      CC.ui.cajaBuscar('infBuscar', '', esIng ? 'Buscar: mantenimiento, recargos, casa 12, nombre del usuario…' : 'Buscar: vigilancia, energía eléctrica, jardinero…') +
      '<span class="inf__suma" id="infSuma">' + filas.length + ' movimientos · <strong>' + esc(m2(total)) + '</strong></span></div>' +
      '<div class="tablewrap"><table class="ledger" id="infTabla"><thead><tr><th>Fecha</th><th>Folio</th><th>' + (esIng ? 'Concepto' : 'Categoría') + '</th>' +
      (esIng ? '<th>Casa</th><th>Usuario</th><th>Detalle / periodo</th>' : '<th>Proveedor</th><th>Concepto</th>') +
      '<th>Forma de pago</th><th>Cuenta</th><th class="r">Monto</th></tr></thead><tbody>' +
      (filas.map(function (f) {
        var casaTxt = f.casa ? 'Casa ' + f.casa : '—';
        var usrTxt = f.usuario || (!f.casa ? (f.quien || '—') : '—');
        return '<tr data-busca="' + esc([f.grupo, casaTxt, usrTxt, f.quien, f.detalle, f.folio, f.forma].join(' ').toLowerCase()) + '" data-monto="' + f.monto + '">' +
          '<td class="mono">' + esc(CC.fmt.fechaCorta(f.fecha)) + '</td><td class="mono">' + esc(f.folio) + '</td><td class="strong">' + esc(f.grupo) + '</td>' +
          (esIng ? '<td class="strong" style="white-space:nowrap">' + esc(casaTxt) + '</td><td>' + esc(usrTxt) + '</td><td>' + esc(f.detalle) + '</td>'
            : '<td>' + esc(f.quien) + '</td><td>' + esc(f.detalle) + '</td>') +
          '<td>' + esc(f.forma) + '</td><td>' + esc(nombreCuenta(f.cuenta)) + '</td>' +
          '<td class="r">' + esc(m2(f.monto)) + '</td></tr>';
      }).join('') || '<tr><td colspan="' + ncol + '"><div class="empty"><strong>Sin movimientos</strong></div></td></tr>') +
      '</tbody><tfoot><tr><td colspan="' + (ncol - 1) + '">Total</td><td class="r" id="infTotal">' + esc(m2(total)) + '</td></tr></tfoot></table></div></div>';
  }

  /* ---------- Tabla de cobranza ---------- */
  var conceptoCob = '';
  var CONCEPTOS_COB = ['Mantenimiento', 'Recargos', 'TAG', 'Multas', 'Renta de terraza', 'Limpieza de terraza', 'Corte de pasto', 'Cuota extraordinaria', 'Áreas comunes', 'Renta de casa club'];
  /**
   * Tabla de cobranza: cada casa, mes por mes. Los meses antes de que empezara Cuota Clara salen del
   * "Resumen de cobranza" de CondoVive (positivo = pagó, negativo = debe); lo que se haya cobrado aquí
   * después de esos adeudos se respeta.
   */
  function cobranza(ctx) {
    var anio = ctx.periodo.slice(0, 4);
    var cv = CC.CorregirMeses.resumen(), inicioCC = CC.Store.condominio().inicio || '9999-99';
    var conCV = Object.keys(cv).filter(function (k) { return cv[k][anio]; });
    if (conceptoCob && CONCEPTOS_COB.indexOf(conceptoCob) < 0 && conCV.indexOf(conceptoCob) < 0) conceptoCob = '';
    var t = CC.Model.tablaCobranza(anio, conceptoCob || null);
    var usados = conceptoCob ? conCV.filter(function (k) { return k === conceptoCob; }) : conCV;
    var mesesCV = usados.length ? t.meses.filter(function (p) { return p < inicioCC; }) : [];
    if (mesesCV.length) {
      var deCV = function (clave, per) {
        var i = Number(per.slice(5)) - 1, pag = 0, deb = 0, hay = false;
        usados.forEach(function (k) {
          var fila = (cv[k][anio].casas || {})[clave];
          var x = fila ? fila[i] : null;
          if (x === null || x === undefined) return;
          hay = true;
          if (x >= 0) pag += x; else deb += -x;
        });
        return hay ? { pag: pag, deb: deb } : null;
      };
      t.filas.forEach(function (f) {
        f.celdas = f.celdas.map(function (c) {
          if (c.periodo >= inicioCC) return c;
          var x = deCV(f.unidad.clave, c.periodo);
          if (!x) return c;
          // lo que debía en CondoVive: si aquí ya existe el cargo, manda lo de aquí (por si ya lo pagó)
          var cargo = x.pag + (c.cargo > 0 && x.deb ? c.cargo : x.deb);
          var pagado = x.pag + (c.cargo > 0 && x.deb ? c.pagado : 0);
          return { periodo: c.periodo, cargo: cargo, pagado: pagado, cv: true, aqui: c.cargo > 0 && x.deb ? c.pagado : 0,
            estado: !cargo ? 'nada' : pagado >= cargo - 0.005 ? 'pagado' : pagado > 0 ? 'parcial' : 'debe' };
        });
        f.total = f.celdas.reduce(function (a, c) { return a + c.pagado; }, 0);
      });
      // lo cobrado del mes: el total de CondoVive (trae también los pagos parciales, que no salen en las celdas) + lo cobrado aquí de esos adeudos
      t.totalesMes = t.meses.map(function (per, i) {
        var deAqui = t.filas.reduce(function (a, f) { var c = f.celdas[i]; return a + (c.cv ? c.aqui : c.pagado); }, 0);
        if (per >= inicioCC) return deAqui;
        var hayIng = usados.some(function (k) { return cv[k][anio].ingresos; });
        if (!hayIng) return t.filas.reduce(function (a, f) { return a + f.celdas[i].pagado; }, 0);
        return deAqui + usados.reduce(function (a, k) { return a + ((cv[k][anio].ingresos || [])[i] || 0); }, 0);
      });
      t.total = t.totalesMes.reduce(function (a, b) { return a + b; }, 0);
    }
    var debeMes = t.meses.map(function (per, i) { return t.filas.reduce(function (a, f) { var c = f.celdas[i]; return a + Math.max(0, c.cargo - c.pagado); }, 0); });
    var corto = function (n) { return n ? m2(n) : ''; };
    var opciones = [''].concat(CONCEPTOS_COB).concat(conCV.filter(function (k) { return CONCEPTOS_COB.indexOf(k) < 0; }));
    var condNom = CC.Store.condominio().nombre || 'el condominio';
    var nota = mesesCV.length
      ? 'Histórico de ' + condNom + ' (' + CC.fmt.periodo(mesesCV[0]).toLowerCase() + ' a ' + CC.fmt.periodo(mesesCV[mesesCV.length - 1]).toLowerCase() +
        (conceptoCob ? '' : ': ' + usados.join(', ')) + '). '
      : (anio + '-12' < inicioCC && !conCV.length ? 'De este año no se ha cargado el resumen de cobranza. ' : '');
    return '<div class="recibo inf">' + titulo(ctx, 'Tabla de cobranza ' + anio + (conceptoCob ? ' · ' + conceptoCob : ''), anio + '-01', anio + '-12') +
      '<div class="noprint" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
      '<label class="field__hint" style="display:flex;gap:6px;align-items:center">Mostrar: <select class="input input--sm" style="width:auto" id="infCobConcepto">' +
      opciones.map(function (o) {
        return '<option value="' + esc(o) + '"' + (o === conceptoCob ? ' selected' : '') + '>' + esc(o || 'Todos los conceptos') + (o && conCV.indexOf(o) >= 0 ? ' ✓' : '') + '</option>';
      }).join('') + '</select></label>' +
      CC.ui.cajaBuscar('infBuscarCasa', '', 'Buscar casa (ej. 12) o usuario…', 'search--sm') +
      '<span class="field__hint" id="infCobCuenta">' + esc(nota) + 'Verde: pagado · ámbar: pago parcial · rojo: con adeudo.' +
      '</span></div>' +
      '<div class="tablewrap"><table class="ledger ledger--chico tcob" id="infTablaCasas" data-totalcasas="' + t.filas.length + '"><thead><tr><th>Casa</th><th>Usuario</th>' +
      t.meses.map(function (p) { return '<th class="r">' + esc(CC.fmt.mesCorto(p)) + '</th>'; }).join('') + '<th class="r">Pagado</th><th class="r">Saldo</th></tr></thead><tbody>' +
      t.filas.map(function (f) {
        var usr = f.unidad.propietario || f.unidad.inquilino || '—';
        return '<tr data-clave="' + esc(f.unidad.clave) + '" data-btexto="' + esc(usr) + '"><td class="strong" data-cobcasa="' + esc(f.unidad.id) + '"><a href="#/unidad/' + esc(f.unidad.id) + '" data-cobcasa="' + esc(f.unidad.id) + '">' + esc(f.unidad.clave) + '</a></td>' +
          '<td class="tcob__usr" data-cobcasa="' + esc(f.unidad.id) + '" title="' + esc(usr) + '">' + esc(usr) + '</td>' +
          f.celdas.map(function (c) {
            var debe = Math.max(0, c.cargo - c.pagado);
            return '<td class="r tcob__' + c.estado + '" data-cobcasa="' + esc(f.unidad.id) + '" data-cobper="' + esc(c.periodo) + '" data-cobpag="' + c.pagado + '" data-cobdeb="' + debe + '" data-cobcv="' + (c.cv ? 1 : '') + '" title="' + esc(CC.fmt.periodo(c.periodo) + ': cargo ' + m2(c.cargo) + ', pagado ' + m2(c.pagado) + (debe > 0.005 ? ', debe ' + m2(debe) : '') + (c.cv ? ' (histórico)' : '')) + '">' +
              esc(c.estado === 'debe' ? '-' + corto(debe) : corto(c.pagado)) + '</td>';
          }).join('') + '<td class="r strong">' + esc(m2(f.total)) + '</td>' +
          '<td class="r" style="color:' + (f.saldo > 0.005 ? 'var(--crit)' : 'var(--good)') + '">' + esc(f.saldo < -0.005 ? m2(-f.saldo) + ' a favor' : m2(Math.max(0, f.saldo))) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td colspan="2">Cobrado</td>' + t.totalesMes.map(function (n) { return '<td class="r">' + esc(corto(n)) + '</td>'; }).join('') +
      '<td class="r">' + esc(m2(t.total)) + '</td><td></td></tr>' +
      '<tr><td colspan="2">Por cobrar</td>' + debeMes.map(function (n) { return '<td class="r" style="color:' + (n > 0.005 ? 'var(--crit)' : 'inherit') + '">' + esc(corto(n)) + '</td>'; }).join('') +
      '<td class="r" style="color:var(--crit)">' + esc(m2(debeMes.reduce(function (a, b) { return a + b; }, 0))) + '</td><td></td></tr></tfoot></table></div></div>';
  }


  /* ---------- Saldos y morosos ---------- */
  function saldos(ctx) {
    var pad = CC.Model.padron(ctx.periodo).slice().sort(function (a, b) { return CC.Model.ordenCasas(a.unidad, b.unidad); });
    var vis = soloDeben ? pad.filter(function (x) { return x.situacion.saldo > 0.005; }) : pad;
    var tot = pad.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo); }, 0);
    var favor = pad.reduce(function (a, x) { return a + Math.max(0, -x.situacion.saldo); }, 0);
    return '<div class="recibo inf">' + titulo(ctx, 'Saldos de las casas', ctx.periodo, ctx.periodo) +
      '<div class="inf__filtros noprint">' + [[true, 'Solo con adeudo'], [false, 'Todas las casas']].map(function (o) {
        return '<button type="button" class="chip' + (soloDeben === o[0] ? ' is-on' : '') + '" data-infsolo="' + (o[0] ? '1' : '') + '">' + o[1] + '</button>';
      }).join('') + CC.ui.cajaBuscar('infBuscarCasa', '', 'Buscar casa (ej. 12) o usuario…', 'search--sm') +
      '<span class="inf__suma">Adeudo total <strong>' + esc(m2(tot)) + '</strong>' + (favor > 0.005 ? ' · a favor ' + esc(m2(favor)) : '') + '</span></div>' +
      '<div class="tablewrap"><table class="ledger" id="infTablaCasas" data-totalcasas="' + vis.length + '"><thead><tr><th>Casa</th><th>Usuario</th><th class="r">Cuota</th><th>Adeudo desde</th><th class="r">Meses vencidos</th><th class="r">Saldo</th></tr></thead><tbody>' +
      vis.map(function (x) {
        var s = x.situacion;
        var usr = x.unidad.propietario || x.unidad.inquilino || '—';
        return '<tr class="fila-clic" data-casa="' + esc(x.unidad.id) + '" data-clave="' + esc(x.unidad.clave) + '" data-btexto="' + esc(usr) + '" data-monto="' + Math.max(0, s.saldo) + '"><td class="strong"><a href="#/unidad/' + esc(x.unidad.id) + '">' + esc(x.unidad.clave) + '</a></td>' +
          '<td>' + esc(usr) + '</td><td class="r">' + esc(m2(x.cuota)) + '</td>' +
          '<td>' + esc(s.desde ? CC.fmt.periodo(s.desde) : '—') + '</td><td class="r">' + (s.mesesVencidos || '—') + '</td>' +
          '<td class="r strong" style="color:' + (s.saldo > 0.005 ? 'var(--crit)' : 'var(--good)') + '">' + esc(s.saldo < -0.005 ? m2(-s.saldo) + ' a favor' : m2(Math.max(0, s.saldo))) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td colspan="5" id="infSalCuenta">' + vis.length + ' casas</td><td class="r" id="infSalTotal">' + esc(m2(tot)) + '</td></tr></tfoot></table></div></div>';
  }

  /* ---------- Recargos: los de cada casa, y ponerle uno a quien sea ---------- */
  function recargos(ctx) {
    var anio = ctx.periodo.slice(0, 4);
    var desde = alcance === 'anio' ? anio + '-01' : ctx.periodo, hasta = alcance === 'anio' ? anio + '-12' : ctx.periodo;
    var det = CC.Model.recargosDetalle(desde, hasta);
    var casas = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
    var vis = soloConRecargo ? casas.filter(function (u) { return det[u.id]; }) : casas;
    var T = { total: 0, pagado: 0, pendiente: 0, n: 0, condonados: 0 };
    Object.keys(det).forEach(function (k) {
      var r = det[k]; T.total += r.total; T.pagado += r.pagado; T.pendiente += r.pendiente; T.n += r.lista.length; T.condonados += r.condonados;
    });
    var regla = CC.Model.textoRecargo();
    return '<div class="recibo inf">' + titulo(ctx, 'Recargos', desde, hasta) +
      '<p class="field__hint" style="margin-bottom:10px">Regla de este condominio: ' + esc(regla) + '. ' +
      'Toca un recargo para corregirlo o condonarlo; con <strong>Poner recargo</strong> le cargas uno a esa casa.</p>' +
      '<div class="inf__filtros noprint">' + [[true, 'Solo casas con recargo'], [false, 'Todas las casas']].map(function (o) {
        return '<button type="button" class="chip' + (soloConRecargo === o[0] ? ' is-on' : '') + '" data-infrec="' + (o[0] ? '1' : '') + '">' + o[1] + '</button>';
      }).join('') +
      '<span class="inf__suma">' + T.n + (T.n === 1 ? ' recargo' : ' recargos') + ' · <strong>' + esc(m2(T.total)) + '</strong> · cobrado ' + esc(m2(T.pagado)) +
      ' · pendiente ' + esc(m2(T.pendiente)) + (T.condonados ? ' · ' + T.condonados + ' condonados' : '') + '</span></div>' +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th>Casa</th><th>Propietario</th><th>Recargos</th>' +
      '<th class="r">Total</th><th class="r">Pagado</th><th class="r">Pendiente</th><th class="noprint"></th></tr></thead><tbody>' +
      (vis.length ? vis.map(function (u) {
        var r = det[u.id];
        return '<tr class="fila-clic" data-casa="' + esc(u.id) + '"><td class="strong"><a href="#/unidad/' + esc(u.id) + '">' + esc(u.clave) + '</a></td>' +
          '<td>' + esc(u.propietario || '—') + '</td>' +
          '<td>' + (r ? '<div class="chips">' + r.lista.map(function (x) {
            var estado = x.condonado ? 'condonado' : x.pendiente <= 0.005 ? 'pagado' : x.pagado > 0.005 ? 'pendiente ' + m2(x.pendiente) : 'sin pagar';
            return '<button type="button" class="chip rec rec--' + (x.condonado ? 'cond' : x.pendiente <= 0.005 ? 'ok' : 'debe') + '" data-reccargo="' + esc(x.cargo.id) + '" title="' +
              esc((x.auto ? 'Lo puso el sistema' : 'Lo puso una persona') + ' · ' + x.cargo.concepto) + '">' +
              esc(CC.fmt.periodo(x.cargo.periodo)) + ' · ' + esc(m2(x.condonado ? 0 : x.monto)) + ' <small>' + esc(estado) + '</small></button>';
          }).join('') + '</div>' : '<span class="muted">—</span>') + '</td>' +
          '<td class="r">' + esc(r ? m2(r.total) : '—') + '</td><td class="r">' + esc(r ? m2(r.pagado) : '—') + '</td>' +
          '<td class="r strong"' + (r && r.pendiente > 0.005 ? ' style="color:var(--crit)"' : '') + '>' + esc(r ? m2(r.pendiente) : '—') + '</td>' +
          '<td class="r noprint"><button type="button" class="btn btn--sm btn--ghost" data-ponrec="' + esc(u.id) + '">Poner recargo</button></td></tr>';
      }).join('') : '<tr><td colspan="7" class="muted">Ninguna casa tiene recargos en ' + esc(desde === hasta ? CC.fmt.periodo(desde).toLowerCase() : 'el año') +
        '. Con «Todas las casas» puedes ponerle uno a quien sea.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="3">' + vis.length + ' casas</td><td class="r">' + esc(m2(T.total)) + '</td><td class="r">' + esc(m2(T.pagado)) +
      '</td><td class="r">' + esc(m2(T.pendiente)) + '</td><td class="noprint"></td></tr></tfoot></table></div></div>';
  }

  function morosos(ctx) {
    var lista = CC.Model.padron(ctx.periodo).filter(function (x) { return x.situacion.saldo > 0.005; })
      .sort(function (a, b) { return (a.situacion.desde || '9999') < (b.situacion.desde || '9999') ? -1 : 1; });
    var tot = lista.reduce(function (a, x) { return a + x.situacion.saldo; }, 0);
    return '<div class="recibo inf">' + titulo(ctx, 'Histórico de morosidad', ctx.periodo, ctx.periodo) +
      '<p class="field__hint" style="margin-bottom:10px">Casas con adeudo, de la más antigua a la más reciente. ' +
      'Total: <strong>' + lista.length + ' casas</strong> con adeudo por <strong>' + esc(m2(tot)) + '</strong>.</p>' +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th>Casa</th><th>Propietario</th><th>Adeudo desde</th><th class="r">Meses vencidos</th><th>Último pago</th><th class="r">Adeudo</th></tr></thead><tbody>' +
      (lista.map(function (x) {
        var s = x.situacion;
        return '<tr class="fila-clic" data-casa="' + esc(x.unidad.id) + '"><td class="strong"><a href="#/unidad/' + esc(x.unidad.id) + '">' + esc(x.unidad.clave) + '</a></td>' +
          '<td>' + esc(x.unidad.propietario || '—') + '</td><td>' + esc(s.desde ? CC.fmt.periodo(s.desde) : '—') + '</td>' +
          '<td class="r strong">' + (s.mesesVencidos || 0) + '</td><td>' + esc(s.ultimoPago ? CC.fmt.fecha(s.ultimoPago.fecha) + ' · ' + m2(s.ultimoPago.monto) : 'nunca') + '</td>' +
          '<td class="r strong" style="color:var(--crit)">' + esc(m2(s.saldo)) + '</td></tr>';
      }).join('') || '<tr><td colspan="6"><div class="empty"><strong>Sin adeudos</strong></div></td></tr>') +
      '</tbody><tfoot><tr><td colspan="5">Total</td><td class="r">' + esc(m2(tot)) + '</td></tr></tfoot></table></div></div>';
  }

  /* ---------- Excel de lo que se está viendo ---------- */
  /** Al dar clic en una casa de la tabla de cobranza: sus datos y a dónde ir (como la ventanita de CondoVive). */
  /* ---------- Deudas por concepto (Mallorca, 21-dic-2026: como la de CondoVive) ----------
   * Lo que falta por pagar, agrupado por mes y concepto: cuántas casas, categoría, cuánto y desde qué fecha. */
  var catDeuda = '';
  function deudas(ctx) {
    var grupos = {}, cats = {}, total = 0;
    CC.Store.unidades().forEach(function (u) {
      var s = CC.Model.situacion(u.id, ctx.periodo);
      (s.lineas || []).forEach(function (l) {
        if (!(l.pendiente > 0.005)) return;
        var c = l.cargo, cat = CC.Model.conceptoDe(c);
        cats[cat] = 1;
        if (catDeuda && cat !== catDeuda) return;
        var nombre = c.tipo === 'cuota' || c.tipo === 'recargo' ? CC.fmt.periodo(c.periodo) : (c.concepto || cat);
        var k = c.periodo + '|' + cat + '|' + nombre;
        var g = grupos[k] || (grupos[k] = { periodo: c.periodo, nombre: nombre, cat: cat, casas: {}, monto: 0, fecha: c.fechaVence || (c.periodo + '-01') });
        g.casas[u.clave] = 1; g.monto += l.pendiente; total += l.pendiente;
        if (c.fechaVence && c.fechaVence < g.fecha) g.fecha = c.fechaVence;
      });
    });
    var lista = Object.keys(grupos).map(function (k) { return grupos[k]; })
      .sort(function (a, b) { return a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : a.cat.localeCompare(b.cat, 'es'); });
    var porCat = {};
    lista.forEach(function (g) { porCat[g.cat] = (porCat[g.cat] || 0) + g.monto; });
    var chips = '<div class="inf__filtros noprint"><span class="field__lab">Concepto</span>' + [''].concat(Object.keys(cats).sort()).map(function (c) {
      return '<button type="button" class="chip' + (catDeuda === c ? ' is-on' : '') + '" data-infdeuda="' + esc(c) + '">' + esc(c || 'Todas') + '</button>';
    }).join('') + '</div>';
    var usrPorClave = mapaUsuariosPorClave();
    return chips + '<div class="recibo inf">' + titulo(ctx, 'Deudas por concepto' + (catDeuda ? ' · ' + catDeuda : ''), ctx.periodo, ctx.periodo) +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th class="r"># de casas</th><th>Concepto</th><th>Categoría</th><th class="r">Cantidad</th><th>Fecha</th><th>Casas y usuarios</th></tr></thead><tbody>' +
      (lista.map(function (g) {
        var casas = Object.keys(g.casas).sort(function (a, b) { return (Number(a) || 0) - (Number(b) || 0); });
        var detalleCasas = casas.map(function (cl) { var u = usrPorClave[cl]; return u ? cl + ' (' + u + ')' : cl; }).join(', ');
        return '<tr><td class="r">' + casas.length + '</td><td class="strong">' + esc(g.nombre) + '</td><td>' + esc(g.cat) + '</td><td class="r">' + esc(m2(g.monto)) +
          '</td><td class="mono" style="white-space:nowrap">' + esc(CC.fmt.fechaCorta(g.fecha)) + '</td><td class="muted" style="font-size:12px">' + esc(detalleCasas) + '</td></tr>';
      }).join('') || '<tr><td colspan="6"><div class="empty"><strong>Sin adeudos</strong></div></td></tr>') +
      '</tbody><tfoot><tr><td colspan="3">Total</td><td class="r">' + esc(m2(total)) + '</td><td colspan="2"></td></tr></tfoot></table></div></div>' + tituloGraficas() +
      '<div class="viz-root viz-graficas">' +
      caja('Adeudos por concepto', CC.Graficas.ranking(Object.keys(porCat).map(function (k) { return { nombre: k, valor: porCat[k] }; }), { color: '--viz-2', vacio: 'Sin adeudos.' })) +
      caja('Adeudos por mes', CC.Graficas.ranking(lista.reduce(function (acc, g) {
        var x = acc.filter(function (y) { return y.per === g.periodo; })[0];
        if (!x) { x = { per: g.periodo, nombre: CC.fmt.periodo(g.periodo), valor: 0 }; acc.push(x); }
        x.valor += g.monto; return acc;
      }, []), { color: '--viz-1', cuantos: 12, vacio: 'Sin adeudos.' })) +
      '</div>';
  }

  function fichaCasaCobranza(el) {
    var u = CC.Store.unidad(el.getAttribute('data-cobcasa'));
    if (!u) return;
    var per = el.getAttribute('data-cobper'), pag = Number(el.getAttribute('data-cobpag')) || 0, deb = Number(el.getAttribute('data-cobdeb')) || 0;
    var s = CC.Model.situacion(u.id);
    var fila = function (k, v) { return v ? '<div style="display:flex;gap:10px;padding:3px 0"><span class="muted" style="min-width:110px">' + esc(k) + '</span><span class="strong">' + v + '</span></div>' : ''; };
    var mes = per ? '<p style="margin:10px 0 0">' + esc(CC.fmt.periodo(per)) + (conceptoCob ? ' · ' + esc(conceptoCob) : '') + ': ' +
      (deb > 0.005 ? '<b style="color:var(--crit)">debe ' + esc(m2(deb)) + '</b>' + (pag > 0.005 ? ' (pagó ' + esc(m2(pag)) + ')' : '')
        : pag > 0.005 ? '<b style="color:var(--good)">pagó ' + esc(m2(pag)) + '</b>' : '<span class="muted">sin cuota</span>') +
      (el.getAttribute('data-cobcv') ? ' <span class="muted">(histórico)</span>' : '') + '</p>' : '';
    CC.ui.modal('Casa ' + u.clave,
      fila('Unidad', esc(u.clave)) +
      fila('Dueño', esc(u.propietario || '')) + fila('Teléfono', esc(u.telefono || '')) +
      fila('Arrendatario', esc(u.inquilino || '')) + fila('Teléfono', esc(u.telInquilino || '')) +
      (u.propietario || u.inquilino ? '' : '<p class="muted" style="margin:0">Todavía sin nombre: se llena con el padrón o en Ver información.</p>') +
      mes +
      '<p style="margin:6px 0 0">Saldo hoy: <b style="color:' + (s.saldo > 0.005 ? 'var(--crit)' : 'var(--good)') + '">' +
        esc(s.saldo < -0.005 ? m2(-s.saldo) + ' a favor' : s.saldo > 0.005 ? 'debe ' + m2(s.saldo) : 'al corriente') + '</b></p>' +
      '<div class="formactions" style="margin-top:14px;flex-wrap:wrap">' +
      '<button type="button" class="btn btn--ghost" data-fc="estado">Estado de cuenta</button>' +
      '<button type="button" class="btn btn--ghost" data-fc="pagos">Historial de pagos</button>' +
      '<button type="button" class="btn btn--ghost" data-fc="datos">Ver información</button>' +
      '<button type="button" class="btn" data-fc="pago">Registrar pago</button></div>',
      function (cuerpo) {
        cuerpo.querySelectorAll('[data-fc]').forEach(function (b) {
          b.onclick = function () {
            var a = b.getAttribute('data-fc');
            CC.ui.cerrarModal();
            if (a === 'pago') { CC.vistas.cobranza.formularioPago(u.id, per && per >= CC.per.hoy() ? per : CC.per.hoy()); return; }
            CC.vistas.unidad._tab = a;
            location.hash = '#/unidad/' + u.id;
          };
        });
      });
  }

  /* Bajar a Excel (Mallorca, 21-dic-2026): un .xlsx con el mismo orden que se ve en pantalla, títulos
   * centrados, montos como números con formato de pesos y los totales en verde y rojo. */
  function excel(ctx) {
    var tab = pestana(ctx), raiz = document.querySelector('#view .inf');
    if (!raiz) return;
    var filas = [], unir = [], ncol = 1, conDetalle = false;
    // lo que no se imprime (botones) tampoco va al Excel
    var visibles = function (tr) { return Array.prototype.filter.call(tr.children, function (td) { return !td.classList.contains('noprint'); }); };
    var textoDe = function (td) {
      var ch = td.querySelectorAll('.chip');
      return ch.length ? Array.prototype.map.call(ch, function (x) { return x.textContent; }).join('; ') : td.textContent;
    };
    var tablas = Array.prototype.filter.call(raiz.querySelectorAll('table'), function (t) {
      return !t.closest('.er2__det') && !t.closest('.viz-graficas') && !t.closest('[hidden]');
    });
    tablas.forEach(function (t) {
      t.querySelectorAll('tr').forEach(function (tr) { if (tr.closest('table') === t) ncol = Math.max(ncol, visibles(tr).length); });
    });
    function valor(texto, rol) {
      var x = texto.replace(/\s+/g, ' ').trim(), m = /^([+\u2212-])?\s*\$\s?([\d,]+(?:\.\d+)?)$/.exec(x);
      if (m) return { v: (m[1] && m[1] !== '+' ? -1 : 1) * Number(m[2].replace(/,/g, '')), t: 'n', e: rol + '-din' };
      var q = /^(-?[\d.]+)%$/.exec(x);
      if (q) return { v: Number(q[1]) / 100, t: 'n', e: rol + '-pct' };
      return { v: x.replace(/^\u2014$/, ''), t: 's', e: rol + '-txt' };
    }
    function titulo(texto, estilo) {
      var r = filas.length + 1, fila = [{ v: texto, t: 's', e: estilo }];
      for (var k = 1; k < ncol; k++) fila.push({ v: '', t: 's', e: estilo });
      filas.push(fila);
      if (ncol > 1) unir.push('A' + r + ':' + CC.Xlsx.columna(ncol - 1) + r);
    }
    var tit = raiz.querySelector('.inf__titulo');
    if (tit) {
      var cond = tit.querySelector('.eyebrow'), h2 = tit.querySelector('h2'), per = tit.querySelector('p:not(.eyebrow)');
      if (cond) titulo(cond.textContent.trim().toUpperCase(), 'cond');
      if (h2) titulo(h2.textContent.trim(), 'titulo');
      if (per) titulo(per.textContent.trim(), 'sub');
      filas.push([]);
    }
    raiz.querySelectorAll('.er2__nota, .inf > .field__hint:not(.noprint)').forEach(function (n) {
      if (!n.closest('.er2__det') && !n.closest('.noprint')) titulo(n.textContent.trim(), 'sub');
    });
    tablas.forEach(function (t, i) {
      if (i) filas.push([]);
      var envuelve = t.closest('.tablewrap') || t, antes = envuelve.previousElementSibling;
      if (antes && antes.classList.contains('inf__sec')) filas.push([{ v: antes.textContent.trim(), t: 's', e: 'sub-txt' }]);
      t.querySelectorAll('tr').forEach(function (tr) {
        if (tr.closest('table') !== t || tr.hidden || tr.style.display === 'none') return;
        if (tr.classList.contains('er2__det')) {
          // el desglose abierto en pantalla también se baja
          conDetalle = true;
          tr.querySelectorAll('tbody tr').forEach(function (d) {
            var c = Array.prototype.map.call(d.children, function (x) { return x.textContent.replace(/\s+/g, ' ').trim(); });
            filas.push([{ v: '            ' + c.slice(0, -1).filter(Boolean).join(' · '), t: 's', e: 'normal-txt' }, valor(c[c.length - 1], 'normal')]);
          });
          return;
        }
        var c = tr.classList, enCab = !!tr.closest('thead'), enPie = !!tr.closest('tfoot');
        var rol = enCab ? 'hdr' : enPie ? 'tot' : c.contains('er2__sec') || c.contains('anual__cab') ? 'sec' : c.contains('er2__sub') ? 'sub' :
          c.contains('er2__subtot') ? 'subtot' : c.contains('er2__tot--bien') ? 'bien' : c.contains('er2__tot--mal') ? 'mal' :
          c.contains('er2__fin') ? 'fin' : c.contains('anual__tot') ? 'tot' : 'normal';
        var fila = [];
        visibles(tr).forEach(function (td) {
          var span = Number(td.getAttribute('colspan')) || 1;
          var texto = textoDe(td), primera = fila.length === 0;
          if (primera && (c.contains('er2__con') || c.contains('er2__subtot') || c.contains('er2__res'))) texto = texto.replace(/\s*\(\d+\)\s*$/, '');
          var cel = enCab ? { v: texto.replace(/\s+/g, ' ').trim(), t: 's', e: 'hdr-txt' } : valor(texto, rol);
          if (primera && cel.t === 's' && (c.contains('er2__con') || c.contains('er2__subtot') || c.contains('er2__res'))) cel.v = '      ' + cel.v;
          fila.push(cel);
          for (var k = 1; k < span; k++) fila.push({ v: '', t: 's', e: rol + '-txt' });
        });
        while (fila.length < ncol && rol !== 'normal') fila.push({ v: '', t: 's', e: rol + '-txt' });
        filas.push(fila);
      });
    });
    var anchos = [];
    for (var k = 0; k < ncol; k++) {
      var largo = 8;
      filas.forEach(function (f) { if (f[k] && f[k].e !== 'titulo' && f[k].e !== 'sub' && f[k].e !== 'cond') largo = Math.max(largo, String(f[k].t === 'n' ? '$' + Math.round(f[k].v).toLocaleString('es-MX') + '.00' : f[k].v).length + 2); });
      anchos.push(Math.min(k === 0 ? (conDetalle ? 120 : 60) : 34, largo));
    }
    var nombreTab = (PESTANAS.filter(function (x) { return x[0] === tab; })[0] || [tab, tab])[1];
    CC.Xlsx.descargar(nombreArchivo(ctx), { filas: filas, anchos: anchos, unir: unir, hoja: nombreTab, horizontal: ncol > 5 });
  }

  /** El mismo nombre para el Excel y para el PDF que se guarda al imprimir: título, periodo y cuenta que se están viendo. */
  function nombreArchivo(ctx) {
    var tab = pestana(ctx), h2 = document.querySelector('#view .inf .inf__titulo h2'), anio = ctx.periodo.slice(0, 4);
    var nombre = (h2 ? h2.textContent : 'Reporte').replace(new RegExp('\\s*' + anio + '$'), '').replace(/\s*·\s*/g, ' ').trim();
    var esAnual = tab === 'anual' || tab === 'cobranza' || ((tab === 'ingresos' || tab === 'egresos' || tab === 'recargos') && alcance === 'anio');
    var per = esAnual ? anio : tab === 'acumulado' && ctx.periodo.slice(5) !== '01' ? 'Enero a ' + CC.fmt.periodo(ctx.periodo) : CC.fmt.periodo(ctx.periodo);
    return (CC.Store.condominio().nombre || 'Condominio').trim() + ' - ' + nombre + ' ' + per + (ponCuenta(tab) ? ' - ' + ponCuenta(tab) : '');
  }

  function conectarDesglose(raiz) {
    raiz.querySelectorAll('tr[data-erdet]').forEach(function (tr) {
      tr.onclick = function () {
        var d = raiz.querySelector('#' + tr.getAttribute('data-erdet'));
        if (!d) return;
        d.hidden = !d.hidden; tr.classList.toggle('is-abierto', !d.hidden);
      };
    });
  }
  /** El estado de resultados de un mes, para el Cierre del mes. */
  CC.Informes = {
    tablaResumen: tablaResumen,
    resultados: function (per) { return tablaResultados(CC.Model.resultadosCompletos(per, per, null), per, per) + ENLACE_CHEQUES; },
    conectar: conectarDesglose
  };

  CC.vistas.informes = {
    titulo: 'Reportes',
    sub: function (ctx) {
      var tab = pestana(ctx);
      var nom = (PESTANAS.filter(function (p) { return p[0] === tab; })[0] || [])[1];
      var per = (tab === 'anual' || tab === 'cobranza') ? ctx.periodo.slice(0, 4) : CC.fmt.periodo(ctx.periodo);
      return nom + ' · ' + per;
    },
    acciones: function () {
      return [
        { texto: 'Vista previa e imprimir', icono: 'imprimir', clase: 'btn', accion: 'imprimir' },
        { texto: 'Bajar a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'excel' }
      ];
    },
    imprimir: function (ctx) {
      CC.Vista.pantalla(nombreArchivo(ctx));
    },
    excel: excel,

    render: function (ctx) {
      var tab = pestana(ctx), cuerpo;
      tabActual = tab;
      if (cuenta && !CC.Store.cuenta(cuenta)) cuenta = '';
      if (tab === 'acumulado') cuerpo = estado(ctx, true);
      else if (tab === 'anual') cuerpo = anual(ctx);
      else if (tab === 'ingresos' || tab === 'egresos') cuerpo = lista(ctx, tab);
      else if (tab === 'cobranza') cuerpo = cobranza(ctx);
      else if (tab === 'saldos') cuerpo = saldos(ctx);
      else if (tab === 'morosos') cuerpo = morosos(ctx);
      else if (tab === 'deudas') cuerpo = deudas(ctx);
      else if (tab === 'recargos') cuerpo = recargos(ctx);
      else cuerpo = estado(ctx, false);
      return encabezado(ctx, tab) + cuerpo;
    },

    montar: function (raiz, ctx) {
      document.documentElement.classList.toggle('inf-sin-menu', sinMenu);
      document.documentElement.classList.add('inf-un-periodo');
      aplicarZoom(raiz);
      requestAnimationFrame(function () { aplicarZoom(raiz); });
      CC.Historico.conectarCuentas(raiz);
      var bDes = raiz.querySelector('#infDesglose');
      if (bDes) bDes.onclick = function () { conDesglose = !conDesglose; CC.redibujar(); };

      var bMenos = raiz.querySelector('#infZoomMenos');
      if (bMenos) bMenos.onclick = function () {
        var sig = Math.max(0.5, Math.round((Math.floor(zoomActual * 10 - 0.01) / 10) * 100) / 100);
        guardarZoom(String(sig));
        aplicarZoom(raiz);
      };
      var bMas = raiz.querySelector('#infZoomMas');
      if (bMas) bMas.onclick = function () {
        var sig = Math.min(1.25, Math.round((Math.ceil(zoomActual * 10 + 0.01) / 10) * 100) / 100);
        guardarZoom(String(sig));
        aplicarZoom(raiz);
      };
      var bVal = raiz.querySelector('#infZoomVal');
      if (bVal) bVal.onclick = function () {
        guardarZoom('1');
        aplicarZoom(raiz);
      };
      var bAuto = raiz.querySelector('#infZoomAuto');
      if (bAuto) bAuto.onclick = function () {
        guardarZoom('auto');
        aplicarZoom(raiz);
      };
      var bAncho = raiz.querySelector('#infAncho');
      if (bAncho) bAncho.onclick = function () {
        sinMenu = !sinMenu;
        try { window.localStorage.setItem(ANCHO_KEY, sinMenu ? '1' : '0'); } catch (e) { /* sin persistencia */ }
        document.documentElement.classList.toggle('inf-sin-menu', sinMenu);
        bAncho.classList.toggle('is-on', sinMenu);
        bAncho.textContent = sinMenu ? 'Mostrar menú' : 'Ocultar menú';
        aplicarZoom(raiz);
        requestAnimationFrame(function () { aplicarZoom(raiz); });
      };

      conectarDesglose(raiz);
      var sMes = raiz.querySelector('#infMes'), sAnio = raiz.querySelector('#infAnio');
      var cambiar = function () { irAPeriodo(sAnio.value + '-' + (sMes ? sMes.value : ctx.periodo.slice(5, 7))); };
      if (sMes) sMes.onchange = cambiar;
      if (sAnio) sAnio.onchange = cambiar;
      var bAnualCV = raiz.querySelector('#bAnualCV');
      if (bAnualCV) bAnualCV.onclick = function () { CC.vistas.inicio.traerTodo(); };
      raiz.querySelectorAll('table.tcob [data-cobcasa]').forEach(function (el) {
        if (el.tagName === 'TD' && el.querySelector('a')) return;   // la celda de la casa: manda el enlace
        el.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fichaCasaCobranza(el); };
      });
      var selCob = raiz.querySelector('#infCobConcepto');
      if (selCob) selCob.onchange = function () { conceptoCob = selCob.value; CC.redibujar(); };
      raiz.querySelectorAll('[data-infrec]').forEach(function (b) { b.onclick = function () { soloConRecargo = !!b.getAttribute('data-infrec'); CC.redibujar(); }; });
      raiz.querySelectorAll('[data-reccargo]').forEach(function (b) {
        b.onclick = function () { CC.vistas.unidad.corregirCargo(b.getAttribute('data-reccargo')); };
      });
      raiz.querySelectorAll('[data-ponrec]').forEach(function (b) {
        b.onclick = function () { CC.vistas.unidad.cargoExtra({ param: b.getAttribute('data-ponrec'), periodo: (ctx && ctx.periodo) || CC.per.hoy(), tipo: 'recargo' }); };
      });
      raiz.querySelectorAll('[data-infdeuda]').forEach(function (b) { b.onclick = function () { catDeuda = b.getAttribute('data-infdeuda'); CC.redibujar(); }; });
      raiz.querySelectorAll('[data-infcuenta]').forEach(function (b) { b.onclick = function () { cuenta = b.getAttribute('data-infcuenta'); CC.redibujar(); }; });
      raiz.querySelectorAll('[data-infalcance]').forEach(function (b) { b.onclick = function () { alcance = b.getAttribute('data-infalcance'); CC.redibujar(); }; });
      raiz.querySelectorAll('[data-infsolo]').forEach(function (b) { b.onclick = function () { soloDeben = !!b.getAttribute('data-infsolo'); CC.redibujar(); }; });
      raiz.querySelectorAll('tr[data-casa]').forEach(function (tr) {
        tr.onclick = function (e) { if (!e.target.closest('a, button')) location.hash = '#/unidad/' + tr.getAttribute('data-casa'); };
      });
      // Buscador de Ingresos / Egresos: sin tildes, varias palabras, botón limpiar
      CC.ui.conectarBuscar(raiz, 'infBuscar', function (val) {
        var t = val.trim(), n = 0, suma = 0;
        raiz.querySelectorAll('#infTabla tbody tr[data-busca]').forEach(function (tr) {
          var ok = CC.ui.coincide(tr.getAttribute('data-busca'), t);
          tr.style.display = ok ? '' : 'none';
          if (ok) { n++; suma += Number(tr.getAttribute('data-monto')) || 0; }
        });
        raiz.querySelector('#infSuma').innerHTML = n + ' movimientos · <strong>' + CC.ui.esc(CC.fmt.money2(suma)) + '</strong>' + (t ? ' de «' + CC.ui.esc(t) + '»' : '');
        raiz.querySelector('#infTotal').textContent = CC.fmt.money2(suma);
      });
      // Buscador por casa/usuario en Tabla de cobranza y Saldos
      var tblCasas = raiz.querySelector('#infTablaCasas');
      if (tblCasas) {
        var notaCobOrig = raiz.querySelector('#infCobCuenta') ? raiz.querySelector('#infCobCuenta').textContent : '';
        CC.ui.conectarBuscar(raiz, 'infBuscarCasa', function (val) {
          var t = val.trim(), n = 0, suma = 0;
          var total = Number(tblCasas.getAttribute('data-totalcasas')) || 0;
          tblCasas.querySelectorAll('tbody tr[data-clave]').forEach(function (tr) {
            var ok = CC.ui.coincideCasa(tr.getAttribute('data-clave'), tr.getAttribute('data-btexto'), t) >= 0;
            tr.style.display = ok ? '' : 'none';
            if (ok) { n++; suma += Number(tr.getAttribute('data-monto')) || 0; }
          });
          var cobCta = raiz.querySelector('#infCobCuenta');
          if (cobCta) cobCta.textContent = t ? ('Mostrando ' + n + ' de ' + total + ' casas') : notaCobOrig;
          var salCta = raiz.querySelector('#infSalCuenta'), salTot = raiz.querySelector('#infSalTotal');
          if (salCta) salCta.textContent = n + (t ? ' de ' + total : '') + ' casas';
          if (salTot) salTot.textContent = CC.fmt.money2(suma);
        });
      }
    }
  };
})();
