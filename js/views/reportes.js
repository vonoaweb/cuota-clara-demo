/* views/reportes.js — el cierre del mes: lo que se presenta en asamblea.
   Pensado para imprimirse tal cual. */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

CC.vistas.reportes = {
  titulo: 'Cierre del mes',
  sub: function (ctx) { return 'Cierre de ' + CC.fmt.periodo(ctx.periodo) + (CC.Store.mesCerrado(ctx.periodo) ? ' · cerrado' : ''); },
  acciones: function (ctx) {
    var cerrado = CC.Store.mesCerrado(ctx.periodo);
    return [
      { texto: cerrado ? 'Reabrir el mes' : 'Cerrar el mes', icono: 'candado', clase: cerrado ? 'btn btn--ghost' : 'btn', accion: 'cerrarMes' },
      { texto: 'Vista previa e imprimir', icono: 'imprimir', clase: 'btn btn--ghost', accion: 'imprimir' },
      { texto: 'Copiar resumen', icono: 'avisos', clase: 'btn btn--ghost', accion: 'copiarResumen' },
      { texto: 'Entrega-recepción', icono: 'recibos', clase: 'btn btn--ghost', accion: 'entrega' }
    ];
  },
  cerrarMes: function (ctx) { CC.Cierre.cerrar(ctx.periodo); },
  entrega: function () { CC.Cierre.entrega(); },

  render: function (ctx) {
    var esc = CC.ui.esc;
    var p = ctx.periodo;
    var r = CC.Model.resumen(p);
    var cond = CC.Store.condominio();
    var fondo = CC.Model.fondoReserva(p);
    var hist = CC.Model.esHistorico(p);   // de antes de empezar a usar el programa
    var out = [];

    /* --- El cierre del mes: quién lo cerró o qué falta --- */
    var cierre = CC.Store.cierre(p);
    if (cierre) {
      out.push('<div class="note noprint"><div><strong>' + esc(CC.fmt.periodo(p)) + ' está cerrado</strong>' +
        (cierre.por ? ' por ' + esc(cierre.por.nombre) : '') + ' el ' + esc(CC.fmt.fechaCorta(cierre.fecha)) +
        '. Lo de este mes ya no se cambia.' + (cierre.nota ? ' Nota: ' + esc(cierre.nota) : '') + '</div></div>');
    } else if (p < CC.per.hoy() && !hist) {
      var rv = CC.Cierre.revision(p);
      out.push('<div class="cta noprint"><div class="cta__txt"><strong>' + esc(CC.fmt.periodo(p)) + ' ya terminó y sigue abierto.</strong> ' +
        (rv.sinRevisar.length ? rv.sinRevisar.length + (rv.sinRevisar.length === 1 ? ' egreso sin revisar · ' : ' egresos sin revisar · ') : 'Egresos revisados · ') +
        (rv.arqueo ? 'caja contada' : 'falta contar la caja') + '. Cuando todo cuadre, el comité lo cierra para que ya no se pueda cambiar.</div>' +
        '<button class="btn" data-accion="cerrarMes">' + CC.ui.icono('candado', 'i--sm') + ' Cerrar el mes</button></div>');
    }

    /* --- Encabezado del documento --- */
    out.push(
      '<div class="recibo">' +
      '<div class="recibo__head">' +
      '<div><p class="eyebrow">Cierre financiero del mes</p>' +
      '<h3>' + esc(cond.nombre || 'Condominio') + '</h3>' +
      '<p class="muted" style="font-size:12px;margin-top:4px">' +
      esc(cond.direccion || '') + (cond.ciudad ? ' · ' + esc(cond.ciudad) : '') + '</p></div>' +
      '<div class="recibo__folio">' +
      'Periodo: ' + esc(CC.fmt.periodo(p)) + '<br>' +
      'Emitido: ' + esc(CC.fmt.fechaCorta(CC.per.hoyISO())) + '<br>' +
      'Casas: ' + r.unidades + '</div>' +
      '</div>' +

      '<h3 class="inf__sec">Estado de resultados</h3>' + CC.Informes.resultados(p) +
      '<p class="field__hint noprint" style="margin-top:8px">Toca un concepto subrayado para ver sus movimientos.</p></div>');

    /* --- Resumen bancario y el detalle de cada cuenta --- */
    var bancos = CC.Historico.tablaCuentas(p, p);
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Resumen bancario</h3><div class="chips noprint">' +
      (bancos ? '<button class="chip" data-accion="pdfBancos">Vista previa (PDF)</button>' : '') + '<a class="chip" href="#/caja">Ver movimientos</a></div></div>' +
      (bancos || '<div class="panelbox__body"><p class="muted">No se tiene el saldo de cada cuenta de este mes.</p></div>') +
      (!hist && Number(cond.fondoReservaPct) ? '<div class="panelbox__body" style="border-top:1px solid var(--rule)">' +
        '<div class="note"><div>Del saldo final, <strong>' + esc(CC.fmt.money2(fondo)) + '</strong> corresponde al fondo de reserva ' +
        '(' + esc(cond.fondoReservaPct) + '% de lo cobrado).</div></div></div>' : '') +
      (r.egresosPendientes > 0 ? '<p class="muted" style="font-size:12px;margin:10px 16px">Egresos comprometidos por pagar: ' +
        esc(CC.fmt.money2(r.egresosPendientes)) + '.</p>' : '') + '</div>');
    out.push('<div class="section cierre__cuentas"><div class="section__head"><h2>Detalle por cuenta</h2></div>' +
      CC.Store.cuentas().map(function (cu) {
        return '<div class="panelbox cierre__cuenta"><div class="panelbox__body">' + CC.Historico.documento(CC.Model.resumenCuenta(cu.id, p)) + '</div></div>';
      }).join('') + '</div>');

    /* --- Presupuesto contra real (solo de lo capturado aquí) --- */
    if (!hist) out.push('<div class="panelbox"><div class="panelbox__head"><h3>Presupuesto contra real</h3></div>' +
      '<div class="tablewrap"><table class="ledger">' +
      '<thead><tr><th>Concepto</th><th class="r">Presupuestado</th><th class="r">Real</th><th class="r">Diferencia</th></tr></thead>' +
      '<tbody>' +
      '<tr><td class="strong">Ingresos por cuotas del mes</td>' +
      '<td class="r muted">' + esc(CC.fmt.money2(r.esperado)) + '</td>' +
      '<td class="r strong" style="color:var(--good)">' + esc(CC.fmt.money2(r.cobrado)) + '</td>' +
      '<td class="r" style="color:' + (r.cobrado >= r.esperado ? 'var(--good)' : 'var(--crit)') + '">' +
      esc(CC.fmt.moneySigno(r.cobrado - r.esperado)) + '</td></tr>' +
      CC.Model.porCategoria(p).map(function (c) {
        var dif = c.presupuesto - c.monto;
        return '<tr><td style="padding-left:26px">' + esc(c.categoria) + '</td>' +
          '<td class="r muted">' + (c.presupuesto ? esc(CC.fmt.money2(c.presupuesto)) : '—') + '</td>' +
          '<td class="r">' + esc(CC.fmt.money2(c.monto)) + '</td>' +
          '<td class="r" style="color:' + (c.presupuesto ? (dif >= 0 ? 'var(--good)' : 'var(--crit)') : 'var(--muted)') + '">' +
          (c.presupuesto ? esc(CC.fmt.moneySigno(dif)) : '—') + '</td></tr>';
      }).join('') +
      '<tr><td class="strong">Total de egresos</td>' +
      '<td class="r muted">' + esc(CC.fmt.money2(r.presupuestoEgresos)) + '</td>' +
      '<td class="r strong">' + esc(CC.fmt.money2(r.egresos)) + '</td>' +
      '<td class="r" style="color:' + (r.presupuestoEgresos - r.egresos >= 0 ? 'var(--good)' : 'var(--crit)') + '">' +
      esc(CC.fmt.moneySigno(r.presupuestoEgresos - r.egresos)) + '</td></tr>' +
      '</tbody>' +
      '<tfoot><tr><td>Resultado devengado del periodo</td><td class="r">' +
      esc(CC.fmt.money2(r.esperado - r.presupuestoEgresos)) + '</td>' +
      '<td class="r" style="color:' + (r.resultadoDevengado >= 0 ? 'var(--good)' : 'var(--crit)') + '">' +
      esc(CC.fmt.moneySigno(r.resultadoDevengado)) + '</td><td></td></tr></tfoot>' +
      '</table></div></div>');

    out.push(
      /* --- Antigüedad de saldos --- */
      (function () {
        var pad = CC.Model.padron(p);
        var cubos = [
          { lab: 'Al corriente', test: function (s) { return s.saldo <= 0.005; }, tono: 'good' },
          { lab: '1 mes vencido', test: function (s) { return s.mesesVencidos === 1; }, tono: 'warn' },
          { lab: '2 meses', test: function (s) { return s.mesesVencidos === 2; }, tono: 'crit' },
          { lab: '3 meses o más', test: function (s) { return s.mesesVencidos >= 3; }, tono: 'crit' }
        ].map(function (c) {
          var hits = pad.filter(function (x) { return c.test(x.situacion); });
          return {
            lab: c.lab,
            n: hits.length,
            monto: hits.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo); }, 0),
            tono: c.tono
          };
        });
        var totalCartera = cubos.reduce(function (a, c) { return a + c.monto; }, 0);

        return '<div class="panelbox">' +
          '<div class="panelbox__head"><h3>Antigüedad de saldos</h3>' +
          '<span class="eyebrow">' + r.unidades + ' casas</span></div>' +
          '<div class="tablewrap"><table class="ledger">' +
          '<thead><tr><th>Antigüedad</th><th class="c">Casas</th><th class="r">Importe</th></tr></thead>' +
          '<tbody>' + cubos.map(function (c) {
            return '<tr><td>' + CC.ui.pillLibre(c.lab, 'pill--' + c.tono) + '</td>' +
              '<td class="c strong">' + c.n + '</td>' +
              '<td class="r">' + (c.monto > 0 ? esc(CC.fmt.money2(c.monto)) : '—') + '</td></tr>';
          }).join('') + '</tbody>' +
          '<tfoot><tr><td>Cartera total por cobrar</td><td class="c">' +
          pad.filter(function (x) { return x.situacion.saldo > 0.005; }).length + '</td>' +
          '<td class="r">' + esc(CC.fmt.money2(totalCartera)) + '</td></tr></tfoot>' +
          '</table></div></div>';
      })());

    /* --- Serie de 12 meses --- */
    var serie = CC.Model.serie(p, 12);
    out.push(
      '<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Comportamiento de los últimos 12 meses</h3>' + CC.ui.leyendaSerie() + '</div>' +
      '<div class="panelbox__body">' + CC.ui.graficaSerie(serie) +
      '<div class="tablewrap" style="margin-top:16px"><table class="ledger">' +
      '<thead><tr><th>Mes</th><th class="r">Cuotas emitidas</th><th class="r">Ingresos</th>' +
      '<th class="r">Egresos</th><th class="r">Resultado</th></tr></thead><tbody>' +
      serie.slice().reverse().filter(function (d) { return d.esperado > 0 || d.egresos > 0; }).map(function (d) {
        var res = d.ingresos - d.egresos;
        return '<tr' + (d.periodo === p ? ' style="background:var(--accent-soft)"' : '') + '>' +
          '<td class="strong">' + esc(CC.fmt.periodoCorto(d.periodo)) + '</td>' +
          '<td class="r muted">' + (d.historico ? '—' : esc(CC.fmt.money2(d.esperado))) + '</td>' +
          '<td class="r">' + esc(CC.fmt.money2(d.ingresos)) + '</td>' +
          '<td class="r">' + esc(CC.fmt.money2(d.egresos)) + '</td>' +
          '<td class="r strong" style="color:' + (res >= 0 ? 'var(--good)' : 'var(--crit)') + '">' +
          esc(CC.fmt.moneySigno(res)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '</div></div>');

    /* --- Ingresos del mes por origen (de lo capturado aquí) --- */
    var ing = CC.Model.ingresosDelMes(p);
    var recup = Object.keys(ing.recuperado).sort();
    if (!hist) out.push('<div class="panelbox"><div class="panelbox__head"><h3>Ingresos por origen</h3>' +
      '<span class="eyebrow">' + ing.pagos + ' pagos</span></div>' +
      '<div class="tablewrap"><table class="ledger"><tbody>' +
      '<tr><td>Cuotas del mes</td><td class="r">' + esc(CC.fmt.money2(ing.cuotasDelMes)) + '</td></tr>' +
      '<tr><td class="strong">Cobranza de meses anteriores</td><td class="r strong">' + esc(CC.fmt.money2(ing.recuperadoTotal)) + '</td></tr>' +
      recup.map(function (per) {
        return '<tr><td style="padding-left:26px">de ' + esc(CC.fmt.periodo(per).toLowerCase()) + '</td><td class="r">' + esc(CC.fmt.money2(ing.recuperado[per])) + '</td></tr>';
      }).join('') +
      '<tr><td>Recargos cobrados</td><td class="r">' + esc(CC.fmt.money2(ing.recargos)) + '</td></tr>' +
      (ing.adelantado ? '<tr><td>Pagos adelantados</td><td class="r">' + esc(CC.fmt.money2(ing.adelantado)) + '</td></tr>' : '') +
      (ing.otrosCargos ? '<tr><td>Casa club, multas y otros cargos</td><td class="r">' + esc(CC.fmt.money2(ing.otrosCargos)) + '</td></tr>' : '') +
      (ing.aFavor ? '<tr><td>Saldos a favor</td><td class="r">' + esc(CC.fmt.money2(ing.aFavor)) + '</td></tr>' : '') +
      (ing.otrosIngresos ? '<tr><td>Otros ingresos (tarjetas, multas en efectivo)</td><td class="r">' + esc(CC.fmt.money2(ing.otrosIngresos)) + '</td></tr>' : '') +
      '</tbody><tfoot><tr><td>Total</td><td class="r">' + esc(CC.fmt.money2(ing.total)) + '</td></tr></tfoot></table></div></div>');

    /* --- Egresos del año por categoría: se va acumulando mes con mes --- */
    var anio = p.slice(0, 4);
    var ea = CC.Model.egresosDelAnio(anio);
    var mesesConGasto = ea.meses.filter(function (per) { return ea.porMes[per] > 0; });
    var GR = { fijo: 'Gastos fijos', variable: 'Gastos variables', otro: 'Otros gastos' };
    var grupoActual = null;
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Egresos de ' + esc(anio) + ' por categoría</h3>' +
      '<div class="chips noprint"><button class="chip" data-accion="exportarAnual">Exportar a Excel</button></div></div>' +
      '<div class="tablewrap"><table class="ledger ledger--matriz"><thead><tr><th>Categoría</th>' +
      mesesConGasto.map(function (per) { return '<th class="r">' + esc(CC.fmt.mesCorto(per)) + '</th>'; }).join('') +
      '<th class="r">Acumulado</th></tr></thead><tbody>' +
      ea.filas.map(function (f) {
        var cab = '';
        if (f.grupo !== grupoActual) {
          grupoActual = f.grupo;
          cab = '<tr class="ledger__grupo"><td colspan="' + (mesesConGasto.length + 2) + '">' + esc(GR[f.grupo] || 'Otros gastos') + '</td></tr>';
        }
        return cab + '<tr><td class="strong">' + esc(f.categoria) + '</td>' +
          mesesConGasto.map(function (per) {
            var v = f.porMes[per] || 0;
            return '<td class="r' + (v ? ' celda-clic' : ' muted') + '"' + (v ? ' data-cat="' + esc(f.categoria) + '" data-per="' + per + '"' : '') + '>' +
              (v ? esc(CC.fmt.money(v)) : '—') + '</td>';
          }).join('') + '<td class="r strong">' + esc(CC.fmt.money(f.total)) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td>Total</td>' +
      mesesConGasto.map(function (per) { return '<td class="r">' + esc(CC.fmt.money(ea.porMes[per])) + '</td>'; }).join('') +
      '<td class="r">' + esc(CC.fmt.money(ea.total)) + '</td></tr></tfoot></table></div>' +
      '<div class="panelbox__body" style="border-top:1px solid var(--rule)"><p class="field__hint">Toca una cifra para ver de qué se compone.</p></div></div>');

    /* --- Histórico de adeudos: casa por casa, mes por mes --- */
    var hist = CC.Model.historicoAdeudos(p, 6);
    var conDeuda = hist.filas.filter(function (x) { return x.saldo > 0.005; });
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Histórico de adeudos</h3>' +
      '<div class="chips noprint"><span class="eyebrow" style="align-self:center">' + conDeuda.length + ' casas con adeudo</span>' +
      '<button class="chip" data-accion="exportarHistorico">Exportar a Excel</button></div></div>' +
      (conDeuda.length ? '<div class="tablewrap"><table class="ledger ledger--matriz"><thead><tr><th>Casa</th><th class="r">Meses anteriores</th>' +
        hist.meses.map(function (per) { return '<th class="r">' + esc(CC.fmt.mesCorto(per)) + '</th>'; }).join('') +
        '<th class="r">Adeudo total</th></tr></thead><tbody>' + conDeuda.map(function (x) {
          return '<tr><td><a class="strong" href="#/unidad/' + esc(x.unidad.id) + '">' + esc(x.unidad.clave) + '</a>' +
            '<div class="muted" style="font-size:11px">' + esc(x.unidad.propietario) + '</div></td>' +
            '<td class="r' + (x.anterior ? '' : ' muted') + '">' + (x.anterior ? esc(CC.fmt.money(x.anterior)) : '—') + '</td>' +
            hist.meses.map(function (per) {
              var v = x.porMes[per] || 0;
              return '<td class="r' + (v ? ' celda-debe' : ' muted') + '">' + (v ? esc(CC.fmt.money(v)) : '·') + '</td>';
            }).join('') + '<td class="r strong">' + esc(CC.fmt.money2(x.saldo)) + '</td></tr>';
        }).join('') + '</tbody><tfoot><tr><td>Total</td><td class="r">' +
        esc(CC.fmt.money(conDeuda.reduce(function (a, x) { return a + x.anterior; }, 0))) + '</td>' +
        hist.meses.map(function (per) {
          return '<td class="r">' + esc(CC.fmt.money(conDeuda.reduce(function (a, x) { return a + (x.porMes[per] || 0); }, 0))) + '</td>';
        }).join('') + '<td class="r">' + esc(CC.fmt.money2(conDeuda.reduce(function (a, x) { return a + x.saldo; }, 0))) + '</td></tr></tfoot></table></div>'
        : '<div class="empty"><strong>Sin adeudos</strong></div>') + '</div>');

    out.push('<p class="muted cierre__pie" style="font-size:11.5px">Documento generado por Cuota Clara el ' +
      esc(CC.fmt.fecha(CC.per.hoyISO())) + '.' + (cond.recargoModo === 'tramos' ? ' Los recargos se cargan solos según el día de pago.'
        : ' Los importes de recargo son estimados y no se han cargado a las casas.') + '</p>');

    return out.join('');
  },

  montar: function (raiz, ctx) {
    CC.Informes.conectar(raiz);
    CC.Historico.conectarCuentas(raiz);
    raiz.querySelectorAll('[data-cat][data-per]').forEach(function (td) {
      td.onclick = function () { detalleCategoria(td.getAttribute('data-cat'), td.getAttribute('data-per')); };
    });
  },

  imprimir: function (ctx) {
    CC.Vista.pantalla((CC.Store.condominio().nombre || 'Condominio').trim() + ' - Cierre del mes ' + CC.fmt.periodo(ctx.periodo));
  },
  pdfBancos: function (ctx) {
    CC.Vista.documento(CC.Comprobantes.resumenBancario(CC.Store.cuentas().map(function (c) { return c.id; }), ctx.periodo));
  },

  exportarAnual: function (ctx) {
    var ea = CC.Model.egresosDelAnio(ctx.periodo.slice(0, 4));
    CC.ui.descargarCSV('Egresos ' + ea.anio + ' por categoria', ['Categoría', 'Tipo'].concat(ea.meses.map(CC.fmt.periodo), ['Acumulado']),
      ea.filas.map(function (f) {
        return [f.categoria, f.grupo].concat(ea.meses.map(function (per) { return f.porMes[per] || 0; }), [f.total]);
      }).concat([['Total', ''].concat(ea.meses.map(function (per) { return ea.porMes[per]; }), [ea.total])]));
  },

  exportarHistorico: function (ctx) {
    var h = CC.Model.historicoAdeudos(ctx.periodo, 12);
    CC.ui.descargarCSV('Historico de adeudos ' + CC.fmt.periodo(ctx.periodo), ['Casa', 'Propietario', 'Teléfono', 'Meses anteriores'].concat(h.meses.map(CC.fmt.periodo), ['Adeudo total']),
      h.filas.filter(function (x) { return x.saldo > 0.005; }).map(function (x) {
        return [x.unidad.clave, x.unidad.propietario, x.unidad.telefono || '', x.anterior].concat(h.meses.map(function (per) { return x.porMes[per] || 0; }), [x.saldo]);
      }));
  },

  /** Resumen en texto plano: lo que el administrador pega en el grupo del condominio. */
  copiarResumen: function (ctx) {
    var p = ctx.periodo;
    var r = CC.Model.resumen(p);
    var cond = CC.Store.condominio();
    var fondo = CC.Model.fondoReserva(p);

    var m2 = CC.fmt.money2, x = CC.Model.resultadosCompletos(p, p, null), l = [];
    l.push('INFORME DE ' + CC.fmt.periodo(p).toUpperCase() + ' — ' + (cond.nombre || 'Condominio'));
    l.push('');
    l.push('Saldo inicial: ' + m2(x.financiero.inicial));
    l.push('');
    l.push('Ingresos');
    x.ingresos.forEach(function (f) { l.push('  ' + f.concepto + ': ' + m2(f.total)); });
    l.push('  Total de ingresos: ' + m2(x.totalIngresos));
    l.push('');
    l.push('Egresos');
    x.fijos.concat(x.variables, x.otros).forEach(function (f) { l.push('  ' + f.concepto + ': ' + m2(f.total)); });
    l.push('  Total de egresos: ' + m2(x.totalEgresos));
    if (r.egresosPendientes > 0) l.push('  (por pagar: ' + m2(r.egresosPendientes) + ')');
    l.push('');
    l.push('Flujo: ' + m2(x.financiero.flujo));
    l.push('Saldo final: ' + m2(x.financiero.final));
    x.bancos.forEach(function (b) { l.push('  ' + b.nombre + ': ' + m2(b.final)); });
    if (!CC.Model.esHistorico(p) && Number(cond.fondoReservaPct)) l.push('  Fondo de reserva incluido: ' + m2(fondo));
    l.push('');
    l.push('Cartera vencida: ' + m2(r.carteraVencida) +
      ' en ' + r.morosos + ' de ' + r.unidades + ' casas.');
    l.push('');
    l.push('El detalle por casa está disponible con la administración.');

    CC.ui.copiar(l.join('\n'), 'Resumen del mes copiado');
  }
};
