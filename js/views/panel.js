/* views/panel.js — la primera pantalla: como va el mes en un vistazo. */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

/** La casa de "Pruébalo en vivo": la de prueba del perfil o, en el demo para
    enseñar, la que más debe (su aviso le llega a quien prueba, ver js/demo.js). */
function casaDeMuestra(periodo) {
  var prueba = CC.Store.unidades().filter(function (u) { return u.prueba; })[0];
  if (prueba) return CC.Store.estado().meta.semilla ? prueba : null;
  if (!(CC.Demo && CC.Demo.activo()) || !CC.Store.estado().meta.semilla) return null;
  var mayor = CC.Model.padron(periodo)
    .filter(function (x) { return x.situacion.saldo > 0.005; })
    .sort(function (a, b) { return b.situacion.saldo - a.situacion.saldo; })[0];
  return mayor ? mayor.unidad : null;
}

function graficasPanel(p) {
  var esc = CC.ui.esc, G = CC.Graficas;
  var caja = function (t, c, sub) {
    return '<div class="panelbox"><div class="panelbox__head"><h3>' + esc(t) + '</h3>' + (sub ? '<span class="muted" style="font-size:12px">' + esc(sub) + '</span>' : '') +
      '</div><div class="panelbox__body">' + c + '</div></div>';
  };
  var meses = [], ing = [], egr = [], sal = [];
  for (var per = CC.per.suma(p, -11); per <= p; per = CC.per.suma(per, 1)) {
    var r = CC.Model.resultadosMes(per, null);
    meses.push(per); ing.push(r.totalIngresos); egr.push(r.totalEgresos); sal.push(r.financiero.final);
  }
  while (meses.length > 1 && !ing[0] && !egr[0]) { meses.shift(); ing.shift(); egr.shift(); sal.shift(); }
  var anio = CC.Model.resultadosCompletos(p.slice(0, 4) + '-01', p, null);
  var egresosAnio = anio.fijos.concat(anio.variables, anio.otros).map(function (x) { return { nombre: x.concepto, valor: x.total }; });
  var casas = CC.Store.unidades(), alCorriente = casas.filter(function (u) { return CC.Model.situacion(u.id, p).saldo <= 0.005; }).length;
  var rango = meses.length > 1 ? CC.Graficas.etiquetaMes(meses[0]) + ' a ' + CC.Graficas.etiquetaMes(meses[meses.length - 1]) : '';
  return '<div class="section"><div class="section__head"><h2>Gráficas</h2><a class="btn btn--sm btn--ghost" href="#/informes/anual">Ver reportes</a></div>' +
    '<div class="viz-root viz-graficas" style="margin-top:0">' +
    caja('Ingresos contra egresos', G.barrasMes(meses, [{ nombre: 'Ingresos', valores: ing, color: '--viz-1' }, { nombre: 'Egresos', valores: egr, color: '--viz-2' }]), rango) +
    caja('Saldo final de cada mes', G.linea(meses, sal, { nombre: 'Saldo final' }), rango) +
    caja('Egresos por concepto ' + p.slice(0, 4), G.ranking(egresosAnio, { color: '--viz-2' }), CC.fmt.money2(anio.totalEgresos)) +
    caja('Ingresos por concepto ' + p.slice(0, 4), G.ranking(anio.ingresos.map(function (x) { return { nombre: x.concepto, valor: x.total }; }), { color: '--viz-1' }), CC.fmt.money2(anio.totalIngresos)) +
    caja('Gastos fijos, variables y otros en ' + p.slice(0, 4), G.segmentos([
      { nombre: 'Gastos fijos', valor: anio.totalFijos, color: '--viz-1' }, { nombre: 'Gastos variables', valor: anio.totalVariables, color: '--viz-2' },
      { nombre: 'Otros gastos', valor: anio.totalOtros, color: '--viz-3' }])) +
    caja('Casas al corriente', G.medidor(alCorriente, casas.length, 'Sin adeudo') + G.medidor(casas.length - alCorriente, casas.length, 'Con adeudo')) +
    '</div></div>';
}

CC.vistas.panel = {
  titulo: 'Panel',
  sub: function (ctx) {
    return CC.Store.condominio().nombre + ' · ' + CC.fmt.periodo(ctx.periodo);
  },

  acciones: function () {
    return [
      { texto: 'Registrar pago', icono: 'mas', clase: 'btn', accion: 'pago' },
      { texto: 'Registrar egreso', icono: 'gastos', clase: 'btn btn--ghost', accion: 'gasto' }
    ];
  },

  avisar: function (ctx) { CC.vistas.adeudos.avisarTodos(ctx); },
  arqueo: function (ctx) { CC.vistas.caja.arqueo(ctx); },

  render: function (ctx) {
    var p = ctx.periodo;
    var r = CC.Model.resumen(p);
    // meses de antes de empezar: lo del estado de resultados, para que el Panel diga lo mismo que Reportes
    var hm = CC.Model.esHistorico(p) ? CC.Model.resultadosMes(p, null) : null;
    var caja = CC.Model.caja(p);
    var fondo = CC.Model.fondoReserva(p);
    var esc = CC.ui.esc;
    var out = [];

    /* --- Aviso de datos de ejemplo --- */
    if (CC.Store.esDemo()) {
      out.push(
        '<div class="note note--demo">' +
        '<div><strong>Estos son datos de ejemplo.</strong> ' + CC.Store.unidades().length +
        ' casas con vecinos e importes inventados, para que veas la aplicación trabajando. En cuanto captures tu primer dato real desaparece este aviso, ' +
        'o puedes vaciarlo todo desde <a href="#/ajustes">Ajustes</a>.</div>' +
        '</div>');
    }

    /* --- Mientras falte dar de alta el condominio --- */
    var faltan = CC.vistas.inicio ? CC.vistas.inicio.pendientes() : 0;
    if (faltan && !CC.Store.esDemo()) {
      out.push('<div class="cta cta--inicio"><div class="cta__txt"><strong>' + (faltan === 1 ? 'Falta 1 paso' : 'Faltan ' + faltan + ' pasos') +
        ' para terminar de dar de alta el condominio.</strong> Las casas, la cuota, lo que debía cada quien y los usuarios.</div>' +
        '<a class="btn" href="#/inicio">' + CC.ui.icono('inicio', 'i--sm') + ' Seguir con Primeros pasos</a></div>');
    }

    /* --- Lo de todos los días, a un clic --- */
    out.push('<div class="atajos" role="navigation" aria-label="Lo de todos los días">' + [
      ['pago', 'mas', 'Registrar un pago', 'Alguien pagó su cuota'],
      ['gasto', 'gastos', 'Registrar un egreso', 'Un pago del condominio, con su comprobante'],
      ['#/adeudos', 'wa', 'Avisar a quien debe', 'Por WhatsApp o correo'],
      ['#/unidades', 'unidades', 'Buscar una casa', 'Su estado de cuenta y su historial'],
      ['#/caja', 'caja', 'Banco y caja chica', 'Lo que hay en cada cuenta y los traspasos'],
      ['#/folios', 'folios', 'Revisar folios', 'Que no falte ninguno; quién hizo qué']
    ].map(function (a) {
      var dentro = CC.ui.icono(a[1]) + '<span><strong>' + esc(a[2]) + '</strong><small>' + esc(a[3]) + '</small></span>';
      return a[0].charAt(0) === '#'
        ? '<a class="atajo" href="' + a[0] + '">' + dentro + '</a>'
        : '<button type="button" class="atajo" data-accion="' + a[0] + '">' + dentro + '</button>';
    }).join('') + '</div>');

    /* --- Casa de prueba: el aviso llega a un WhatsApp de verdad --- */
    var prueba = casaDeMuestra(p);
    if (prueba) {
      var sp = CC.Model.situacion(prueba.id, p);
      var demo = CC.Demo && CC.Demo.activo(), miNum = demo && CC.Demo.numero();
      var tel = demo ? (miNum || '0') : CC.Comprobantes.telWa(prueba.telefono);
      var texto = CC.Model.avisoAdeudo(prueba.id, p);
      out.push('<div class="prueba">' +
        '<div class="prueba__txt"><span class="prueba__eyebrow">Pruébalo en vivo</span>' +
        '<strong>Casa ' + esc(prueba.clave) + ' · ' + esc(prueba.inquilino || prueba.propietario) + '</strong>' +
        '<span>Debe ' + esc(CC.fmt.money2(sp.saldo)) +
        (sp.desde ? ' desde ' + esc(CC.fmt.periodo(sp.desde).toLowerCase()) : '') +
        (demo
          ? '. Manda el aviso y te llega a tu WhatsApp<span data-demotiene' + (miNum ? '' : ' hidden') + '> (<b class="num" data-demonum>' +
            esc(miNum ? CC.Demo.formato(miNum) : '') + '</b> · <button type="button" class="linkbtn" data-demonumero="1">cambiar</button>)</span>.'
          : '. Manda el aviso y llega al WhatsApp <b class="num">' + esc(prueba.telefono) + '</b>.') +
        '</span></div>' +
        '<div class="prueba__acc">' +
        (tel ? '<a class="btn" target="_blank" rel="noopener" data-avisoprueba="1" href="https://wa.me/' + esc(tel) +
          '?text=' + encodeURIComponent(texto) + '">' + CC.ui.icono('wa', 'i--sm') +
          (demo ? ' Enviar el aviso a mi WhatsApp' : ' Enviar aviso por WhatsApp') + '</a>' : '') +
        '<a class="btn btn--ghost" href="#/unidad/' + esc(prueba.id) + '">Ver la casa</a>' +
        '</div></div>');
    }

    /* --- Lo que toca hacer hoy --- */
    var porAvisar = CC.Model.porAvisar(p);
    if (porAvisar.length) {
      out.push('<div class="cta">' +
        '<div class="cta__txt"><strong>Toca avisar a ' + porAvisar.length + (porAvisar.length === 1 ? ' casa' : ' casas') +
        ' que no han pagado.</strong> Los mensajes ya están escritos con el saldo de cada una.</div>' +
        '<button class="btn" data-accion="avisar">' + CC.ui.icono('wa', 'i--sm') + ' Enviar avisos</button>' +
        '</div>');
    }

    /* --- Cifras del mes --- */
    out.push(CC.ui.stats([
      {
        lab: 'Banco y caja chica',
        val: CC.fmt.money(caja),
        tono: caja < 0 ? 'crit' : null,
        nota: '<span>Banco ' + esc(CC.fmt.money(CC.Model.saldoCuenta('banco'))) + ' · caja chica ' +
          esc(CC.fmt.money(CC.Model.saldoCuenta('caja'))) + '</span>'
      },
      hm ? { lab: 'Ingresos del mes', val: CC.fmt.money(hm.totalIngresos), tono: 'good', nota: '<span>según el estado de resultados</span>' } : {
        lab: 'Cobrado del mes',
        val: CC.fmt.money(r.cobrado),
        tono: r.cobranzaPct >= 0.9 ? 'good' : r.cobranzaPct >= 0.6 ? 'warn' : 'crit',
        nota: '<span>' + esc(CC.fmt.pct(r.cobranzaPct)) + ' de ' + esc(CC.fmt.money(r.esperado)) + ' esperados</span>'
      },
      {
        lab: 'Por cobrar del mes',
        val: CC.fmt.money(r.porCobrar),
        tono: r.porCobrar > 0 ? 'warn' : 'good',
        nota: '<span>' + r.morosos + ' de ' + r.unidades + ' casas con saldo</span>'
      },
      hm ? { lab: 'Resultado del mes', val: CC.fmt.moneySigno(hm.financiero.flujo), tono: hm.financiero.flujo >= 0 ? 'good' : 'crit',
        nota: '<span>Ingresos menos egresos</span>' } : {
        lab: 'Resultado del mes',
        val: CC.fmt.moneySigno(r.resultado),
        tono: r.resultado >= 0 ? 'good' : 'crit',
        nota: '<span>Cobrado menos egresos pagados</span>'
      }
    ]));

    out.push(CC.HistorialPagos.avisoPanel(p));

    /* --- Cobranza pendiente y egresos del mes --- */
    var pendientes = CC.Model.padron(p)
      .filter(function (x) { return x.situacion.saldo > 0.005; })
      .sort(function (a, b) { return b.situacion.saldo - a.situacion.saldo; });

    var filasPend = pendientes.slice(0, 6).map(function (x) {
      var s = x.situacion;
      var clase = s.estado === 'moroso' ? 'row--crit' : s.estado === 'vencido' ? 'row--warn' : '';
      return '<tr class="' + clase + ' fila-clic" data-casa="' + esc(x.unidad.id) + '" title="Ver la casa">' +
        '<td><a href="#/unidad/' + esc(x.unidad.id) + '" class="strong">' + esc(x.unidad.clave) + '</a>' +
        '<div class="muted" style="font-size:11px">' + esc(x.unidad.inquilino || x.unidad.propietario) + '</div></td>' +
        '<td class="c">' + CC.ui.pill(s.estado) + '</td>' +
        '<td class="r strong">' + esc(CC.fmt.money2(s.saldo)) + '</td>' +
        '<td class="r noprint">' + (CC.Comprobantes.telWa(x.unidad.telefono)
          ? '<button class="btn btn--sm btn--soft" data-avisar="' + esc(x.unidad.id) + '" title="Avisar por WhatsApp">' +
            CC.ui.icono('wa', 'i--sm') + '</button>'
          : '') + '</td>' +
        '</tr>';
    }).join('');

    var cobranza =
      '<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Casas con adeudo</h3>' +
      '<a class="btn btn--sm btn--soft" href="#/cobranza">Ver cobranza</a></div>' +
      (pendientes.length
        ? '<div class="tablewrap"><table class="ledger">' +
          '<thead><tr><th>Casa</th><th class="c">Estado</th><th class="r">Saldo</th><th class="noprint"></th></tr></thead>' +
          '<tbody>' + filasPend + '</tbody>' +
          (pendientes.length > 6
            ? '<tfoot><tr><td colspan="2">y ' + (pendientes.length - 6) + ' casas más</td>' +
              '<td class="r">' + esc(CC.fmt.money(pendientes.slice(6).reduce(function (a, x) { return a + x.situacion.saldo; }, 0))) + '</td><td></td></tr></tfoot>'
            : '') +
          '</table></div>'
        : '<div class="empty"><strong>Sin adeudos</strong><p>Todas las casas están al corriente en este periodo.</p></div>') +
      '</div>';

    var cats = hm ? hm.fijos.concat(hm.variables, hm.otros).map(function (x) { return { categoria: x.concepto, monto: x.total, presupuesto: 0 }; })
      .sort(function (a, b) { return b.monto - a.monto; }) : CC.Model.porCategoria(p);
    var egresos =
      '<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Egresos por categoría</h3>' +
      '<a class="btn btn--sm btn--soft" href="#/gastos">Ver egresos</a></div>' +
      '<div class="panelbox__body">' +
      (cats.length
        ? CC.ui.barras(cats.slice(0, 7).map(function (c) {
            return {
              lab: c.categoria,
              val: CC.fmt.money(c.monto),
              frac: c.monto,
              tono: c.presupuesto > 0 && c.monto > c.presupuesto * 1.05 ? 'crit' : null
            };
          })) +
          '<p class="muted" style="font-size:11.5px;margin-top:12px">' +
          'Total de egresos del mes: <span class="num">' + esc(CC.fmt.money(hm ? hm.totalEgresos : r.egresos)) + '</span>' +
          (r.egresosPendientes > 0
            ? ' · <span style="color:var(--warn)">' + esc(CC.fmt.money(r.egresosPendientes)) + ' sin pagar todavía</span>'
            : '') +
          '</p>'
        : '<div class="empty"><strong>Sin gastos registrados</strong><p>Todavía no hay egresos capturados en este periodo.</p></div>') +
      '</div></div>';

    out.push('<div class="split">' + cobranza + egresos + '</div>');

    /* --- Caseta: quién entró hoy y quién viene --- */
    if (CC.Store.condominio().registroVisitas) {
      var hoyV = CC.per.hoyISO();
      var entraron = CC.Model.visitasDel(hoyV).filter(function (v) { return v.estado !== 'esperada'; }).length;
      var dentroV = CC.Model.visitasDentro();
      var esperadasV = CC.Model.visitasEsperadas().filter(function (v) { return v.fecha === hoyV; });
      out.push('<div class="panelbox">' +
        '<div class="panelbox__head"><h3>En la caseta hoy</h3>' +
        '<a class="btn btn--sm btn--soft" href="#/visitas">Ver visitas</a></div>' +
        '<div class="panelbox__body" style="display:flex;flex-wrap:wrap;gap:8px 22px;font-size:13px">' +
        '<span><b class="num">' + entraron + '</b> entradas</span>' +
        '<span><b class="num">' + dentroV.length + '</b> dentro ahora</span>' +
        '<span><b class="num">' + esperadasV.length + '</b> avisadas por los vecinos</span>' +
        '</div></div>');
    }

    /* --- Canchas: lo apartado hoy --- */
    var areas = CC.Store.amenidades();
    if (areas.length) {
      var hoyISO = CC.per.hoyISO();
      var deHoy = CC.Model.reservasDel(hoyISO);
      var totalHoras = areas.reduce(function (t, a) { return t + CC.Model.horasDe(a).length; }, 0);
      out.push('<div class="panelbox">' +
        '<div class="panelbox__head"><h3>Hoy en ' + esc(areas.length > 1 ? 'las áreas comunes' : areas[0].nombre.toLowerCase()) + '</h3>' +
        '<a class="btn btn--sm btn--soft" href="#/reservas">Apartar</a></div>' +
        (deHoy.length
          ? '<ul class="reslista">' + deHoy.slice(0, 6).map(function (r) {
              var u = CC.Store.unidad(r.unidadId) || {}, a = CC.Store.amenidad(r.amenidadId) || {};
              return '<li><span><b class="mono">' + esc(r.hora) + '</b> · ' + esc(a.nombre) + '</span>' +
                '<span>Casa ' + esc(u.clave) + '</span></li>';
            }).join('') + '</ul>' +
            '<p class="muted" style="font-size:11.5px;padding:8px 16px 12px">' + deHoy.length + ' de ' + totalHoras +
            ' horas apartadas' + (deHoy.length > 6 ? ' · y ' + (deHoy.length - 6) + ' más' : '') + '</p>'
          : '<div class="empty"><strong>Las canchas están libres hoy</strong><p>Apártalas desde Reservas.</p></div>') +
        '</div>');
    }


    /* --- Ultimos avisos --- */
    var avisos = CC.Store.avisos().slice(0, 2);
    if (avisos.length) {
      out.push(
        '<div class="section">' +
        '<div class="section__head"><h2>Avisos recientes</h2>' +
        '<a class="btn btn--sm btn--ghost" href="#/avisos">Todos los avisos</a></div>' +
        '<div class="avisos">' + avisos.map(function (a) {
          return '<article class="aviso aviso--' + esc(a.prioridad) + '">' +
            '<div class="aviso__body">' +
            '<h4>' + esc(a.titulo) + '</h4>' +
            '<p>' + esc(a.cuerpo) + '</p>' +
            '<div class="aviso__meta"><span>' + esc(CC.fmt.fecha(a.fecha)) + '</span></div>' +
            '</div></article>';
        }).join('') + '</div></div>');
    }

    /* --- Gráficas (Mallorca, 21-dic-2026: "diferentes gráficas en el panel, abajo") ---
       Doce meses hasta el periodo: de CondoVive los de antes de empezar, de aquí los demás. */
    out.push(graficasPanel(p));

    return out.join('');
  },

  montar: function (raiz, ctx) {
    raiz.querySelectorAll('[data-avisar]').forEach(function (b) {
      b.onclick = function () { CC.vistas.adeudos.avisarUna(b.getAttribute('data-avisar'), ctx.periodo); };
    });
    var a = raiz.querySelector('[data-avisoprueba]');
    var prueba = casaDeMuestra(ctx.periodo);
    if (a && prueba) a.addEventListener('click', function () {
      var s = CC.Model.situacion(prueba.id, ctx.periodo);
      // después del clic, para que el enlace alcance a abrir WhatsApp
      setTimeout(function () {
        CC.Store.registrarAvisoAdeudo({
          unidadId: prueba.id, canal: 'whatsapp',
          saldo: Math.round(s.saldo * 100) / 100, meses: s.mesesVencidos
        });
        CC.ui.toast('Aviso anotado en el historial de la casa ' + prueba.clave, 'good');
      }, 0);
    });
  }
};
