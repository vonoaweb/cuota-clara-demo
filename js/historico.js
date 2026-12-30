/* historico.js — los movimientos de antes de empezar a usar el programa.
 *
 * Fernando, 22-dic-2026: "el botón de Histórico no lleva a ningún lado". Ahora abre el detalle
 * del movimiento, y desde la 1.1.18 también se corrige o se elimina ahí (js/corregir.js).
 *
 * También el "Resumen bancario": la tabla de todas las cuentas y, de cada una, su detalle (saldo inicial,
 * ingresos y egresos por concepto, traspasos, flujo y saldo final), en pantalla, PDF y Excel.
 */
window.CC = window.CC || {};

CC.Historico = (function () {
  'use strict';

  function lista(tipo) {
    var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
    return (mv && (tipo === 'ing' ? mv.ingresos : mv.egresos)) || [];
  }

  /** El botón "Histórico". ref = "egr-12" o "ing-340": tipo y lugar en la lista. */
  function boton(ref) {
    return '<button type="button" class="pill pill--flat pill--mute pill--boton" data-hist="' + CC.ui.esc(ref) + '" title="Ver el detalle de este movimiento">Histórico</button>';
  }

  function conectar(raiz, volver) {
    raiz.querySelectorAll('[data-hist]').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); ver(b.getAttribute('data-hist'), volver); };
    });
  }

  function ver(ref, volver) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2;
    var p = String(ref).split('-'), tipo = p[0], x = lista(tipo)[Number(p[1])];
    if (!x) { CC.ui.toast('No se encontró ese movimiento', 'crit'); return; }
    var per = String(x.fecha).slice(0, 7), ing = tipo === 'ing';
    var u = ing && x.casa ? CC.Store.unidades().filter(function (k) { return String(k.clave) === String(x.casa); })[0] : null;
    var c = CC.Store.cuenta(x.cuenta || 'banco');
    var datos = [['Fecha', CC.fmt.fechaCorta(x.fecha)], ['Folio', x.folio || '—']];
    if (ing) datos.push(['Casa', x.casa ? x.casa + (u && (u.propietario || u.inquilino) ? ' · ' + (u.propietario || u.inquilino) : '') : '—']);
    datos.push(['Concepto', x.concepto || '—']);
    if (!ing) datos.push(['Categoría', x.categoria || '—'], ['Proveedor', x.proveedor || '—']);
    datos.push(['Cuenta', c ? c.nombre : (x.cuenta || 'Banco')], ['Forma de pago', x.forma || '—']);
    if (x.nota) datos.push(['Nota', x.nota]);
    var aj = x.ajuste ? CC.Store.ajustesHistorico().filter(function (a) { return a.id === x.ajuste; })[0] : null;
    if (aj) datos.push(['Corregido', 'Antes: ' + CC.fmt.fechaCorta(aj.antes.fecha) + ' · ' + aj.antes.concepto + ' · ' + m2(aj.antes.monto) + '. Motivo: ' + aj.motivo]);
    var partes = ing ? CC.Model.desglosarIngreso(x.concepto, x.monto) : [];

    CC.ui.modal((ing ? 'Ingreso' : 'Egreso') + ' de ' + CC.fmt.periodo(per),
      '<div class="tablewrap"><table class="ledger histdet"><tbody>' + datos.map(function (d) {
        return '<tr><th scope="row">' + esc(d[0]) + '</th><td>' + esc(d[1]) + '</td></tr>';
      }).join('') +
      (partes.length > 1 ? partes.map(function (k) {
        return '<tr><th scope="row">' + esc(k.concepto) + '</th><td class="num">' + esc(m2(k.monto)) + '</td></tr>';
      }).join('') : '') +
      '</tbody><tfoot><tr><td>Monto</td><td class="num">' + esc(m2(x.monto)) + '</td></tr></tfoot></table></div>' +
      '<p class="field__hint" style="margin-top:10px">Movimiento de antes de empezar con Cuota Clara. Si se corrige o se elimina, los saldos y los reportes se ajustan solos.</p>' +
      '<div class="formactions">' +
      (volver ? '<button type="button" class="btn btn--ghost" id="hVolver">Regresar a la lista</button>' : '') +
      (u ? '<a class="btn btn--ghost" id="hCasa" href="#/unidad/' + esc(u.id) + '">Ver la casa ' + esc(u.clave) + '</a>' : '') +
      (!ing && !volver ? '<button type="button" class="btn btn--ghost" id="hCat">Ver todos los de ' + esc(x.categoria || 'esta categoría') + '</button>' : '') +
      '<button type="button" class="btn btn--ghost" id="hQuitar">Eliminar</button><button type="button" class="btn btn--ghost" id="hEditar">Editar</button>' +
      '<button type="button" class="btn btn--ghost" id="hCerrar">Cerrar</button><button type="button" class="btn" id="hRecibo">Ver recibo</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('hCerrar').onclick = CC.ui.cerrarModal;
        q('hEditar').onclick = function () { CC.Corregir.editar('hist', ref); };
        q('hQuitar').onclick = function () { CC.Corregir.eliminar('hist', ref); };
        q('hRecibo').onclick = function () { CC.Vista.recibo('hist', ref, { volver: function () { ver(ref, volver); } }); };
        if (q('hVolver')) q('hVolver').onclick = volver;
        if (q('hCasa')) q('hCasa').onclick = function () { CC.ui.cerrarModal(); };
        if (q('hCat')) q('hCat').onclick = function () { CC.vistas.gastos.detalle(x.categoria, per); };
      });
  }

  /* ---------- Resumen bancario ----------
   * Mallorca, 22-dic-2026: "nomenclatura que sea profesional para administradores". Los mismos nombres y
   * el mismo orden que el "Resumen bancario" y el "Resumen bancario de cuenta" que ya conocen. */

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function fechaLarga(iso) {
    var p = iso.split('-');
    return p[2] + ' de ' + MESES[Number(p[1]) - 1] + ' de ' + p[0];
  }
  function ultimoDia(per) { var p = per.split('-'); return per + '-' + String(new Date(Number(p[0]), Number(p[1]), 0).getDate()).padStart(2, '0'); }
  function rango(desde, hasta) { return 'Mostrando del ' + fechaLarga(desde + '-01') + ' al ' + fechaLarga(ultimoDia(hasta || desde)); }
  function etiqueta(desde, hasta) { return CC.fmt.periodo(desde) + (hasta && hasta !== desde ? ' a ' + CC.fmt.periodo(hasta) : ''); }
  function tono(n) { return n < -0.005 ? 'var(--crit)' : 'var(--good)'; }
  function saldo(n) {
    return n === null ? '<span class="muted">sin dato</span>' : '<span style="color:' + tono(n) + '">' + CC.ui.esc(CC.fmt.money2(n)) + '</span>';
  }

  /** Todas las cuentas en una tabla: saldo inicial, ingresos bancarios, egresos bancarios, flujo y saldo final. */
  function tablaCuentas(desde, hasta, cuentaId) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2, l = CC.Model.resumenCuentas(desde, hasta, cuentaId || null);
    if (!l.length) return '';
    var sum = function (k) { return l.reduce(function (a, r) { return a + r[k]; }, 0); };
    return '<div class="tablewrap"><table class="ledger resban"><thead><tr><th>Cuenta</th><th class="r">Saldo inicial</th><th class="r">Ingresos bancarios</th>' +
      '<th class="r">Egresos bancarios</th><th class="r">Flujo</th><th class="r">Saldo final</th><th class="noprint"></th></tr></thead><tbody>' +
      l.map(function (r) {
        return '<tr><td class="strong">' + esc(r.nombre) + '</td><td class="r">' + esc(m2(r.inicial)) + '</td>' +
          '<td class="r" style="color:var(--good)">' + esc(m2(r.entradas)) + '</td><td class="r" style="color:var(--crit)">' + esc(m2(r.salidas)) + '</td>' +
          '<td class="r">' + esc(m2(r.flujo)) + '</td><td class="r strong">' + esc(m2(r.final)) + '</td>' +
          '<td class="r noprint"><button type="button" class="enlace" data-rescta="' + esc(r.id + '|' + desde + '|' + (hasta || desde)) + '">Ver detalle</button></td></tr>';
      }).join('') + '</tbody>' +
      (l.length > 1 ? '<tfoot><tr><td>Total</td><td class="r">' + esc(m2(sum('inicial'))) + '</td><td></td><td></td><td></td><td class="r">' + esc(m2(sum('final'))) + '</td><td class="noprint"></td></tr></tfoot>' : '') +
      '</table></div>' + (l[0].aviso ? '<p class="field__hint er2__nota">' + esc(l[0].aviso) + '</p>' : '');
  }
  function conectarCuentas(raiz) {
    raiz.querySelectorAll('[data-rescta]').forEach(function (b) {
      b.onclick = function () { var p = b.getAttribute('data-rescta').split('|'); resumen(p[0], p[1], p[2]); };
    });
  }

  /** El detalle de una cuenta, con los mismos apartados que su documento anterior. */
  function documento(r) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2;
    var tabla = function (tit, filas, etq, total, color) {
      return '<div class="tablewrap rescta__caja"><table class="ledger"><thead><tr><th colspan="2">' + esc(tit) + '</th></tr></thead><tbody>' +
        (filas || []).map(function (f) { return '<tr><td>' + esc(f.concepto) + '</td><td class="r">' + esc(m2(f.total)) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><td>' + esc(etq) + '</td><td class="r" style="color:' + color + '">' + esc(m2(total)) + '</td></tr></tfoot></table></div>';
    };
    var B = 'var(--good)', X = 'var(--crit)';
    return '<div class="rescta"><p class="eyebrow rescta__tit">Resumen bancario de cuenta</p><h3 class="rescta__nom">' + esc(r.nombre) + '</h3>' +
      '<p class="muted rescta__rango">' + esc(rango(r.periodo, r.hasta)) + '</p>' +
      '<p class="rescta__saldo">Saldo inicial: <strong>' + saldo(r.inicial) + '</strong></p>' +
      '<h4>Movimientos financieros</h4><div class="rescta__dos">' +
      tabla('Ingresos', r.ingresos, 'Subtotal', r.totalIngresos, B) + tabla('Egresos', r.egresos, 'Subtotal', r.totalEgresos, X) + '</div>' +
      '<h4>Traspasos</h4><div class="rescta__dos">' +
      tabla('Ingresos desde cuentas', r.traspasosEntran, 'Subtotal', r.totalTraspasosEntran, B) +
      tabla('Egresos hacia cuentas', r.traspasosSalen, 'Subtotal', r.totalTraspasosSalen, X) + '</div>' +
      '<h4>Total</h4><div class="rescta__tres">' +
      tabla('Ingresos bancarios', null, 'Total', r.entradas, B) + tabla('Egresos bancarios', null, 'Total', r.salidas, X) +
      tabla('Flujo', null, 'Total', r.flujo, tono(r.flujo)) + '</div>' +
      '<p class="rescta__saldo">Saldo final: <strong>' + saldo(r.final) + '</strong></p>' +
      (r.aviso ? '<p class="field__hint">' + esc(r.aviso) + '</p>' : '') + '</div>';
  }

  function resumen(cuentaId, desde, hasta) {
    hasta = hasta || desde;
    var esc = CC.ui.esc, r = CC.Model.resumenCuenta(cuentaId, desde, hasta), unMes = desde === hasta;
    CC.ui.modal('Resumen bancario de cuenta',
      '<div class="rescta__barra">' +
      (unMes ? '<button type="button" class="btn btn--sm btn--ghost" id="rAntes" aria-label="Mes anterior">‹ ' + esc(CC.fmt.periodoCorto(CC.per.suma(desde, -1))) + '</button>' : '<span></span>') +
      '<div class="chips">' + CC.Store.cuentas().map(function (c) {
        return '<button type="button" class="chip' + (c.id === cuentaId ? ' is-on' : '') + '" data-rcta="' + esc(c.id) + '">' + esc(c.nombre) + '</button>';
      }).join('') + '</div>' +
      (unMes ? '<button type="button" class="btn btn--sm btn--ghost" id="rDespues" aria-label="Mes siguiente">' + esc(CC.fmt.periodoCorto(CC.per.suma(desde, 1))) + ' ›</button>' : '<span></span>') + '</div>' +
      documento(r) +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="rExcel">Bajar a Excel</button>' +
      '<button type="button" class="btn btn--ghost" id="rPdf">Vista previa (PDF)</button><button type="button" class="btn" id="rCerrar">Cerrar</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('rCerrar').onclick = CC.ui.cerrarModal;
        if (unMes) {
          q('rAntes').onclick = function () { resumen(cuentaId, CC.per.suma(desde, -1)); };
          q('rDespues').onclick = function () { resumen(cuentaId, CC.per.suma(desde, 1)); };
        }
        cuerpo.querySelectorAll('[data-rcta]').forEach(function (b) { b.onclick = function () { resumen(b.getAttribute('data-rcta'), desde, hasta); }; });
        q('rExcel').onclick = function () { excel(r); };
        q('rPdf').onclick = function () { CC.Vista.documento(CC.Comprobantes.resumenBancario([cuentaId], desde, hasta), null, { volver: function () { resumen(cuentaId, desde, hasta); } }); };
      }, { ancho: true });
  }

  function excel(r) {
    var cond = (CC.Store.condominio().nombre || 'Condominio').trim(), filas = [], unir = [];
    var t = function (v, e) { return { v: v, e: e, t: 's' }; }, d = function (v, e) { return v === null ? t('sin dato', e) : { v: Math.round(v * 100) / 100, e: e, t: 'n' }; };
    var tit = function (v, e) { filas.push([t(v, e), t('', e)]); unir.push('A' + filas.length + ':B' + filas.length); };
    var sec = function (n) { filas.push([], [t(n, 'sec-txt'), t('', 'sec-txt')]); };
    var bloque = function (nombre, lista, total, rol) {
      filas.push([t(nombre, 'sub-txt'), t('', 'sub-txt')]);
      lista.forEach(function (f) { filas.push([t('      ' + f.concepto, 'normal-txt'), d(f.total, 'normal-din')]); });
      filas.push([t('Subtotal', rol + '-txt'), d(total, rol + '-din')]);
    };
    tit(cond.toUpperCase(), 'cond'); tit('Resumen bancario de cuenta: ' + r.nombre, 'titulo'); tit(rango(r.periodo, r.hasta), 'sub'); filas.push([]);
    filas.push([t('Saldo inicial', 'tot-txt'), d(r.inicial, 'tot-din')]);
    sec('MOVIMIENTOS FINANCIEROS'); bloque('Ingresos', r.ingresos, r.totalIngresos, 'bien'); bloque('Egresos', r.egresos, r.totalEgresos, 'mal');
    sec('TRASPASOS'); bloque('Ingresos desde cuentas', r.traspasosEntran, r.totalTraspasosEntran, 'bien'); bloque('Egresos hacia cuentas', r.traspasosSalen, r.totalTraspasosSalen, 'mal');
    sec('TOTAL');
    filas.push([t('Ingresos bancarios', 'bien-txt'), d(r.entradas, 'bien-din')], [t('Egresos bancarios', 'mal-txt'), d(r.salidas, 'mal-din')],
      [t('Flujo', 'tot-txt'), d(r.flujo, 'tot-din')], [t('Saldo final', 'fin-txt'), d(r.final, 'fin-din')]);
    if (r.aviso) filas.push([], [t(r.aviso, 'normal-txt')]);
    CC.Xlsx.descargar(cond + ' - Resumen bancario ' + r.nombre + ' ' + etiqueta(r.periodo, r.hasta), { filas: filas, anchos: [52, 18], unir: unir, hoja: r.nombre });
  }

  return { boton: boton, conectar: conectar, ver: ver, resumen: resumen, tablaCuentas: tablaCuentas, conectarCuentas: conectarCuentas,
    documento: documento, rango: rango, etiqueta: etiqueta };
})();
