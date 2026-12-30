/* cheques.js — los cheques: cada uno es un egreso con forma de pago «Cheque» y un estado, girado o pagado.
 *
 * Mallorca, 22-dic-2026: "que se pueda ser girado o pagado, y que lo acepte el saldo final, porque sí sería un
 * movimiento". Hasta la 1.1.17 un cheque sin cobrar se restaba aparte. Desde la 1.1.18 cuenta como egreso el
 * día en que se gira; que el banco ya lo haya pagado es solo informativo y no vuelve a mover el saldo.
 */
window.CC = window.CC || {};

CC.Cheques = (function () {
  'use strict';

  /** Todos: los capturados aquí, los cancelados y los egresos del sistema anterior que se pagaron con cheque. */
  function lista() {
    var S = CC.Store, l = [], mv = S.movimientosCondoVive && S.movimientosCondoVive();
    S.gastos().forEach(function (g) {
      if (g.metodo !== 'Cheque') return;
      l.push({ tipo: 'egreso', id: g.id, fecha: g.fecha, numero: g.referencia || '', quien: g.proveedor || '', concepto: g.concepto || '', categoria: g.categoria || '', cuenta: g.cuenta || 'banco',
        monto: Number(g.monto) || 0, porPagar: g.estado === 'pendiente',
        estado: g.estado === 'cancelado' ? 'cancelado' : g.estado === 'pendiente' || g.chequeEstado === 'girado' ? 'girado' : 'pagado',
        pagado: g.estado === 'pagado' && g.chequeEstado !== 'girado' ? g.chequeCobrado || g.fechaPago || g.fecha : '' });
    });
    (S.chequesCancelados ? S.chequesCancelados() : []).forEach(function (c) {
      l.push({ tipo: '', id: '', fecha: c.fecha, numero: c.numero || '', quien: c.beneficiario || '', concepto: c.concepto || '', categoria: c.categoria || '', cuenta: c.cuenta || 'banco', monto: Number(c.monto) || 0, estado: 'cancelado', pagado: '' });
    });
    ((mv && mv.egresos) || []).forEach(function (x, i) {
      if (!/cheque/i.test(x.forma || '')) return;
      l.push({ tipo: 'hist', id: 'egr-' + i, fecha: x.fecha, numero: '', quien: x.proveedor || '', concepto: x.concepto || '', categoria: x.categoria || '', cuenta: x.cuenta || 'banco', monto: Number(x.monto) || 0, estado: 'pagado', pagado: x.fecha });
    });
    return l.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
  }

  /** Los que van en la parte informativa de un reporte: los girados que al terminar seguían sin cobrar y los pagados de ese periodo. */
  function delPeriodo(desde, hasta, cuentaId) {
    return lista().filter(function (c) {
      if (c.estado === 'cancelado' || c.porPagar || c.fecha > hasta || (cuentaId && c.cuenta !== cuentaId)) return false;
      return c.fecha >= desde || !c.pagado || c.pagado > hasta;
    }).map(function (c) { return Object.assign({}, c, { sinCobrar: !c.pagado || c.pagado > hasta }); }).reverse();
  }

  function intenta(fn) { try { fn(); return true; } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo guardar', 'crit'); return false; } }

  /** El banco ya lo pagó: solo cambia su estado y la fecha en que lo cobraron. */
  function pagar(id) {
    var esc = CC.ui.esc, g = CC.Store.gasto(id), hoy = CC.per.hoyISO();
    if (!g) return;
    CC.ui.modal('Marcar cheque como pagado',
      '<p class="field__hint" style="margin-bottom:12px">' + esc((g.referencia ? 'Cheque ' + g.referencia + ' · ' : '') + g.concepto + ' · ' + CC.fmt.money2(g.monto)) + '. El saldo no cambia: el egreso ya cuenta desde que se giró.</p>' +
      '<label class="field"><span class="field__lab">Fecha en que lo pagó el banco</span><input class="input" type="date" id="cFecha" value="' + esc(hoy < g.fecha ? g.fecha : hoy) + '"></label>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="cVolver">Regresar</button><button type="button" class="btn" id="cOk">Marcar como pagado</button></div>',
      function (cuerpo) {
        cuerpo.querySelector('#cVolver').onclick = CC.ui.cerrarModal;
        cuerpo.querySelector('#cOk').onclick = function () {
          var f = cuerpo.querySelector('#cFecha').value;
          if (!f || f < g.fecha) { CC.ui.toast('La fecha no puede ser anterior a la del cheque', 'crit'); return; }
          if (intenta(function () { CC.Store.estadoCheque(id, 'pagado', f); })) { CC.ui.cerrarModal(); CC.ui.toast('Cheque marcado como pagado', 'good'); CC.redibujar(); }
        };
      });
  }
  /** Se marcó como pagado por error. */
  function girar(id) {
    if (intenta(function () { CC.Store.estadoCheque(id, 'girado'); })) { CC.ui.toast('El cheque quedó como girado, sin cobrar', 'good'); CC.redibujar(); }
  }

  return { lista: lista, delPeriodo: delPeriodo, pagar: pagar, girar: girar };
})();
