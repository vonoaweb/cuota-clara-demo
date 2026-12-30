/* views/cheques.js — todos los cheques: girados, pagados y cancelados.
 *
 * Mallorca, 22-dic-2026: "en egresos hay uno, cheques de egresos, está en CondoVive". Cada
 * cheque es un egreso (js/cheques.js); aquí se ven todos juntos, también los del sistema anterior.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

(function () {
  'use strict';
  var filtro = 'todos', busca = '';
  var ESTADOS = { girado: ['Girado', 'pill--warn'], pagado: ['Pagado', 'pill--good'], cancelado: ['Cancelado', 'pill--mute'] };

  function lista() { return CC.Cheques.lista(); }
  var suma = function (l) { return Math.round(l.reduce(function (a, x) { return a + x.monto; }, 0) * 100) / 100; };
  var texto = function (c) { return [c.numero, c.quien, c.concepto, c.categoria, CC.fmt.fechaCorta(c.fecha), c.monto, ESTADOS[c.estado][0]].join(' '); };
  function visibles() { return lista().filter(function (c) { return filtro === 'todos' || c.estado === filtro; }); }

  CC.vistas.cheques = {
    titulo: 'Cheques',
    sinPeriodo: true,
    sub: function () {
      var l = lista().filter(function (c) { return c.estado === 'girado'; });
      return l.length + (l.length === 1 ? ' cheque girado sin cobrar por ' : ' cheques girados sin cobrar por ') + CC.fmt.money2(suma(l));
    },
    acciones: function () {
      return [{ texto: 'Registrar cheque', icono: 'mas', clase: 'btn', accion: 'nuevo' }, { texto: 'Bajar a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'exportar' }];
    },
    render: function () {
      var esc = CC.ui.esc, m2 = CC.fmt.money2, todos = lista(), l = visibles();
      var cuantos = function (e) { return todos.filter(function (c) { return e === 'todos' || c.estado === e; }).length; };
      return '<p class="field__hint" style="margin-bottom:12px">El cheque cuenta como egreso y baja el saldo final desde que se gira. <strong>Girado</strong> es que el banco todavía no lo paga; <strong>Pagado</strong>, que ya lo cobraron. ' +
        'Cambiar el estado no mueve el saldo.</p>' +
        '<div class="section__head noprint" style="align-items:center;gap:10px;flex-wrap:wrap"><div class="chips">' +
        [['todos', 'Todos'], ['girado', 'Girados'], ['pagado', 'Pagados'], ['cancelado', 'Cancelados']].map(function (f) {
          return '<button type="button" class="chip' + (filtro === f[0] ? ' is-on' : '') + '" data-chfil="' + f[0] + '">' + f[1] + ' (' + cuantos(f[0]) + ')</button>';
        }).join('') + '</div>' + CC.ui.cajaBuscar('qCheq', busca, 'Buscar número, proveedor o concepto…', 'search--sm') + '</div>' +
        '<div class="panelbox">' + (l.length ? '<div class="tablewrap"><table class="ledger" id="tablaCheq"><thead><tr><th>Fecha</th><th>Cheque</th><th>A nombre de</th><th>Concepto</th><th>Cuenta</th><th class="r">Monto</th><th class="c">Estado</th><th class="noprint"></th></tr></thead><tbody>' +
          l.map(function (c) {
            var e = ESTADOS[c.estado], cta = CC.Store.cuenta(c.cuenta);
            return '<tr data-chbusca="' + esc(texto(c)) + '" class="' + (c.estado === 'cancelado' ? 'row--cancelado' : '') + '"><td class="mono" style="font-size:12.5px">' + esc(CC.fmt.fechaCorta(c.fecha)) + '</td><td class="mono">' + esc(c.numero || '—') + '</td>' +
              '<td>' + esc(c.quien || '—') + '</td><td><div class="cellstack"><span>' + esc(c.concepto) + '</span>' + (c.categoria ? '<small>' + esc(c.categoria) + '</small>' : '') + '</div></td><td>' + esc(cta ? cta.nombre : 'Banco') + '</td>' +
              '<td class="r strong">' + esc(m2(c.monto)) + '</td><td class="c"><span class="pill ' + e[1] + '">' + (c.porPagar ? 'Por pagar' : e[0]) + '</span>' + (c.pagado ? '<br><small class="muted">' + esc(CC.fmt.fechaCorta(c.pagado)) + '</small>' : '') + '</td>' +
              '<td class="r noprint" style="white-space:nowrap">' + (c.tipo === 'egreso' && c.estado === 'girado' && !c.porPagar ? '<button type="button" class="btn btn--sm btn--soft" data-chcob="' + esc(c.id) + '">Marcar pagado</button> ' : '') +
                (c.tipo === 'egreso' && c.estado === 'pagado' ? '<button type="button" class="btn btn--sm btn--ghost" data-chcan="' + esc(c.id) + '">Regresar a girado</button> ' : '') +
                (c.id ? '<button type="button" class="enlace" data-chrec="' + esc(c.tipo + '|' + c.id) + '">Recibo</button>' : '') +
                (c.id && c.estado !== 'cancelado' ? ' &nbsp;<button type="button" class="enlace" data-recedit="' + esc(c.tipo + '|' + c.id) + '">Editar</button> &nbsp;<button type="button" class="enlace enlace--crit" data-recdel="' + esc(c.tipo + '|' + c.id) + '">Eliminar</button>' : '') + '</td></tr>';
          }).join('') + '</tbody><tfoot><tr><td colspan="5">' + l.length + (l.length === 1 ? ' cheque' : ' cheques') + '</td><td class="r">' + esc(m2(suma(l.filter(function (c) { return c.estado !== 'cancelado'; })))) + '</td><td></td><td class="noprint"></td></tr></tfoot></table></div>'
          : '<div class="empty"><strong>' + (todos.length ? 'No hay cheques en este estado' : 'Todavía no hay cheques') + '</strong><p>Al girar un cheque regístralo aquí, o en Egresos con forma de pago «Cheque».</p></div>') + '</div>';
    },
    montar: function (raiz) {
      raiz.querySelectorAll('[data-chfil]').forEach(function (b) { b.onclick = function () { filtro = b.getAttribute('data-chfil'); CC.redibujar(); }; });
      CC.Corregir.conectar(raiz);
      raiz.querySelectorAll('[data-chcob]').forEach(function (b) { b.onclick = function () { CC.Cheques.pagar(b.getAttribute('data-chcob')); }; });
      raiz.querySelectorAll('[data-chcan]').forEach(function (b) { b.onclick = function () { CC.Cheques.girar(b.getAttribute('data-chcan')); }; });
      raiz.querySelectorAll('[data-chrec]').forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-chrec').split('|'); CC.Vista.recibo(p[0], p[1]); }; });
      var filtrar = function (txt) {
        busca = txt;
        raiz.querySelectorAll('[data-chbusca]').forEach(function (tr) { tr.hidden = !CC.ui.coincide(tr.getAttribute('data-chbusca'), txt); });
      };
      CC.ui.conectarBuscar(raiz, 'qCheq', filtrar);
      if (busca) filtrar(busca);
    },
    nuevo: function () { CC.vistas.gastos.cheque(); },
    exportar: function () {
      var t = function (v, e) { return { v: v || '', t: 's', e: e || 'normal-txt' }; }, d = function (v, e) { return { v: v, t: 'n', e: (e || 'normal') + '-din' }; };
      var l = visibles().filter(function (c) { return CC.ui.coincide(texto(c), busca); }), cond = (CC.Store.condominio().nombre || 'Condominio').trim();
      var filas = [[t(cond.toUpperCase(), 'cond')], [t('Cheques' + (filtro === 'todos' ? '' : ' · ' + ESTADOS[filtro][0].toLowerCase()), 'titulo')], []];
      filas.push(['Fecha', 'Cheque', 'A nombre de', 'Concepto', 'Categoría', 'Cuenta', 'Estado', 'Pagado el', 'Monto'].map(function (x) { return t(x, 'hdr-txt'); }));
      l.forEach(function (c) {
        var cta = CC.Store.cuenta(c.cuenta);
        filas.push([t(CC.fmt.fechaCorta(c.fecha)), t(c.numero), t(c.quien), t(c.concepto), t(c.categoria), t(cta ? cta.nombre : 'Banco'), t(ESTADOS[c.estado][0]), t(c.pagado ? CC.fmt.fechaCorta(c.pagado) : ''), d(c.monto)]);
      });
      var tot = l.filter(function (c) { return c.estado !== 'cancelado'; });
      filas.push([t('', 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), t('Total (' + tot.length + (tot.length === 1 ? ' cheque)' : ' cheques)'), 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), d(suma(tot), 'tot')]);
      CC.Xlsx.descargar(cond + ' - Cheques', { filas: filas, anchos: [12, 12, 34, 48, 26, 18, 16, 13, 16], unir: ['A1:I1', 'A2:I2'], hoja: 'Cheques', horizontal: true });
    }
  };
})();
