/* views/cobranza.js — lo que se cobra en el periodo: cuotas generadas,
   pagos recibidos y quien sigue debiendo. */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

var buscaCobranza = '';

CC.vistas.cobranza = {
  titulo: 'Cobranza',
  sub: function (ctx) {
    var r = CC.Model.resumen(ctx.periodo);
    return CC.fmt.periodo(ctx.periodo) + ' · ' + CC.fmt.pct(r.cobranzaPct) + ' cobrado';
  },
  acciones: function (ctx) {
    var faltan = CC.Model.faltanCuota(ctx.periodo).length;
    var lista = [{ texto: 'Registrar pago', icono: 'mas', clase: 'btn', accion: 'pago' }];
    if (faltan > 0) {
      lista.push({
        texto: 'Generar cuotas (' + faltan + ')',
        icono: 'cobranza', clase: 'btn btn--ghost', accion: 'generar'
      });
    }
    return lista;
  },

  render: function (ctx) {
    var esc = CC.ui.esc;
    var p = ctx.periodo;
    var r = CC.Model.resumen(p);
    var faltan = CC.Model.faltanCuota(p);
    var out = [];

    out.push(CC.ui.stats([
      { lab: 'Esperado del mes', val: CC.fmt.money(r.esperado), nota: '<span>' + r.unidades + ' casas</span>' },
      {
        lab: 'Cobrado', val: CC.fmt.money(r.cobrado),
        tono: r.cobranzaPct >= 0.9 ? 'good' : r.cobranzaPct >= 0.6 ? 'warn' : 'crit',
        nota: '<span>' + esc(CC.fmt.pct(r.cobranzaPct)) + ' de lo esperado</span>'
      },
      {
        lab: 'Por cobrar del mes', val: CC.fmt.money(r.porCobrar),
        tono: r.porCobrar > 0 ? 'warn' : 'good',
        nota: '<span>de este periodo</span>'
      },
      {
        lab: 'Cartera vencida', val: CC.fmt.money(r.carteraVencida),
        tono: r.carteraVencida > 0 ? 'crit' : 'good',
        nota: '<span>acumulada de meses anteriores y este</span>'
      }
    ]));

    if (faltan.length) {
      out.push('<div class="note">' +
        '<div><strong>Faltan ' + faltan.length + ' cuotas por generar</strong> en ' + esc(CC.fmt.periodo(p)) + '. ' +
        'Al generarlas se crea el cargo de cada casa con su vencimiento el día ' +
        esc(CC.Store.condominio().diaVencimiento) + '. ' +
        '<button class="btn btn--sm btn--soft" data-accion="generar" style="margin-left:6px">Generar ahora</button></div>' +
        '</div>');
    }

    /* --- Tabla de cobranza del periodo --- */
    // Cuenta lo que realmente entró en este periodo (por fecha de pago), incluyendo pagos adelantados / saldo a favor
    var pagosPeriodo = CC.Store.pagos().filter(function (x) { return CC.per.de(x.fecha) === p || (!x.fecha && x.periodo === p); });
    var pagadoPorUnidad = {};
    pagosPeriodo.forEach(function (x) {
      pagadoPorUnidad[x.unidadId] = (pagadoPorUnidad[x.unidadId] || 0) + (Number(x.monto) || 0);
    });

    var cargosPorUnidad = {};
    CC.Store.cargos().filter(function (c) { return c.periodo === p; }).forEach(function (c) {
      cargosPorUnidad[c.unidadId] = (cargosPorUnidad[c.unidadId] || 0) + (Number(c.monto) || 0);
    });

    var pad = CC.Model.padron(p);
    var filas = pad.map(function (x) {
      var u = x.unidad, s = x.situacion;
      var delMes = cargosPorUnidad[u.id] || 0;
      var pagado = pagadoPorUnidad[u.id] || 0;
      var clase = s.estado === 'moroso' ? 'row--crit' : s.estado === 'vencido' ? 'row--warn' : '';
      // el mes cuenta como pagado si sus cargos quedaron cubiertos, aunque el
      // dinero haya entrado otro mes (anualidad, pago adelantado)
      var pendMes = s.lineas.filter(function (l) { return l.cargo.periodo === p; })
        .reduce(function (a, l) { return a + l.pendiente; }, 0);
      var cubierto = delMes > 0 && pendMes <= 0.005;
      // pagó este mes antes de que empezara
      var adelantado = cubierto && !pagosPeriodo.some(function (y) { return y.unidadId === u.id && CC.per.de(y.fecha) >= p; });
      var previo = !delMes && CC.HistorialPagos.adelanto(u.id, CC.per.suma(p, -1));
      if (previo && previo.meses[0].periodo === p) { cubierto = true; adelantado = true; }

      var bCob = [u.propietario, u.inquilino, u.telefono, u.email, u.perfil].filter(Boolean).join(' ');
      return '<tr class="' + clase + ' fila-clic" data-casa="' + esc(u.id) + '" data-clave="' + esc(u.clave) +
        '" data-btexto="' + esc(bCob) + '" data-orden="' + pad.indexOf(x) + '" title="Ver la casa">' +
        '<td><a href="#/unidad/' + esc(u.id) + '" class="strong">' + esc(u.clave) + '</a>' +
        '<div class="muted" style="font-size:11px">' + esc(u.inquilino || u.propietario || '') + '</div></td>' +
        '<td class="r">' + (delMes ? esc(CC.fmt.money2(delMes)) : '<span class="muted">sin cargo</span>') + '</td>' +
        '<td class="r" style="color:' + (pagado > 0 ? 'var(--good)' : 'var(--muted)') + '">' +
        (pagado ? esc(CC.fmt.money2(pagado)) : '—') + '</td>' +
        '<td class="c">' + (cubierto
          ? '<span class="pill pill--good">' + (adelantado ? 'Adelantado' : 'Pagado') + '</span>'
          : pendMes < delMes - 0.005 ? '<span class="pill pill--warn">Parcial</span>'
            : '<span class="pill pill--mute">Pendiente</span>') + '</td>' +
        '<td class="r ' + (s.saldo > 0.005 ? 'strong' : 'muted') + '">' +
        (s.aFavor > 0.005 && !(s.saldo > 0.005)
          ? '<span style="color:var(--good);font-weight:600">' + esc(CC.fmt.money2(s.aFavor)) + ' a favor</span>'
          : esc(CC.fmt.money2(Math.max(0, s.saldo)))) + CC.HistorialPagos.etiqueta(u.id, p, s.saldo) + '</td>' +
        '<td class="c">' + CC.ui.pill(s.estado) + '</td>' +
        '<td class="r noprint" style="white-space:nowrap">' +
        '<button class="btn btn--sm btn--soft" data-pago="' + esc(u.id) + '">Pago</button> ' +
        (s.saldo > 0.005
          ? '<button class="btn btn--sm btn--ghost" data-rec="' + esc(u.id) + '" title="Recordatorio de pago">' +
            CC.ui.icono('wa', 'i--sm') + '</button>'
          : '') +
        '</td></tr>';
    }).join('');

    out.push('<div class="panelbox">' +
      '<div class="panelbox__head" style="flex-wrap:wrap;gap:10px"><h3>Cobranza de ' + esc(CC.fmt.periodo(p)) + '</h3>' +
      CC.ui.cajaBuscar('qCobranza', buscaCobranza, 'Buscar casa (ej. 12) o usuario…', 'search--sm') + '</div>' +
      '<div class="tablewrap"><table class="ledger" id="tablaCobranza" data-totalcasas="' + pad.length + '">' +
      '<thead><tr><th>Casa</th><th class="r">Cargo del mes</th><th class="r">Pagado</th>' +
      '<th class="c">Mes</th><th class="r">Saldo total</th><th class="c">Estado</th><th></th></tr></thead>' +
      '<tbody>' + filas +
      '<tr id="cobVacio" hidden><td colspan="7"><div class="empty"><strong>Sin coincidencias</strong>' +
      '<p>Ninguna casa coincide con esa búsqueda.</p></div></td></tr></tbody>' +
      '<tfoot><tr><td id="cobCuenta">Totales (' + pad.length + ' casas)</td>' +
      '<td class="r">' + esc(CC.fmt.money2(r.esperado)) + '</td>' +
      '<td class="r">' + esc(CC.fmt.money2(r.cobrado)) + '</td>' +
      '<td></td>' +
      '<td class="r">' + esc(CC.fmt.money2(pad.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo); }, 0))) + '</td>' +
      '<td colspan="2"></td></tr></tfoot>' +
      '</table></div></div>');

    out.push(CC.HistorialPagos.panelAdelantos(p));

    /* --- Pagos recibidos --- */
    // Con los cancelados: siguen a la vista, tachados, para que no falte ningún folio
    var recibidos = CC.Store.todosLosPagos().filter(function (x) { return CC.per.de(x.fecha) === p || x.periodo === p; })
      .sort(function (a, b) { return (b.folio || 0) - (a.folio || 0); });
    var repPorCasa = {};
    var conceptoPago = function (x) {
      if (!repPorCasa[x.unidadId]) repPorCasa[x.unidadId] = CC.Model.repartoPagos(x.unidadId);
      var rp = repPorCasa[x.unidadId][x.id];
      if (!rp || !rp.lineas.length) return x.nota || 'Saldo a favor / Pago adelantado';
      var txt = rp.lineas.slice(0, 2).map(function (l) {
        return l.concepto + (l.completo ? '' : ' (abono)');
      }).join(' + ');
      return rp.lineas.length > 2 ? txt + ' (+' + (rp.lineas.length - 2) + ')' : txt;
    };
    var nCancel = recibidos.filter(function (x) { return x.cancelado; }).length;
    out.push('<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Pagos recibidos en el periodo</h3>' +
      '<span class="eyebrow">' + (recibidos.length - nCancel) + ' movimientos' +
      (nCancel ? ' · ' + nCancel + (nCancel === 1 ? ' cancelado' : ' cancelados') : '') + '</span></div>' +
      (recibidos.length
        ? '<div class="tablewrap"><table class="ledger">' +
          '<thead><tr><th>Folio</th><th>Fecha</th><th>Casa</th><th>Concepto</th><th>Forma</th><th>Referencia</th>' +
          '<th class="r">Monto</th><th class="noprint"></th></tr></thead><tbody>' +
          recibidos.map(function (x) {
            var u = CC.Store.unidad(x.unidadId);
            if (x.cancelado) {
              return '<tr class="row--cancelado">' +
                '<td class="mono" style="font-size:12px">' + esc(CC.Comprobantes.folio('P-', x.folio)) + '</td>' +
                '<td class="mono" style="font-size:12px">' + esc(CC.fmt.fechaCorta(x.fecha)) + '</td>' +
                '<td class="strong">' + esc(u ? u.clave : '—') + '</td>' +
                '<td class="muted">' + esc(x.nota || '—') + '</td>' +
                '<td>' + esc(x.metodo || '—') + '</td>' +
                '<td class="mono" style="font-size:12px">' + esc(String(x.referencia || '').replace(/^CondoVive\s+/i, '') || '—') + '</td>' +
                '<td class="r">' + esc(CC.fmt.money2(x.monto)) + '</td>' +
                '<td class="r noprint"><span class="pill pill--mute" title="' + esc(x.motivoCancelacion || '') + '">Cancelado</span></td></tr>';
            }
            return '<tr>' +
              '<td class="mono" style="font-size:12px">' + esc(x.folioCV ? String(x.folioCV) : CC.Comprobantes.folio('P-', x.folio)) + '</td>' +
              '<td class="mono" style="font-size:12px">' + esc(CC.fmt.fechaCorta(x.fecha)) + '</td>' +
              '<td class="strong">' + esc(u ? u.clave : '—') +
              (x.convenioId ? ' <span class="pill pill--flat pill--mute">convenio</span>' : '') + '</td>' +
              '<td>' + esc(conceptoPago(x)) + (x.periodo > p ? ' <em class="adelanto">por adelantado</em>' : '') + '</td>' +
              '<td><div class="cellstack"><span>' + esc(x.metodo || '—') + '</span><small>' +
              esc(x.cuenta === 'caja' ? 'Caja chica' : 'Banco') + '</small></div></td>' +
              '<td class="mono" style="font-size:12px;color:var(--muted)">' + esc(String(x.referencia || '').replace(/^CondoVive\s+/i, '') || '—') + '</td>' +
              '<td class="r strong">' + esc(CC.fmt.money2(x.monto)) + '</td>' +
              '<td class="r noprint" style="white-space:nowrap">' +
              '<button class="btn btn--sm btn--soft" data-recpago="' + esc(x.id) + '" title="Ver el recibo">' +
              CC.ui.icono('imprimir', 'i--sm') + ' Recibo</button> ' +
              '<button class="iconbtn" data-editpago="' + esc(x.id) + '" title="Corregir el pago (forma, cuenta, fecha, monto)">' +
              CC.ui.icono('editar', 'i--sm') + '</button>' +
              '<button class="iconbtn" data-cancelpago="' + esc(x.id) + '" title="Cancelar pago (el folio se queda)">' +
              CC.ui.icono('cerrar', 'i--sm') + '</button></td>' +
              '</tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty"><strong>Aún no hay pagos en este periodo</strong>' +
          '<p>Conforme los registres aparecerán aquí, con su concepto, método y referencia.</p></div>') +
      '</div>');

    return out.join('');
  },

  montar: function (raiz, ctx) {
    var self = this;
    var tblCob = raiz.querySelector('#tablaCobranza');
    if (tblCob) {
      var filtrarCob = function (txt) {
        buscaCobranza = txt;
        var tbody = tblCob.querySelector('tbody');
        var vac = tbody.querySelector('#cobVacio');
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr[data-casa]'));
        var total = Number(tblCob.getAttribute('data-totalcasas')) || rows.length;
        var qTxt = String(txt || '').trim(), vis = [];
        rows.forEach(function (tr) {
          var rk = CC.ui.coincideCasa(tr.getAttribute('data-clave'), tr.getAttribute('data-btexto'), qTxt);
          var ok = rk >= 0;
          tr.hidden = !ok;
          if (ok) vis.push({ tr: tr, rank: rk, ord: Number(tr.getAttribute('data-orden')) || 0 });
        });
        if (qTxt && vis.length > 1) {
          vis.sort(function (a, b) { return (a.rank - b.rank) || (a.ord - b.ord); });
          vis.forEach(function (v) { tbody.insertBefore(v.tr, vac); });
        } else if (!qTxt) {
          rows.sort(function (a, b) { return (Number(a.getAttribute('data-orden')) || 0) - (Number(b.getAttribute('data-orden')) || 0); });
          rows.forEach(function (tr) { tbody.insertBefore(tr, vac); });
        }
        if (vac) vac.hidden = vis.length > 0;
        var cc = tblCob.querySelector('#cobCuenta');
        if (cc) cc.textContent = qTxt ? (vis.length + ' de ' + total + ' casas') : ('Totales (' + total + ' casas)');
      };
      CC.ui.conectarBuscar(raiz, 'qCobranza', filtrarCob, {
        alEnter: function () {
          var vis = Array.prototype.slice.call(tblCob.querySelectorAll('tbody tr[data-casa]')).filter(function (tr) { return !tr.hidden; });
          if (vis.length === 1) location.hash = '#/unidad/' + vis[0].getAttribute('data-casa');
          else if (vis.length > 1) {
            var qNorm = CC.ui.normBusca(buscaCobranza).replace(/^(?:casa\s+#?|#|no\.?\s*)/, '');
            var ex = vis.filter(function (tr) { return CC.ui.normBusca(tr.getAttribute('data-clave')) === qNorm; })[0];
            if (ex) location.hash = '#/unidad/' + ex.getAttribute('data-casa');
          }
        }
      });
      if (buscaCobranza) filtrarCob(buscaCobranza);
    }
    raiz.querySelectorAll('[data-pago]').forEach(function (b) {
      b.onclick = function () { self.formularioPago(b.getAttribute('data-pago'), ctx.periodo); };
    });
    raiz.querySelectorAll('[data-rec]').forEach(function (b) {
      b.onclick = function () { CC.vistas.adeudos.avisarUna(b.getAttribute('data-rec'), ctx.periodo); };
    });
    raiz.querySelectorAll('[data-recpago]').forEach(function (b) {
      b.onclick = function () { CC.Vista.recibo('cuota', b.getAttribute('data-recpago')); };
    });
    raiz.querySelectorAll('[data-editpago]').forEach(function (b) {
      b.onclick = function () { self.corregirPago(b.getAttribute('data-editpago')); };
    });
    raiz.querySelectorAll('[data-cancelpago]').forEach(function (b) {
      b.onclick = function () { CC.Corregir.eliminar('cuota', b.getAttribute('data-cancelpago')); };
    });
  },

  /** Corregir un pago ya registrado: el folio se queda y lo de antes va al historial. */
  corregirPago: function (id) {
    var esc = CC.ui.esc, p = CC.Store.pago(id);
    if (!p) return;
    var u = CC.Store.unidad(p.unidadId) || {};
    var fol = CC.Comprobantes.folio('P-', p.folio);
    var formas = ['Transferencia', 'Depósito', 'Efectivo', 'Cheque', 'Tarjeta'];
    if (p.cancelado) { CC.ui.toast('Ese pago está cancelado', 'crit'); return; }
    CC.ui.modal('Corregir el pago ' + (p.folioCV || fol) + ' · casa ' + (u.clave || ''),
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Casa</span><select class="input" id="cpCasa">' + CC.Store.unidades().slice().sort(function (a, b) { return String(a.clave).localeCompare(String(b.clave), 'es', { numeric: true }); }).map(function (k) {
        return '<option value="' + esc(k.id) + '"' + (k.id === p.unidadId ? ' selected' : '') + '>' + esc(k.clave) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span class="field__lab">Monto</span><input class="input num" id="cpMonto" type="text" inputmode="decimal" data-monto value="' + esc(p.monto) + '"></label>' +
      '<label class="field"><span class="field__lab">Fecha del pago</span><input class="input" id="cpFecha" type="date" value="' + esc(p.fecha) + '"></label>' +
      '<label class="field"><span class="field__lab">Forma de pago</span><select class="input" id="cpMetodo">' +
      formas.concat(formas.indexOf(p.metodo) < 0 && p.metodo ? [p.metodo] : []).map(function (f) {
        return '<option' + (f === p.metodo ? ' selected' : '') + '>' + esc(f) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span class="field__lab">Entró a</span><select class="input" id="cpCuenta">' +
      CC.Store.cuentas().map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === p.cuenta ? ' selected' : '') + '>' + esc(c.nombre) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span class="field__lab">Referencia</span><input class="input mono" id="cpRef" value="' + esc(p.referencia || '') + '"></label>' +
      '<label class="field"><span class="field__lab">Nota</span><input class="input" id="cpNota" value="' + esc(p.nota || '') + '"></label>' +
      '</div>' +
      CC.CorregirMeses.html(p) +
      '<p class="field__hint" style="margin-top:14px">El folio ' + esc(p.folioCV || fol) + ' no cambia; lo que decía antes queda en el historial y en la bitácora. Si te equivocaste de concepto, elimínalo y regístralo otra vez.</p>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="cpQuitar" style="margin-right:auto">Eliminar</button><button type="button" class="btn btn--ghost" id="cpCerrar">Cerrar</button>' +
      '<button type="button" class="btn" id="cpOk">Guardar cambios</button></div>',
      function (cuerpo) {
        var q = function (x) { return cuerpo.querySelector('#' + x); };
        var num = function () { return Number(CC.Importar.numero(q('cpMonto').value)) || 0; };
        var meses = CC.CorregirMeses.conectar(cuerpo, p, num, function () { return q('cpCasa').value; });
        q('cpMonto').addEventListener('input', meses.pintarSuma);
        q('cpMetodo').onchange = function () { q('cpCuenta').value = q('cpMetodo').value === 'Efectivo' ? 'caja' : 'banco'; };
        q('cpCerrar').onclick = CC.ui.cerrarModal;
        q('cpQuitar').onclick = function () { CC.Corregir.eliminar('cuota', p.id); };
        q('cpOk').onclick = function () {
          var monto = Math.round(num() * 100) / 100;
          if (!(monto > 0)) { CC.ui.toast('Captura un monto mayor a cero', 'crit'); return; }
          var cambiosP = { monto: monto, fecha: q('cpFecha').value || p.fecha, metodo: q('cpMetodo').value,
            cuenta: q('cpCuenta').value, referencia: q('cpRef').value.trim(), nota: q('cpNota').value.trim() };
          if (Array.isArray(p.aplica) && p.aplica.length === 1 && Math.abs(monto - Number(p.monto)) > 0.005) {
            cambiosP.aplica = [{ cargoId: p.aplica[0].cargoId, monto: monto }];
          }
          // un TAG o una terraza que se cobró junto con el pago: su cargo cambia igual, para que no quede debiendo la diferencia
          var suyo = CC.Corregir.cargosDelPago(p).filter(function (k) { return k.nacio && k.cargo.tipo !== 'cuota' && Math.abs(Number(k.cargo.monto) - Number(p.monto)) < 0.005; });
          var r;
          try {
            r = CC.CorregirMeses.guardar(p, cambiosP, q('cpCasa').value, meses);
            if (r && suyo.length === 1 && Math.abs(monto - Number(suyo[0].cargo.monto)) > 0.005) CC.Store.editarCargo(suyo[0].cargo.id, { monto: monto });
          } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo guardar', 'crit'); return; }
          CC.ui.cerrarModal();
          CC.ui.toast(r ? 'Pago ' + (p.folioCV || fol) + ' corregido' : 'No había nada que cambiar', r ? 'good' : '');
        };
      });
  },

  /* ---------- Acciones ---------- */
  generar: function (ctx) {
    var nuevos = CC.Model.proyectarCuotas(ctx.periodo);
    if (!nuevos.length) { CC.ui.toast('Todas las cuotas del periodo ya estaban generadas'); return; }
    var total = nuevos.reduce(function (a, c) { return a + c.monto; }, 0);
    CC.ui.confirmar('Generar cuotas de ' + CC.fmt.periodo(ctx.periodo),
      'Se crearán ' + nuevos.length + ' cargos por ' + CC.fmt.money2(total) +
      ' en total, con vencimiento el día ' + CC.Store.condominio().diaVencimiento + '.',
      'Generar', function () {
        CC.Store.agregarCargos(nuevos);
        CC.ui.toast(nuevos.length + ' cuotas generadas', 'good');
      });
  },

  pago: function (ctx) { this.formularioPago(null, ctx.periodo); },

  /** Después de registrar un pago: su recibo, para bajarlo o mandarlo al vecino. */
  pagoListo: function (pagoId) {
    var esc = CC.ui.esc;
    var d = CC.Model.datosRecibo(pagoId);
    if (!d) { CC.ui.cerrarModal(); return; }
    var u = d.unidad || {};
    var sd = d.saldoDespues;
    var aplicado = d.lineas.length
      ? d.lineas.slice(0, 3).map(function (l) { return l.concepto + (l.completo ? '' : ' (abono)'); }).join(' · ') +
        (d.lineas.length > 3 ? ' (+' + (d.lineas.length - 3) + ' más)' : '')
      : '';
    var hasta = u.id ? CC.Model.pagadoHasta(u.id) : null;
    // Mallorca, 22-dic-2026: al registrar el pago sale solo el recibo, para imprimirlo o mandarlo a la casa
    CC.Vista.recibo('cuota', pagoId, {
      titulo: 'Pago registrado · recibo ' + CC.Comprobantes.folio('P-', d.pago.folio),
      arriba: '<p class="listo listo--fila"><span class="listo__monto num">' + esc(CC.fmt.money2(d.pago.monto)) + '</span>' +
        '<span>Casa ' + esc(u.clave) + (aplicado ? ' · <b>' + esc(aplicado) + '</b>' : '') + '<br><span class="muted">' +
        (sd > 0.005 ? 'Le quedan ' + esc(CC.fmt.money2(sd)) + ' por pagar'
          : sd < -0.005 ? 'Queda ' + esc(CC.fmt.money2(-sd)) + ' a favor' + (hasta ? ' · pagado hasta ' + esc(CC.fmt.periodoCorto(hasta)) : '')
          : 'Queda al corriente' + (hasta ? ' · pagado hasta ' + esc(CC.fmt.periodoCorto(hasta)) : '')) +
        (d.convenio ? ' · convenio ' + d.convenio.pagadas + ' de ' + d.convenio.plan.length : '') + '</span></span></p>'
    });
  },

  formularioPago: function (unidadId, periodo) {
    var esc = CC.ui.esc;
    var unidades = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
    if (!unidades.length) { CC.ui.toast('Primero captura al menos una casa', 'crit'); return; }

    var CONCEPTOS = [
      ['cuota', 'Mantenimiento (cuota)'],
      ['afavor', 'Saldo a favor / Pago adelantado'],
      ['recargo', 'Recargo'],
      ['tag', 'TAG'],
      ['terraza', 'Renta de terraza'],
      ['limpiezaterraza', 'Limpieza de terraza'],
      ['multa', 'Multa'],
      ['pasto', 'Corte de pasto'],
      ['casaclub', 'Renta de casa club'],
      ['areas', 'Áreas comunes'],
      ['extraordinaria', 'Cuota extraordinaria'],
      ['otro', 'Otro concepto']
    ];
    var NOMBRES_CON = {};
    CONCEPTOS.forEach(function (c) { NOMBRES_CON[c[0]] = c[1]; });

    var cond = CC.Store.condominio();
    var inicioCC = cond.inicio || '';
    var mesBase = (inicioCC && periodo < inicioCC) ? inicioCC : periodo;
    var elegida = unidadId || unidades[0].id;

    // Lista de periodos para "Periodo que cubre" (incluye actual, inicio y próximos 6 meses)
    var setPer = {};
    CC.Model.periodos().slice(0, 18).forEach(function (x) { setPer[x] = 1; });
    setPer[periodo] = 1; setPer[CC.per.hoy()] = 1; setPer[mesBase] = 1;
    for (var k = 1; k <= 6; k++) setPer[CC.per.suma(mesBase, k)] = 1;
    var periodos = Object.keys(setPer).sort().reverse();
    var perDef = CC.Store.mesCerrado(periodo)
      ? (periodos.indexOf(mesBase) >= 0 && !CC.Store.mesCerrado(mesBase) ? mesBase : CC.per.hoy())
      : periodo;

    // Meses disponibles para "A partir de" en Mantenimiento (en orden cronológico)
    var minDesde = periodo < mesBase ? periodo : mesBase;
    var mesesDesde = [];
    for (var pd = minDesde; pd <= CC.per.suma(mesBase, 24); pd = CC.per.suma(pd, 1)) mesesDesde.push(pd);

    function limpiarNombre(m) {
      var limpio = String(m.concepto || '').replace(/\s*(?:[—-]\s*)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+\d{4}\s*$/i, '').trim();
      return limpio || NOMBRES_CON[m.tipo] || CC.Model.conceptoDe({ tipo: m.tipo }) || 'Cargo';
    }
    function pendientesCasa(uid) {
      var meses = CC.Model.pendientesPorMes(uid, '9999-12');
      var out = [];
      meses.forEach(function (m) {
        m.partes.forEach(function (x) {
          out.push({ cargoId: x.cargoId, tipo: x.tipo, periodo: m.periodo, concepto: x.concepto || x.etiqueta, monto: x.monto });
        });
      });
      return out;
    }
    function primerNoPagado(uid, desdeMin) {
      var ap = CC.Model.aplicacion(uid, '9999-12');
      var pagado = {};
      ap.lineas.forEach(function (l) {
        if (l.cargo.tipo === 'cuota' && l.pendiente <= 0.005) pagado[l.cargo.periodo] = 1;
      });
      var p = desdeMin;
      for (var i = 0; i < 36; i++) {
        if (!pagado[p]) return p;
        p = CC.per.suma(p, 1);
      }
      return desdeMin;
    }
    function planearMantenimiento(uid, n, gratis, desdePer) {
      var u = CC.Store.unidad(uid);
      if (!u || !(n > 0)) return { items: [], saltados: [], total: 0 };
      var ap = CC.Model.aplicacion(uid, '9999-12');
      var pagado = {}, pend = {};
      ap.lineas.forEach(function (l) {
        if (l.cargo.tipo !== 'cuota') return;
        if (l.pendiente <= 0.005) pagado[l.cargo.periodo] = 1;
        else pend[l.cargo.periodo] = { cargo: l.cargo, monto: l.pendiente };
      });
      var cuotaMensual = CC.Model.cuota(u);
      var items = [], saltados = [], p = desdePer;
      for (var g = 0; g < 48 && items.length < n; g++) {
        if (pagado[p]) { saltados.push(p); p = CC.per.suma(p, 1); continue; }
        if (pend[p]) {
          items.push({ periodo: p, existente: true, cargoId: pend[p].cargo.id, monto: pend[p].monto, bonificada: false });
        } else {
          items.push({ periodo: p, existente: false, cargoId: null, monto: cuotaMensual, bonificada: false });
        }
        p = CC.per.suma(p, 1);
      }
      var bonRest = gratis || 0;
      for (var j = items.length - 1; j >= 0 && bonRest > 0; j--) {
        if (!items[j].existente) { items[j].bonificada = true; items[j].monto = 0; bonRest--; }
      }
      var total = Math.round(items.reduce(function (a, x) { return a + x.monto; }, 0) * 100) / 100;
      return { items: items, saltados: saltados, total: total };
    }

    CC.ui.modal('Registrar pago',
      '<div class="formgrid">' +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Casa</span>' +
      '<select class="input" id="pUnidad">' + unidades.map(function (u) {
        return '<option value="' + esc(u.id) + '"' + (u.id === elegida ? ' selected' : '') + '>' +
          esc(u.clave) + ' — ' + esc(u.propietario || 'sin dueño capturado') + (u.inquilino ? ' · arrendatario: ' + esc(u.inquilino) : '') + '</option>';
      }).join('') + '</select><span class="field__hint" id="pQuien"></span></label>' +

      '<label class="field"><span class="field__lab">Concepto que paga</span>' +
      '<select class="input" id="pConcepto"></select></label>' +

      '<label class="field"><span class="field__lab">Monto recibido</span>' +
      '<input class="input num" id="pMonto" type="text" inputmode="decimal" data-monto placeholder="0.00">' +
      '<span class="field__hint" id="pHint"></span></label>' +

      '<label class="field" id="pOtroWrap" style="grid-column:1/-1" hidden><span class="field__lab">¿Qué concepto paga?</span>' +
      '<input class="input" id="pOtro" placeholder="Por ejemplo: reposición de control del portón"></label>' +

      '<label class="field" id="pQueWrap" hidden><span class="field__lab">Mes actual o adelanto</span>' +
      '<select class="input" id="pQue">' +
      '<option value="actual">Mes actual (1 mes)</option>' +
      '<option value="afavor">Dejar como saldo a favor (se rebaja solo al generar cada mes)</option>' +
      '<option value="adel1">Adelantar 1 mes (siguiente)</option>' +
      '<option value="2">Adelantar 2 meses</option>' +
      '<option value="3">Adelantar 3 meses</option>' +
      '<option value="6">Adelantar 6 meses</option>' +
      '<option value="12">Anualidad: 12 meses' + (Number(cond.mesesGratisAnualidad)
        ? ' (' + cond.mesesGratisAnualidad + ' gratis)' : '') + '</option>' +
      '<option value="otro">Otra cantidad de meses…</option>' +
      '</select></label>' +

      '<label class="field" id="pDesdeWrap" hidden><span class="field__lab">A partir de</span>' +
      '<select class="input" id="pDesde">' + mesesDesde.map(function (x) {
        return '<option value="' + esc(x) + '">' + esc(CC.fmt.periodo(x)) + '</option>';
      }).join('') + '</select></label>' +

      '<label class="field" id="pMesesNWrap" hidden><span class="field__lab">Cuántos meses</span>' +
      '<input class="input num" id="pMesesN" type="number" min="1" max="24" value="4"></label>' +

      '<label class="field"><span class="field__lab">Fecha del pago</span>' +
      '<input class="input" id="pFecha" type="date" value="' + esc(CC.per.hoyISO()) + '"></label>' +

      '<label class="field" id="pPeriodoWrap"><span class="field__lab">Periodo que cubre</span>' +
      '<select class="input" id="pPeriodo">' + periodos.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === perDef ? ' selected' : '') + '>' + esc(CC.fmt.periodo(x)) +
          (CC.Store.mesCerrado(x) ? ' (cerrado)' : '') + '</option>';
      }).join('') + '</select></label>' +

      '<label class="field"><span class="field__lab">Forma de pago</span>' +
      '<select class="input" id="pMetodo">' +
      ['Transferencia', 'Depósito', 'Efectivo', 'Cheque', 'Domiciliación', 'Otra (terminal, CoDi)'].map(function (m) {
        return '<option>' + m + '</option>';
      }).join('') + '</select></label>' +

      '<label class="field"><span class="field__lab">Entra a</span>' +
      '<select class="input" id="pCuenta">' + CC.Store.cuentas().map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.nombre) + '</option>';
      }).join('') + '</select><span class="field__hint">El efectivo va a la caja chica</span></label>' +

      '<label class="field"><span class="field__lab">Referencia</span>' +
      '<input class="input mono" id="pRef" placeholder="Folio o últimos dígitos"></label>' +
      '</div>' +

      '<div class="mesespago" id="pMeses"></div>' +

      '<label class="check" id="pCvWrap" hidden><input type="checkbox" id="pCv" checked> ' +
      '<span id="pCvTxt"></span></label>' +

      '<label class="field" style="margin-top:14px"><span class="field__lab">Nota (opcional)</span>' +
      '<input class="input" id="pNota" placeholder="Pago parcial acordado con el comité, etc."></label>' +

      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="pCancel">Cancelar</button>' +
      '<button type="button" class="btn" id="pOk">Registrar pago</button>' +
      '</div>',

      function (cuerpo) {
        var selU = cuerpo.querySelector('#pUnidad');
        var selCon = cuerpo.querySelector('#pConcepto');
        var inMonto = cuerpo.querySelector('#pMonto');
        var hint = cuerpo.querySelector('#pHint');
        var wrapOtro = cuerpo.querySelector('#pOtroWrap'), inOtro = cuerpo.querySelector('#pOtro');
        var wrapQue = cuerpo.querySelector('#pQueWrap'), selQue = cuerpo.querySelector('#pQue');
        var wrapDesde = cuerpo.querySelector('#pDesdeWrap'), selDesde = cuerpo.querySelector('#pDesde');
        var wrapMesesN = cuerpo.querySelector('#pMesesNWrap'), inMesesN = cuerpo.querySelector('#pMesesN');
        var cajaMeses = cuerpo.querySelector('#pMeses');
        var cvWrap = cuerpo.querySelector('#pCvWrap'), cvTxt = cuerpo.querySelector('#pCvTxt'), cvCheck = cuerpo.querySelector('#pCv');
        var selMetodo = cuerpo.querySelector('#pMetodo'), selCuenta = cuerpo.querySelector('#pCuenta');

        var cvActual = null;
        var planMant = { items: [], saltados: [], total: 0 };
        var filasActuales = []; // cargos mostrados con casilla y monto editable

        function llenarConceptos(conservar) {
          var pend = pendientesCasa(selU.value);
          var totPend = pend.reduce(function (a, x) { return a + x.monto; }, 0);
          var prev = conservar ? selCon.value : null;
          var opts = [];
          if (pend.length) {
            opts.push('<option value="adeudos">Adeudos pendientes (' + pend.length + ' · ' + esc(CC.fmt.money2(totPend)) + ')</option>');
          }
          CONCEPTOS.forEach(function (c) {
            opts.push('<option value="' + c[0] + '">' + esc(c[1]) + '</option>');
          });
          selCon.innerHTML = opts.join('');
          if (prev && (prev !== 'adeudos' || pend.length)) selCon.value = prev;
          else selCon.value = pend.length ? 'adeudos' : 'cuota';
        }

        function pistaCasa() {
          var uu = CC.Store.unidad(selU.value) || {};
          var perfilTxt = uu.perfil || (uu.inquilino ? 'Arrendatario' : (uu.ocupacion === 'Desocupada' ? 'Desocupada' : 'Dueño'));
          var s = CC.Model.situacion(selU.value, periodo);
          cuerpo.querySelector('#pQuien').innerHTML = '<b>' + esc(perfilTxt) + ':</b> ' + esc(uu.propietario || '—') +
            (uu.telefono ? ' · ' + esc(uu.telefono) : '') +
            (uu.inquilino ? ' · <b>Arrendatario:</b> ' + esc(uu.inquilino) + (uu.telInquilino ? ' · ' + esc(uu.telInquilino) : '') : '') +
            ' · ' + (s.saldo > 0.005
              ? '<span style="color:var(--crit);font-weight:600">Saldo actual: ' + esc(CC.fmt.money2(s.saldo)) + '</span>'
              : s.aFavor > 0.005
                ? '<span style="color:var(--good);font-weight:600">Saldo a favor: ' + esc(CC.fmt.money2(s.aFavor)) + '</span>'
                : '<span style="color:var(--good);font-weight:600">Al corriente</span>');
          cvActual = CC.Model.convenioDe(selU.value);
          cvWrap.hidden = !cvActual;
          if (cvActual && cvActual.siguiente) {
            cvTxt.textContent = 'Es abono al convenio: parcialidad ' + cvActual.siguiente.n + ' de ' +
              cvActual.plan.length + ' (' + CC.fmt.money2(cvActual.siguiente.monto) + ')';
          }
        }

        function ponerDesdeSugerido() {
          var q = selQue.value;
          var base = q === 'adel1'
            ? ((inicioCC && periodo < inicioCC) ? inicioCC : CC.per.suma(mesBase, 1))
            : mesBase;
          var prop = primerNoPagado(selU.value, base);
          if (mesesDesde.indexOf(prop) < 0) {
            var op = document.createElement('option');
            op.value = prop; op.textContent = CC.fmt.periodo(prop);
            selDesde.appendChild(op);
            mesesDesde.push(prop);
          }
          selDesde.value = prop;
        }

        function pintarFilas(lista, titulo, aviso) {
          filasActuales = lista;
          cajaMeses.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
            '<span class="field__lab">' + esc(titulo) + '</span>' +
            (lista.length >= 2 ? '<button type="button" class="linkbtn" id="pToggleTodos">Desmarcar todos</button>' : '') +
            '</div>' +
            '<div class="mesespago__lista">' + lista.map(function (m, i) {
              var idCb = 'pmCb_' + i;
              return '<div class="mesespago__fila">' +
                '<input type="checkbox" id="' + idCb + '" data-fila="' + i + '" checked>' +
                '<label for="' + idCb + '"><b>' + esc(limpiarNombre(m)) + '</b>' +
                '<small>' + esc(CC.fmt.periodo(m.periodo)) + ' · debe ' + esc(CC.fmt.money2(m.monto)) + '</small></label>' +
                '<input class="input num mesespago__monto" type="text" inputmode="decimal" data-monto data-fmonto="' + i + '" value="' + m.monto.toFixed(2) + '">' +
                '</div>';
            }).join('') + '</div><span class="field__hint" id="pMesesHint">' + esc(aviso) + '</span>';
          // Formatear los campos recién creados con comas y conectar eventos
          cajaMeses.querySelectorAll('[data-fmonto]').forEach(function (inp) {
            var i = Number(inp.getAttribute('data-fmonto'));
            inp.value = lista[i].monto.toFixed(2);
            inp.oninput = function () {
              var cb = cajaMeses.querySelector('[data-fila="' + i + '"]');
              if (cb && !cb.checked && Number(inp.value) > 0) cb.checked = true;
              sumarFilas();
            };
          });
          cajaMeses.querySelectorAll('[data-fila]').forEach(function (cb) { cb.onchange = sumarFilas; });
          var btnTog = cajaMeses.querySelector('#pToggleTodos');
          if (btnTog) {
            btnTog.onclick = function () {
              var cbs = Array.prototype.slice.call(cajaMeses.querySelectorAll('[data-fila]'));
              var marcar = cbs.some(function (cb) { return !cb.checked; });
              cbs.forEach(function (cb) { cb.checked = marcar; });
              sumarFilas();
            };
          }
          sumarFilas();
        }

        function sumarFilas() {
          var total = 0, marcados = 0;
          filasActuales.forEach(function (m, i) {
            var cb = cajaMeses.querySelector('[data-fila="' + i + '"]');
            var inp = cajaMeses.querySelector('[data-fmonto="' + i + '"]');
            if (cb && cb.checked) {
              marcados++;
              total += Math.max(0, Number(inp ? inp.value : m.monto) || 0);
            }
          });
          var btnTog = cajaMeses.querySelector('#pToggleTodos');
          if (btnTog) btnTog.textContent = marcados === filasActuales.length ? 'Desmarcar todos' : 'Marcar todos';
          total = Math.round(total * 100) / 100;
          inMonto.value = total > 0 ? total.toFixed(2) : '';
          var h = cajaMeses.querySelector('#pMesesHint');
          if (selCon.value === 'adeudos') {
            hint.textContent = marcados ? ('Aplicará a ' + marcados + (marcados === 1 ? ' concepto marcado' : ' conceptos marcados')) : 'Marca qué concepto(s) paga';
            if (h) h.textContent = 'Cada cantidad se aplica exactamente a su concepto (si es parcial, el resto queda pendiente en ese mismo concepto).';
          } else {
            hint.textContent = marcados
              ? 'Se aplica al cargo pendiente marcado'
              : 'Cobro nuevo de ' + (NOMBRES_CON[selCon.value] || 'concepto');
            if (h) h.textContent = marcados
              ? 'Se aplica a este cargo pendiente. Si deseas cobrar uno nuevo aparte, desmárcalo y escribe el monto arriba.'
              : 'Sin marcar adeudo: se creará un cobro nuevo de ' + (NOMBRES_CON[selCon.value] || 'este concepto') + ' por el monto de arriba.';
          }
        }

        function esModoAFavor() {
          return selCon.value === 'afavor' || (selCon.value === 'cuota' && selQue.value === 'afavor');
        }

        function pintarSaldoFavor() {
          var u = CC.Store.unidad(selU.value);
          var cuotaU = u ? CC.Model.cuota(u) : 0;
          var m = Math.round((Number(inMonto.value) || 0) * 100) / 100;
          var fechaVal = cuerpo.querySelector('#pFecha').value || CC.per.hoyISO();
          var mesTxt = CC.fmt.periodo(CC.per.de(fechaVal)).toLowerCase();
          var nMeses = cuotaU > 0 && m > 0 ? Math.floor((m + 0.005) / cuotaU) : 0;
          var sobra = cuotaU > 0 && m > 0 ? Math.round((m - nMeses * cuotaU) * 100) / 100 : 0;
          var alcance = nMeses > 0
            ? 'Alcanza para <strong>' + nMeses + (nMeses === 1 ? ' cuota' : ' cuotas') + '</strong> de ' + esc(CC.fmt.money2(cuotaU)) +
              (sobra > 0.005 ? ' y sobran ' + esc(CC.fmt.money2(sobra)) : '') + '.'
            : (cuotaU > 0 ? 'Cuota mensual de esta casa: ' + esc(CC.fmt.money2(cuotaU)) + '.' : '');
          cajaMeses.innerHTML = '<div class="note note--adelanto" style="margin:0"><div>' +
            '<strong>Saldo a favor (sin crear cargos futuros):</strong> ' +
            (m > 0
              ? 'entra <strong>1 solo renglón por ' + esc(CC.fmt.money2(m)) + '</strong> en ' + esc(mesTxt) + ' y la casa queda con <strong>' + esc(CC.fmt.money2(m)) + ' a favor</strong>. ' + alcance + ' '
              : 'escribe arriba el monto completo que dio el vecino (por ejemplo, $18,000.00). ') +
            'Cada mes, cuando des clic en <strong>«Generar cuotas»</strong>, se rebajará ' + esc(CC.fmt.money2(cuotaU || 1500)) + ' solo hasta quedar en $0.00.' +
            '</div></div>';
          hint.textContent = m > 0
            ? ('Queda como saldo a favor de ' + CC.fmt.money2(m) + ' en ' + mesTxt)
            : 'Escribe el monto total que entregó el vecino';
        }

        function actualizarMantenimiento(reproponerDesde) {
          if (selQue.value === 'afavor') {
            wrapDesde.hidden = true;
            wrapMesesN.hidden = true;
            planMant = { items: [], saltados: [], total: 0 };
            filasActuales = [];
            pintarSaldoFavor();
            return;
          }
          wrapDesde.hidden = false;
          if (reproponerDesde) ponerDesdeSugerido();
          var q = selQue.value;
          wrapMesesN.hidden = q !== 'otro';
          var n = q === 'actual' || q === 'adel1' ? 1
            : q === 'otro' ? Math.max(1, Math.min(24, Math.round(Number(inMesesN.value) || 1)))
            : Number(q) || 1;
          var gratis = n === 12 ? (Number(cond.mesesGratisAnualidad) || 0) : 0;
          planMant = planearMantenimiento(selU.value, n, gratis, selDesde.value);
          filasActuales = [];
          inMonto.value = planMant.total.toFixed(2);

          var u = CC.Store.unidad(selU.value);
          var cuotaU = u ? CC.Model.cuota(u) : 0;
          var pendOtros = pendientesCasa(selU.value).filter(function (x) {
            return !planMant.items.some(function (it) { return it.cargoId && it.cargoId === x.cargoId; });
          });
          var pills = planMant.items.map(function (it) {
            return '<span class="mesespago__pill"><span>' + esc(CC.fmt.periodo(it.periodo)) + '</span>' +
              '<b>' + (it.bonificada ? 'Gratis' : esc(CC.fmt.money2(it.monto))) + '</b>' +
              (it.existente ? '<small style="color:var(--muted)">(ya cargado)</small>' : '') + '</span>';
          }).join('');
          var notas = [];
          if (inicioCC && periodo < inicioCC && selDesde.value >= inicioCC) {
            notas.push(CC.fmt.periodo(periodo) + ' ya está en el historial; las cuotas nuevas arrancan en ' + CC.fmt.periodo(inicioCC) + '.');
          }
          if (planMant.saltados.length) {
            notas.push('Ya tenía pagado: ' + planMant.saltados.map(CC.fmt.periodoCorto).join(', ') + ' (no se cobra dos veces).');
          }
          if (gratis) notas.push('Incluye ' + gratis + (gratis === 1 ? ' mes gratis por anualidad.' : ' meses gratis por anualidad.'));
          if (pendOtros.length) {
            var totO = pendOtros.reduce(function (a, x) { return a + x.monto; }, 0);
            notas.push('Esta casa también tiene otros adeudos por ' + CC.fmt.money2(totO) + ' (no se mezclan con este mantenimiento).');
          }
          cajaMeses.innerHTML = '<span class="field__lab">' + (planMant.items.length === 1 ? 'Mes que cubrirá este pago' : 'Meses que cubrirá este pago (' + planMant.items.length + ')') + '</span>' +
            '<div class="mesespago__pills">' + pills + '</div>' +
            (notas.length ? '<span class="field__hint">' + esc(notas.join(' ')) + '</span>' : '');
          hint.textContent = planMant.items.length === 1
            ? ('Cuota de ' + CC.fmt.periodo(planMant.items[0].periodo) + ' · mensual ' + CC.fmt.money2(cuotaU))
            : ('Cubre de ' + CC.fmt.periodoCorto(planMant.items[0].periodo) + ' a ' +
                CC.fmt.periodoCorto(planMant.items[planMant.items.length - 1].periodo));
        }

        function actualizarModo(reproponerDesde) {
          var con = selCon.value;
          var esMant = con === 'cuota';
          var esFav = con === 'afavor';
          wrapQue.hidden = !esMant;
          wrapDesde.hidden = !esMant || selQue.value === 'afavor';
          wrapMesesN.hidden = !esMant || selQue.value !== 'otro';
          wrapOtro.hidden = con !== 'otro';
          // en mantenimiento y saldo a favor el mes lo da la fecha del pago
          cuerpo.querySelector('#pPeriodoWrap').hidden = esMant || esFav;
          planMant = { items: [], saltados: [], total: 0 };
          filasActuales = [];

          if (esFav) {
            if (!(Number(inMonto.value) > 0)) inMonto.value = '';
            pintarSaldoFavor();
            setTimeout(function () { inMonto.focus(); }, 0);
            return;
          }
          if (con === 'adeudos') {
            var pend = pendientesCasa(selU.value);
            pintarFilas(pend, 'Marca los conceptos que paga (puedes editar el monto si es abono parcial)',
              'Cada cantidad se aplica exactamente a su concepto.');
            if (cvActual && cvActual.siguiente) inMonto.value = cvActual.siguiente.monto.toFixed(2);
            return;
          }
          if (esMant) {
            actualizarMantenimiento(reproponerDesde !== false);
            return;
          }
          // Concepto separado (Recargo, TAG, Renta de terraza, Multa, etc.)
          var pendTipo = pendientesCasa(selU.value).filter(function (x) { return x.tipo === con; });
          if (pendTipo.length) {
            pintarFilas(pendTipo, 'Cargos pendientes de ' + (NOMBRES_CON[con] || 'este concepto'),
              'Se aplica a este cargo pendiente. Si deseas cobrar uno nuevo aparte, desmárcalo y escribe el monto arriba.');
          } else {
            cajaMeses.innerHTML = '<span class="field__hint">Cobro separado de <b>' + esc(NOMBRES_CON[con] || 'este concepto') +
              '</b>: se registra solo en este concepto y no toca las cuotas de mantenimiento ni otros adeudos.</span>';
            inMonto.value = '';
            hint.textContent = 'Escribe el monto recibido por ' + (NOMBRES_CON[con] || 'este concepto').toLowerCase();
            if (con === 'otro') setTimeout(function () { inOtro.focus(); }, 0);
          }
        }

        // Si el usuario edita el monto arriba y solo hay 1 fila marcada, mantener sincronizado ese abono parcial
        inMonto.addEventListener('input', function () {
          if (esModoAFavor()) { pintarSaldoFavor(); return; }
          if (!filasActuales.length) return;
          var marcados = [];
          filasActuales.forEach(function (m, i) {
            var cb = cajaMeses.querySelector('[data-fila="' + i + '"]');
            if (cb && cb.checked) marcados.push(i);
          });
          if (marcados.length === 1) {
            var idx = marcados[0];
            var v = Number(inMonto.value) || 0;
            var inp = cajaMeses.querySelector('[data-fmonto="' + idx + '"]');
            if (inp && v > 0) inp.value = Math.min(v, filasActuales[idx].monto).toFixed(2);
          }
        });

        /* Inicialización */
        llenarConceptos(false);
        pistaCasa();
        actualizarModo(true);
        setTimeout(function () { cuerpo.scrollTop = 0; }, 0);

        selCon.onchange = function () { actualizarModo(true); };
        selQue.onchange = function () { actualizarMantenimiento(true); };
        selDesde.onchange = function () { actualizarMantenimiento(false); };
        inMesesN.oninput = function () { actualizarMantenimiento(false); };
        cuerpo.querySelector('#pFecha').onchange = function () { if (esModoAFavor()) pintarSaldoFavor(); };
        selMetodo.onchange = function () { selCuenta.value = selMetodo.value === 'Efectivo' ? 'caja' : 'banco'; };
        selU.onchange = function () {
          llenarConceptos(false);
          pistaCasa();
          actualizarModo(true);
        };
        cuerpo.querySelector('#pCancel').onclick = CC.ui.cerrarModal;

        cuerpo.querySelector('#pOk').onclick = function () {
          var monto = Number(inMonto.value);
          if (!(monto > 0)) { CC.ui.toast('Captura un monto mayor a cero', 'crit'); inMonto.focus(); return; }
          var con = selCon.value;
          var fechaP = cuerpo.querySelector('#pFecha').value || CC.per.hoyISO();
          var perPago = cuerpo.querySelector('#pPeriodo').value;

          // Reunir filas marcadas (adeudos pendientes o cargo pendiente del concepto elegido)
          var filasMarcadas = [];
          if (filasActuales.length) {
            filasActuales.forEach(function (m, i) {
              var cb = cajaMeses.querySelector('[data-fila="' + i + '"]');
              var inp = cajaMeses.querySelector('[data-fmonto="' + i + '"]');
              if (cb && cb.checked) {
                var val = Number(inp ? inp.value : m.monto) || 0;
                if (val > 0.005) filasMarcadas.push({ cargoId: m.cargoId, periodo: m.periodo, monto: Math.round(val * 100) / 100 });
              }
            });
          }
          if (con === 'adeudos' && !filasMarcadas.length) {
            CC.ui.toast('Marca al menos un concepto que paga, o elige otro concepto arriba', 'crit');
            return;
          }
          var esSaldoFavor = esModoAFavor();
          var esNuevoSeparado = !esSaldoFavor && con !== 'adeudos' && con !== 'cuota' && !filasMarcadas.length;
          var nombreNuevo = con === 'otro' ? inOtro.value.trim() : (NOMBRES_CON[con] || 'Cargo');
          if (esNuevoSeparado && !nombreNuevo) {
            CC.ui.toast('Escribe qué concepto paga', 'crit'); inOtro.focus(); return;
          }

          // En saldo a favor el periodo del movimiento es el mes en que realmente entró el dinero (fecha del pago)
          if (esSaldoFavor) perPago = CC.per.de(fechaP);

          // Ningún mes tocado puede estar cerrado
          var tocados = [CC.per.de(fechaP), perPago];
          if (con === 'cuota' && !esSaldoFavor) tocados = tocados.concat(planMant.items.filter(function (x) { return !x.existente; }).map(function (x) { return x.periodo; }));
          var cerrado = tocados.filter(function (x) { return CC.Store.mesCerrado(x); })[0];
          if (cerrado) {
            CC.ui.toast('El mes de ' + CC.fmt.periodo(cerrado) + ' ya está cerrado. Cambia la fecha o el periodo, ' +
              'o pide al comité que lo reabra en Reportes.', 'crit');
            return;
          }

          var aplica = [], creoCargos = [];   // los cargos que nacen con este pago: si se elimina, se van con él
          var notaAuto = '';

          if (esSaldoFavor) {
            notaAuto = 'Saldo a favor / Pago adelantado';
          } else if (con === 'cuota') {
            var nuevos = [];
            var mapNuevo = {};
            planMant.items.forEach(function (it, idx) {
              if (!it.existente) {
                var obj = {
                  unidadId: selU.value, periodo: it.periodo, tipo: 'cuota',
                  concepto: 'Cuota de mantenimiento ' + CC.fmt.periodo(it.periodo) + (it.bonificada ? ' — bonificada por pago anual' : ''),
                  monto: it.monto,
                  fechaVence: CC.per.vence(it.periodo, cond.diaVencimiento)
                };
                nuevos.push(obj);
                mapNuevo[idx] = obj;
              }
            });
            if (nuevos.length) CC.Store.agregarCargos(nuevos);
            creoCargos = nuevos.map(function (c) { return c.id; });
            var bolsa = monto;
            planMant.items.forEach(function (it, idx) {
              if (!(it.monto > 0.005) || !(bolsa > 0.005)) return;
              var cid = it.existente ? it.cargoId : mapNuevo[idx].id;
              var t = Math.min(bolsa, it.monto);
              aplica.push({ cargoId: cid, monto: Math.round(t * 100) / 100 });
              bolsa = Math.max(0, Math.round((bolsa - t) * 100) / 100);
            });
            if (planMant.items.length > 1) {
              notaAuto = (planMant.items.length >= 12 ? 'Anualidad ' : 'Pago adelantado ') +
                CC.fmt.periodoCorto(planMant.items[0].periodo) + ' – ' +
                CC.fmt.periodoCorto(planMant.items[planMant.items.length - 1].periodo);
            } else if (selQue.value === 'adel1' && planMant.items.length === 1) {
              notaAuto = 'Pago adelantado ' + CC.fmt.periodo(planMant.items[0].periodo);
            }
          } else if (filasMarcadas.length) {
            aplica = filasMarcadas.map(function (f) { return { cargoId: f.cargoId, monto: f.monto }; });
          } else if (esNuevoSeparado) {
            var cNuevo = CC.Store.agregarCargo({
              unidadId: selU.value, periodo: perPago, tipo: con,
              concepto: nombreNuevo + ' — ' + CC.fmt.periodo(perPago),
              monto: monto, fechaVence: fechaP
            });
            creoCargos = [cNuevo.id];
            aplica = [{ cargoId: cNuevo.id, monto: monto }];
          }

          var pago = CC.Store.agregarPago({
            unidadId: selU.value,
            monto: monto,
            fecha: fechaP,
            periodo: perPago,
            metodo: selMetodo.value,
            cuenta: selCuenta.value,
            referencia: cuerpo.querySelector('#pRef').value.trim(),
            convenioId: cvActual && cvCheck.checked ? cvActual.convenio.id : null,
            nota: cuerpo.querySelector('#pNota').value.trim() || notaAuto,
            aplica: aplica.length ? aplica : undefined,
            creoCargos: creoCargos
          });
          CC.vistas.cobranza.pagoListo(pago.id);
        };
      });
  }
};
