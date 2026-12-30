/* corregir.js — editar o eliminar un recibo, capturado aquí o del histórico, desde cualquier pantalla.
 *
 * Mallorca, 22-dic-2026: "que pueda editar los recibos si me equivoqué, o lo pueda eliminar porque se hizo de más,
 * por ejemplo el TAG". Eliminar lo quita de los movimientos, los saldos y los reportes; el folio queda en Folios y
 * bitácora como cancelado, con su motivo ("que sean foliados para que no haya ninguna trampa").
 *
 * Con el TAG hay un detalle: al cobrarlo se crea también su cargo. Si solo se quitara el pago, la casa quedaría
 * debiendo un TAG que nunca pidió; por eso se quitan los dos.
 */
window.CC = window.CC || {};

CC.Corregir = (function () {
  'use strict';

  function editar(tipo, id) {
    if (tipo === 'hist') editarHist(id);
    else if (tipo === 'egreso') CC.vistas.gastos.editar(id);
    else if (tipo === 'ingreso') formularioIngreso(CC.Store.ingreso(id));
    else if (tipo === 'traspaso') formularioTraspaso(CC.Store.traspaso(id));
    else CC.vistas.cobranza.corregirPago(id);
  }

  /** ¿Ese cargo nació al registrar este pago? Los de antes de la 1.1.17 no lo traen anotado: se reconocen por cómo los hacía el programa. */
  function nacioCon(pago, cargo) {
    if (Array.isArray(pago.creoCargos)) return pago.creoCargos.indexOf(cargo.id) >= 0;
    return ['cuota', 'recargo', 'inicial'].indexOf(cargo.tipo) < 0 && cargo.fechaVence === pago.fecha &&
      cargo.concepto.slice(-(CC.fmt.periodo(cargo.periodo).length + 3)) === ' — ' + CC.fmt.periodo(cargo.periodo);
  }

  /** Los cargos que cubrió este pago y que ningún otro pago toca: { cargo, nacio }. */
  function cargosDelPago(pago) {
    var rep = CC.Model.repartoPagos(pago.unidadId), otros = {}, mios = {}, out = [];
    Object.keys(rep).forEach(function (pid) {
      rep[pid].lineas.forEach(function (l) { (pid === pago.id ? mios : otros)[l.cargoId] = 1; });
    });
    CC.Store.pagos().forEach(function (p) {
      if (p.id !== pago.id && !p.cancelado && p.unidadId === pago.unidadId) (p.aplica || []).forEach(function (a) { otros[a.cargoId] = 1; });
    });
    (pago.aplica || []).forEach(function (a) { mios[a.cargoId] = 1; });
    (pago.creoCargos || []).forEach(function (cid) { mios[cid] = 1; });
    Object.keys(mios).forEach(function (cid) {
      var c = CC.Store.cargo(cid);
      if (c && !otros[cid] && !CC.Store.mesCerrado(c.periodo)) out.push({ cargo: c, nacio: nacioCon(pago, c) });
    });
    return out;
  }

  function datos(tipo, id) {
    var F = CC.Comprobantes.folio, x;
    if (tipo === 'egreso') { x = CC.Store.gasto(id); return x && { x: x, fol: F('E-', x.folioE), que: 'el egreso', txt: x.concepto, quitar: 'cancelarGasto' }; }
    if (tipo === 'ingreso') { x = CC.Store.ingreso(id); return x && { x: x, fol: F('I-', x.folio), que: 'el ingreso', txt: x.concepto, quitar: 'cancelarIngreso' }; }
    if (tipo === 'traspaso') { x = CC.Store.traspaso(id); return x && { x: x, fol: F('T-', x.folio), que: 'el traspaso', txt: x.nota || 'Traspaso entre cuentas', quitar: 'cancelarTraspaso' }; }
    x = CC.Store.pago(id);
    var u = x && CC.Store.unidad(x.unidadId);
    return x && { x: x, fol: F('P-', x.folio), que: 'el pago', txt: 'Casa ' + (u ? u.clave : '—'), quitar: 'cancelarPago', pago: true };
  }

  function eliminar(tipo, id) {
    if (tipo === 'hist') { eliminarHist(id); return; }
    var esc = CC.ui.esc, m2 = CC.fmt.money2, d = datos(tipo, id);
    if (!d) return;
    var cargos = d.pago ? cargosDelPago(d.x) : [];
    // si cubría meses que no han llegado y la casa tiene otro adelanto después, ese se puede recorrer
    var hoyP = CC.per.hoy(), suyos = cargos.filter(function (k) { return k.cargo.tipo === 'cuota' && k.cargo.periodo > hoyP; }).map(function (k) { return k.cargo.periodo; }).sort();
    var otros = suyos.length ? CC.CorregirMeses.conAdelanto(d.x.unidadId).filter(function (p) { return p.id !== id; }) : [];
    CC.ui.modal('Eliminar ' + d.que + ' ' + d.fol,
      '<p style="font-size:14.5px;margin-bottom:8px"><strong>' + esc(d.txt) + ' · ' + esc(m2(d.x.monto)) + ' · ' + esc(CC.fmt.fechaCorta(d.x.fecha)) + '</strong></p>' +
      '<p class="field__hint">Deja de contar en los movimientos, los saldos y los reportes. El folio ' + esc(d.fol) + ' queda como cancelado en Folios y bitácora, para que no falte ninguno.</p>' +
      (cargos.length ? '<div style="margin-top:14px"><span class="field__lab">Lo que se cobró con este pago</span>' + cargos.map(function (k, i) {
        return '<label class="check" style="margin-top:8px"><input type="checkbox" data-xcargo="' + i + '"' + (k.nacio ? ' checked' : '') + '> <span>Quitar también el cargo <strong>' +
          esc(k.cargo.concepto) + '</strong> (' + esc(m2(k.cargo.monto)) + ')</span></label>';
      }).join('') + '<p class="field__hint" style="margin-top:6px">Márcalo si se cobró de más o por error. Si lo dejas sin marcar, la casa lo queda debiendo.</p></div>' : '') +
      (otros.length ? '<label class="check" style="margin-top:14px"><input type="checkbox" id="xRecorre" checked> <span><strong>Recorrer los otros pagos adelantados</strong> para que cubran desde ' + esc(CC.fmt.periodo(suyos[0]).toLowerCase()) + ' y no queden meses salteados</span></label>' : '') +
      (d.pago && suyos.length ? '<p class="field__hint" style="margin-top:8px">Si solo quieres corregir los meses, no hace falta eliminarlo: usa Editar.</p>' : '') +
      '<label class="field" style="margin-top:14px"><span class="field__lab">Motivo</span><input class="input" id="xMotivo" autocomplete="off" value="Registrado por error"></label>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="xNo">Regresar</button><button type="button" class="btn btn--crit" id="xSi">Eliminar</button></div>',
      function (cuerpo) {
        var q = function (s) { return cuerpo.querySelector(s); };
        q('#xNo').onclick = CC.ui.cerrarModal;
        q('#xSi').onclick = function () {
          var motivo = q('#xMotivo').value.trim();
          if (!motivo) { CC.ui.toast('Escribe el motivo', 'crit'); return; }
          var recorre = q('#xRecorre') && q('#xRecorre').checked;
          var fuera = cargos.filter(function (k, i) { return q('[data-xcargo="' + i + '"]').checked; });
          try {
            var hist = d.pago ? CC.CorregirMeses.gemelo(d.x) : null;
            CC.Store[d.quitar](id, motivo);
            // el mismo recibo en el histórico: se quita también, para que el banco y los reportes cuadren
            if (hist) CC.Store.ajustarHistorico('ing', hist, null, motivo);
            fuera.forEach(function (k) { CC.Store.borrarCargo(k.cargo.id); });
            if (recorre) CC.CorregirMeses.acomodar(d.x.unidadId);
          } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo eliminar', 'crit'); return; }
          CC.ui.cerrarModal();
          CC.ui.toast(d.fol + ' eliminado' + (fuera.length ? ', con ' + (fuera.length === 1 ? 'su cargo' : 'sus ' + fuera.length + ' cargos') : ''), 'good');
          CC.redibujar();
        };
      });
  }

  /* ---------- Los del histórico ----------
   * Mallorca, 22-dic-2026: "te faltó la parte de quitar y eliminar, no sale". Casi todo lo que ven viene del
   * sistema anterior, y ahí no salían los botones. El renglón original se guarda y se puede restaurar.
   */
  function movHist(ref) {
    var p = String(ref).split('-'), mv = CC.Store.movimientosCondoVive() || {};
    return { tipo: p[0], x: ((p[0] === 'ing' ? mv.ingresos : mv.egresos) || [])[Number(p[1])] };
  }
  function guardarHist(tipo, x, nuevo, motivo, texto) {
    try { CC.Store.ajustarHistorico(tipo, x, nuevo, motivo); } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo guardar', 'crit'); return; }
    CC.ui.cerrarModal(); CC.ui.toast(texto, 'good'); CC.redibujar();
  }

  function eliminarHist(ref) {
    var esc = CC.ui.esc, m = movHist(ref), x = m.x, ing = m.tipo === 'ing';
    if (!x) return;
    var pg = ing && CC.CorregirMeses.pagoDeHist(x);
    if (pg) { eliminar('cuota', pg.id); return; }
    CC.ui.modal('Eliminar ' + (ing ? 'el ingreso ' : 'el egreso ') + (x.folio || ''),
      '<p style="font-size:14.5px;margin-bottom:8px"><strong>' + esc((ing && x.casa ? 'Casa ' + x.casa + ' · ' : '') + x.concepto + ' · ' + CC.fmt.money2(x.monto) + ' · ' + CC.fmt.fechaCorta(x.fecha)) + '</strong></p>' +
      '<p class="field__hint">Es de un mes anterior. Deja de contar en los movimientos, en los reportes de ' + esc(CC.fmt.periodo(x.fecha.slice(0, 7)).toLowerCase()) + ' y en todos los saldos de ahí en adelante. Lo que debe la casa no cambia. Queda anotado con su motivo y se puede restaurar.</p>' +
      (ing && (CC.Model.piezasIngreso(x.concepto, x.monto).partes || []).length > 1 ? '<p class="field__hint" style="margin-top:8px"><strong>Este pago trae varios conceptos.</strong> Para quitar solo uno, usa Editar y ponlo en cero.</p>' : '') +
      '<label class="field" style="margin-top:14px"><span class="field__lab">Motivo</span><input class="input" id="xMotivo" autocomplete="off" value="Registrado por error"></label>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="xNo">Regresar</button><button type="button" class="btn btn--crit" id="xSi">Eliminar</button></div>',
      function (cuerpo) {
        cuerpo.querySelector('#xNo').onclick = CC.ui.cerrarModal;
        cuerpo.querySelector('#xSi').onclick = function () {
          var motivo = cuerpo.querySelector('#xMotivo').value.trim();
          if (!motivo) { CC.ui.toast('Escribe el motivo', 'crit'); return; }
          guardarHist(m.tipo, x, null, motivo, (ing ? 'Ingreso ' : 'Egreso ') + (x.folio || '') + ' eliminado; los saldos ya se ajustaron');
        };
      });
  }

  function editarHist(ref) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2, m = movHist(ref), x = m.x, ing = m.tipo === 'ing';
    if (!x) return;
    // un adelanto que también está como pago de la casa se corrige en un solo lugar
    var pg = ing && CC.CorregirMeses.pagoDeHist(x);
    if (pg) { CC.vistas.cobranza.corregirPago(pg.id); return; }
    var mesDe = CC.HistorialPagos.mesDe;
    var z = ing ? CC.Model.piezasIngreso(x.concepto, x.monto) : null, partes = z && z.partes, varias = partes && partes.length > 1;
    var inicio = CC.Store.condominio().inicio || '9999-99', formas = ['Efectivo', 'Transferencia', 'Cheque', 'Tarjeta', 'Domiciliación'];
    var opc = function (l, v) {
      if (v && !l.some(function (k) { return k.toLowerCase() === String(v).toLowerCase(); })) l = l.concat([v]);
      return l.map(function (k) { return '<option' + (k.toLowerCase() === String(v || '').toLowerCase() ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('');
    };
    var campo = function (etq, html, ancho) { return '<label class="field"' + (ancho ? ' style="grid-column:1/-1"' : '') + '><span class="field__lab">' + etq + '</span>' + html + '</label>'; };
    CC.ui.modal('Editar ' + (ing ? 'el ingreso ' : 'el egreso ') + (x.folio || ''), '<div class="formgrid">' +
      campo('Fecha', '<input class="input" type="date" id="hxFecha" value="' + esc(x.fecha) + '">') +
      (ing ? campo('Casa', '<input class="input" id="hxCasa" autocomplete="off" value="' + esc(x.casa || '') + '">') : campo('Categoría', '<select class="input" id="hxCat">' + opc(CC.Store.categorias().map(function (c) { return c.nombre; }), x.categoria) + '</select>')) +
      (varias ? '<div style="grid-column:1/-1"><span class="field__lab">Lo que se cobró en este pago</span>' + partes.map(function (k, i) {
          return '<div class="fila2" style="margin-top:8px;align-items:center">' + (mesDe(k.texto) ? '<span class="hxmes" data-hxmes="' + i + '"><span>Mantenimiento</span>' + CC.CorregirMeses.selectores(mesDe(k.texto), 'data-hxsel') + '</span>' : '<span>' + esc(k.texto) + '</span>') + '<input class="input num" type="text" inputmode="decimal" data-monto data-hxparte="' + i + '" aria-label="' + esc(k.texto) + '" value="' + esc(k.monto / 100) + '"></div>';
        }).join('') + '<p class="field__hint" style="margin-top:8px">Pon en cero lo que se cobró de más. Total: <strong id="hxTotal">' + esc(m2(x.monto)) + '</strong></p></div>'
        : campo('Concepto', '<input class="input" id="hxConc" autocomplete="off" value="' + esc(partes ? partes[0].texto : x.concepto || '') + '">' + (ing && partes && mesDe(partes[0].texto) ? '<span class="hxmes" data-hxmes="0" style="margin-top:8px"><span>Mes que pagó</span>' + CC.CorregirMeses.selectores(mesDe(partes[0].texto), 'data-hxsel') + '</span>' : ''), true) +
          campo('Monto', '<input class="input num" type="text" inputmode="decimal" data-monto id="hxMonto" value="' + esc(x.monto) + '">')) +
      (ing ? '' : campo('Proveedor', '<input class="input" id="hxProv" list="hxProvs" autocomplete="off" value="' + esc(x.proveedor || '') + '"><datalist id="hxProvs">' + CC.Store.proveedores().map(function (p) { return '<option value="' + esc(p) + '">'; }).join('') + '</datalist>')) +
      campo('Cuenta', '<select class="input" id="hxCta">' + CC.Store.cuentas().map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === (x.cuenta || 'banco') ? ' selected' : '') + '>' + esc(c.nombre) + '</option>'; }).join('') + '</select>') +
      campo('Forma de pago', '<select class="input" id="hxForma">' + opc(formas, x.forma) + '</select>') +
      campo('Motivo de la corrección', '<input class="input" id="hxMotivo" autocomplete="off" value="Capturado con error">', true) + '</div>' +
      '<p class="field__hint" style="margin-top:10px">Los reportes y los saldos de ese mes en adelante se ajustan solos. Lo que decía antes queda guardado.</p>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="hxNo">Regresar</button><button type="button" class="btn" id="hxOk">Guardar cambios</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); }, num = function (v) { return Math.round((CC.Importar.numero(v) || 0) * 100) / 100; };
        var montos = function () { return [].map.call(cuerpo.querySelectorAll('[data-hxparte]'), function (i) { return num(i.value); }); };
        var fmt = function (n) { return n.toLocaleString('en-US', { maximumFractionDigits: 2 }); };
        var suma = function (l) { return Math.round(l.reduce(function (a, n) { return a + n; }, 0) * 100) / 100; };
        cuerpo.querySelectorAll('[data-hxparte]').forEach(function (i) { i.addEventListener('input', function () { q('hxTotal').textContent = m2(suma(montos())); }); });
        // el mes que pagó cada parte
        cuerpo.querySelectorAll('[data-hxmes]').forEach(function (f) {
          var k = partes[Number(f.getAttribute('data-hxmes'))], s = f.querySelectorAll('select');
          s.forEach(function (i) { i.onchange = function () {
            k.texto = 'Mantenimiento ' + CC.fmt.periodo(s[1].value + '-' + s[0].value);
            if (q('hxConc')) q('hxConc').value = k.texto;
          }; });
        });
        q('hxNo').onclick = CC.ui.cerrarModal;
        q('hxOk').onclick = function () {
          var f = q('hxFecha').value, motivo = q('hxMotivo').value.trim(), y = Object.assign({}, x, { fecha: f, cuenta: q('hxCta').value, forma: q('hxForma').value });
          if (varias) {
            var l = montos();
            y.monto = suma(l);
            y.concepto = partes.map(function (k, i) { return l[i] > 0 ? k.texto + ' ' + fmt(l[i]) : ''; }).filter(Boolean).join(' ');
          } else {
            y.monto = num(q('hxMonto').value);
            y.concepto = q('hxConc').value.trim() + (partes ? ' ' + fmt(y.monto) : '');
            if (!q('hxConc').value.trim()) { CC.ui.toast('Falta el concepto', 'crit'); return; }
          }
          if (!(y.monto > 0)) { CC.ui.toast('El monto queda en cero: para quitar todo el movimiento usa Eliminar', 'crit'); return; }
          if (!f || f.slice(0, 7) >= inicio) { CC.ui.toast('La fecha tiene que ser anterior a ' + CC.fmt.periodo(inicio).toLowerCase() + '; desde ese mes se captura como movimiento nuevo', 'crit'); return; }
          var h = CC.Store.historial();
          if (h && h.meses && h.meses[x.fecha.slice(0, 7)] && !h.meses[f.slice(0, 7)]) { CC.ui.toast('No hay datos de ' + CC.fmt.periodo(f.slice(0, 7)).toLowerCase() + ' en el histórico', 'crit'); return; }
          if (!motivo) { CC.ui.toast('Escribe el motivo', 'crit'); return; }
          if (ing) {
            y.casa = q('hxCasa').value.trim();
            if (y.casa && !CC.Store.unidades().some(function (u) { return String(u.clave) === y.casa; })) { CC.ui.toast('No existe la casa ' + y.casa, 'crit'); return; }
          } else { y.categoria = q('hxCat').value; y.proveedor = q('hxProv').value.trim(); }
          if (['fecha', 'casa', 'concepto', 'monto', 'cuenta', 'forma', 'categoria', 'proveedor'].every(function (k) { return String(y[k] || '') === String(x[k] || ''); })) { CC.ui.toast('No hay ningún cambio que guardar', 'warn'); return; }
          var pasar = null;
          if (ing) { try { pasar = CC.CorregirMeses.revisarAdelantoHist(y); } catch (e) { CC.ui.toast(e.message, 'crit'); return; } }
          // los meses que se quedan sin pago con este cambio: se avisa, porque aquí no se crea el adeudo solo
          var deCasa = ing && CC.Store.unidades().filter(function (u) { return String(u.clave) === String(x.casa); })[0];
          var pagados = function () { var pm = CC.HistorialPagos.porMes(deCasa, CC.HistorialPagos.registros(deCasa)); return Object.keys(pm).filter(function (k) { return pm[k].estado === 'pagado'; }); };
          var antesP = deCasa ? pagados() : [];
          guardarHist(m.tipo, x, y, motivo, 'Cambios guardados; los saldos ya se ajustaron');
          if (pasar) pasar();
          var ahora = deCasa ? pagados() : [], sin = antesP.filter(function (k) { return ahora.indexOf(k) < 0; }).sort();
          if (sin.length) CC.ui.toast('La casa ' + x.casa + ' quedó sin pago de ' + sin.map(function (k) { return CC.fmt.periodo(k).toLowerCase(); }).join(', ') + '. Si lo debe, agrégalo con Cargo individual', 'warn');
        };
      });
  }

  /** Todo lo que se le ha cambiado al histórico, con su motivo, y el botón para dejarlo como estaba. */
  function cambios() {
    var esc = CC.ui.esc, m2 = CC.fmt.money2, l = CC.Store.ajustesHistorico().slice().reverse();
    CC.ui.modal('Cambios al histórico', (l.length ? '<div class="tablewrap"><table class="ledger ledger--chico"><thead><tr><th>Movimiento original</th><th>Cambio</th><th>Motivo</th><th></th></tr></thead><tbody>' + l.map(function (a) {
      return '<tr><td>' + esc(CC.fmt.fechaCorta(a.antes.fecha) + ' · folio ' + (a.antes.folio || '—') + (a.antes.casa ? ' · casa ' + a.antes.casa : '')) + '<br>' + esc(a.antes.concepto) + ' · <strong>' + esc(m2(a.antes.monto)) + '</strong></td><td>' +
        (a.nuevo ? 'Corregido: ' + esc(CC.fmt.fechaCorta(a.nuevo.fecha) + ' · ' + a.nuevo.concepto) + ' · <strong>' + esc(m2(a.nuevo.monto)) + '</strong>' : '<span class="pill pill--crit">Eliminado</span>') + '</td><td>' + esc(a.motivo) +
        '<br><small class="muted">' + esc([a.por && a.por.nombre, CC.fmt.fechaCorta(a.fecha.slice(0, 10))].filter(Boolean).join(' · ')) + '</small></td>' +
        '<td class="r"><button type="button" class="btn btn--sm btn--soft" data-hxrest="' + esc(a.id) + '">Restaurar</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty"><strong>El histórico está como llegó</strong></div>') +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="hxCerrar">Cerrar</button></div>', function (cuerpo) {
      cuerpo.querySelector('#hxCerrar').onclick = CC.ui.cerrarModal;
      cuerpo.querySelectorAll('[data-hxrest]').forEach(function (b) {
        b.onclick = function () {
          var a = l.filter(function (z) { return z.id === b.getAttribute('data-hxrest'); })[0];
          var suyo = a && a.tipo === 'ing' && a.antes.folio && CC.Store.todosLosPagos().filter(function (p) {
            var u = CC.Store.unidad(p.unidadId);
            return String(p.folioCV || '') === String(a.antes.folio) && u && [a.antes.casa, a.nuevo && a.nuevo.casa].map(String).indexOf(String(u.clave)) >= 0;
          })[0];
          if (suyo && !suyo.cancelado) { CC.ui.toast('El recibo ' + a.antes.folio + ' también es un pago adelantado de la casa: corrígelo en Casas, pestaña Pagos', 'warn'); return; }
          try { CC.Store.restaurarHistorico(b.getAttribute('data-hxrest')); if (suyo) CC.Store.reactivarPago(suyo.id); } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo restaurar', 'crit'); return; }
          CC.ui.toast('Movimiento restaurado', 'good'); CC.redibujar(); cambios();
        };
      });
    }, { ancho: true });
  }

  /** Los enlaces de un renglón: data-recedit y data-recdel = "tipo|id". */
  function conectar(raiz) {
    [['data-recedit', editar], ['data-recdel', eliminar]].forEach(function (k) {
      raiz.querySelectorAll('[' + k[0] + ']').forEach(function (b) {
        b.onclick = function (e) { e.stopPropagation(); var p = b.getAttribute(k[0]).split('|'); k[1](p[0], p[1]); };
      });
    });
    raiz.querySelectorAll('[data-cambioshist]').forEach(function (b) { b.onclick = cambios; });
  }

  return { editar: editar, eliminar: eliminar, cambios: cambios, cargosDelPago: cargosDelPago, conectar: conectar };
})();
