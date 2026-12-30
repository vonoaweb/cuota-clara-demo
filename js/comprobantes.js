/* comprobantes.js — los documentos que se descargan en PDF.
 *
 * El recibo de cada pago de cuota, los recibos de caja chica, el recibo de un
 * proveedor (el del jardinero) y el convenio de pago para firmar. Todos llevan
 * el mismo encabezado del condominio, folio y la cantidad con letra, como los
 * recibos de papel que ya conocen.
 */
window.CC = window.CC || {};

CC.Comprobantes = (function () {
  var TINTA = '#111A22', TINTA2 = '#37495A', GRIS = '#66798A', LINEA = '#C3CED7',
    ACENTO = '#1B3A5C', SUAVE = '#E4EBF2', CLARO = '#D6E2EE', CEBRA = '#F5F8FB', BIEN = '#1A6E45', MAL = '#9C2F28';
  var M = 36;                 // margen
  var DER = 612 - M - 158;    // columna derecha de los recibos (total y firma)

  function folio(prefijo, n) { return prefijo + String(n || 0).padStart(4, '0'); }

  function recortar(doc, t, ancho, o) {
    t = String(t || '');
    if (doc.medir(t, o) <= ancho) return t;
    while (t.length > 1 && doc.medir(t + '…', o) > ancho) t = t.slice(0, -1);
    return t + '…';
  }

  /* ---------- Piezas comunes ---------- */

  /** El logo del condominio (Ajustes), listo para el PDF; null si no tiene. */
  var logoListo = { src: null, img: null };
  function cargarLogo() {
    var src = CC.Store.condominio().logo || null;
    if (src === logoListo.src) return Promise.resolve(logoListo.img);
    return CC.PDF.jpeg(src, { ladoMax: 500, calidad: 0.92 }).then(function (img) {
      logoListo = { src: src, img: img };
      return img;
    });
  }

  function encabezado(doc, tipo, fol, fecha, logo) {
    var c = CC.Store.condominio();
    doc.rect(0, 0, doc.ancho, 5, { relleno: ACENTO });
    var x0 = M;
    if (logo) { var caja = doc.imagen(logo, M, M - 4, 64, 40, { alinear: 'izq' }); x0 = M + caja.w + 10; }
    var anchoNom = 390 - (x0 - M);
    doc.texto(recortar(doc, c.nombre || 'Condominio', anchoNom, { tam: 14, negrita: true }), x0, M + 10,
      { tam: 14, negrita: true, color: TINTA });
    var l2 = [c.direccion, c.ciudad].filter(Boolean).join(', ');
    var l3 = [c.telefono ? 'Tel. ' + c.telefono : '', c.email].filter(Boolean).join(' · ');
    if (l2) doc.texto(recortar(doc, l2, anchoNom, { tam: 8.5 }), x0, M + 24, { tam: 8.5, color: GRIS });
    if (l3) doc.texto(recortar(doc, l3, anchoNom, { tam: 8.5 }), x0, M + 35, { tam: 8.5, color: GRIS });
    var X = doc.ancho - M;
    doc.texto(tipo.toUpperCase(), X, M + 8, { tam: 8, negrita: true, color: ACENTO, alinear: 'der' });
    // "P-0012" lleva la palabra Folio; "Casa 12" o "Noviembre 2026" van tal cual
    doc.texto((/^([A-Z]{1,2}-)?\d+$/.test(fol) ? 'Folio ' : '') + fol, X, M + 23, { tam: 13, negrita: true, color: TINTA, alinear: 'der' });
    doc.texto('Fecha: ' + CC.fmt.fechaCorta(fecha), X, M + 35, { tam: 8.5, color: GRIS, alinear: 'der' });
    doc.linea(M, M + 45, doc.ancho - M, M + 45, { grosor: 1.1, color: TINTA });
    return M + 45;
  }

  /** Etiqueta chica a la izquierda y el valor al lado. Devuelve la y siguiente. */
  function dato(doc, y, etiqueta, valor, o) {
    o = o || {};
    var tam = o.tam || 10;
    doc.texto(etiqueta.toUpperCase(), M, y, { tam: 6.8, negrita: true, color: GRIS });
    var y2 = doc.parrafo(valor || '—', M + 88, y, o.ancho || (DER - 18 - M - 88),
      { tam: tam, negrita: o.negrita, color: o.color || TINTA, interlineado: tam * 1.35 });
    doc.linea(M, y2 - 4, DER - 18, y2 - 4, { grosor: 0.35, color: LINEA });
    return y2 + 3 + (o.despues === undefined ? 5 : o.despues);
  }

  function cajaTotal(doc, y, etiqueta, monto) {
    doc.rect(DER, y, 158, 56, { relleno: ACENTO, radio: 6 });
    doc.texto(etiqueta.toUpperCase(), DER + 12, y + 16, { tam: 6.8, negrita: true, color: CLARO });
    doc.texto(CC.fmt.money2(monto), DER + 146, y + 42, { tam: 18, negrita: true, color: '#FFFFFF', alinear: 'der' });
    return y + 56;
  }

  /** Al vecino no le dice nada el nombre del programa de antes. */
  function sinOrigen(t) { return String(t || '').replace(/\ben CondoVive\b/gi, 'en el sistema anterior').replace(/\bCondoVive\s+(?=[A-Z]-?\d)/gi, '').replace(/\bCondoVive\b/gi, 'sistema anterior'); }
  /** «Mantenimiento Octubre 2026 1,500 RECARGOS RECARGOS OCTUBRE 100» → «Mantenimiento Octubre 2026 · RECARGOS OCTUBRE» (los montos van en el desglose). */
  function conceptoLimpio(t, montos) {
    t = ' ' + String(t || '').replace(/\s+/g, ' ') + ' ';
    montos.forEach(function (m) {
      var con = CC.fmt.money2(m).replace('$', ''), sin = con.replace(/\.00$/, ''), k = [con, sin, sin.replace(/,/g, '')];
      for (var i = 0; i < k.length; i++) { var j = t.indexOf(' ' + k[i] + ' '); if (j >= 0) { t = t.slice(0, j) + ' · ' + t.slice(j + k[i].length + 2); break; } }
    });
    t = t.replace(/(^|\s)([^\s·]+)\s+\2(?=\s|$)/gi, '$1$2').replace(/\s+/g, ' ').replace(/(\s·)+(?=\s·|\s*$)/g, '').replace(/^\s*·?\s*/, '').trim();
    return t;
  }

  function firma(doc, x, yLinea, ancho, img, nombre, rol) {
    if (img) doc.imagen(img, x + 8, yLinea - 46, ancho - 16, 42, { abajo: true });
    doc.linea(x, yLinea, x + ancho, yLinea, { grosor: 0.7, color: TINTA2 });
    doc.texto(rol, x + ancho / 2, yLinea + 11, { tam: 7.5, color: GRIS, alinear: 'centro' });
    if (nombre) {
      doc.texto(recortar(doc, nombre, ancho, { tam: 8.5, negrita: true }), x + ancho / 2, yLinea + 22,
        { tam: 8.5, negrita: true, color: TINTA, alinear: 'centro' });
    }
  }

  function pie(doc, texto) {
    doc.linea(M, doc.alto - 30, doc.ancho - M, doc.alto - 30, { grosor: 0.4, color: LINEA });
    doc.texto(texto, M, doc.alto - 19, { tam: 7, color: GRIS });
    doc.texto('Cuota Clara', doc.ancho - M, doc.alto - 19, { tam: 7, color: GRIS, alinear: 'der' });
  }

  /** Lee una imagen guardada (firma o foto) y la deja lista para el PDF. */
  function imagen(id, inline, opc) {
    var origen = inline ? Promise.resolve(inline) : (id ? CC.Archivos.leer(id) : Promise.resolve(null));
    return origen.then(function (dataURL) { return CC.PDF.jpeg(dataURL, opc); });
  }

  /* ---------- Recibo de pago de cuota (para el vecino) ---------- */

  function reciboPago(pagoId) {
    return cargarLogo().then(function (logo) { return reciboPagoDoc(pagoId, logo); });
  }

  function reciboPagoDoc(pagoId, logo) {
    var d = CC.Model.datosRecibo(pagoId);
    if (!d) return Promise.reject(new Error('No se encontró el pago.'));
    var p = d.pago, u = d.unidad || { clave: '—', propietario: '' };
    var c = CC.Store.condominio();
    var fol = folio('P-', p.folio);
    var doc = CC.PDF.nuevo({ ancho: 612, alto: 396, titulo: 'Recibo ' + fol + ' · Casa ' + u.clave });

    var top = encabezado(doc, 'Recibo de pago', fol, p.fecha, logo);
    var y = top + 24;
    var anchoValor = DER - 18 - M - 88;

    y = dato(doc, y, 'Recibimos de', u.propietario + (u.inquilino ? ' (habita: ' + u.inquilino + ')' : ''), { negrita: true });
    y = dato(doc, y, 'Casa', u.clave + (u.calle ? ' · ' + u.calle : ''));
    y = dato(doc, y, 'La cantidad de', CC.fmt.letras(p.monto), { tam: 8.5, despues: 8 });

    doc.texto('POR CONCEPTO DE', M, y, { tam: 6.8, negrita: true, color: GRIS });
    var lineas = d.lineas.length ? d.lineas : (d.aFavor > 0.005 ? [] : [{ concepto: 'Pago a cuenta', monto: p.monto, completo: true }]);
    var MAX = 5;
    lineas.slice(0, MAX).forEach(function (l) {
      var txt = l.concepto + (l.completo ? '' : ' (abono)');
      doc.texto(recortar(doc, txt, anchoValor - 74, { tam: 9 }), M + 88, y, { tam: 9, color: TINTA });
      doc.texto(CC.fmt.money2(l.monto), DER - 18, y, { tam: 9, color: TINTA, alinear: 'der' });
      y += 13;
    });
    if (lineas.length > MAX) {
      var resto = lineas.slice(MAX).reduce(function (a, l) { return a + l.monto; }, 0);
      doc.texto('y ' + (lineas.length - MAX) + ' conceptos más', M + 88, y, { tam: 9, color: GRIS });
      doc.texto(CC.fmt.money2(resto), DER - 18, y, { tam: 9, color: GRIS, alinear: 'der' });
      y += 13;
    }
    if (d.aFavor > 0.005) {
      doc.texto('Saldo a favor (se descuenta solo cada mes)', M + 88, y, { tam: 9, color: TINTA });
      doc.texto(CC.fmt.money2(d.aFavor), DER - 18, y, { tam: 9, color: TINTA, alinear: 'der' });
      y += 13;
    }
    doc.linea(M, y - 4, DER - 18, y - 4, { grosor: 0.35, color: LINEA });
    y += 8;
    y = dato(doc, y, 'Forma de pago', [p.metodo, p.referencia ? 'referencia ' + sinOrigen(p.referencia) : ''].filter(Boolean).join(' · '), { tam: 9.5 });
    if (d.convenio) {
      y = dato(doc, y, 'Convenio', 'Abono al convenio ' + folio('CV-', d.convenio.convenio.folio) + ': ' +
        d.convenio.pagadas + ' de ' + d.convenio.plan.length + ' parcialidades cubiertas', { tam: 9 });
    }
    if (p.nota) dato(doc, y, 'Nota', sinOrigen(p.nota), { tam: 9 });

    var yb = cajaTotal(doc, top + 14, 'Total recibido', p.monto);
    var sd = d.saldoDespues;
    doc.texto('SALDO DESPUÉS DE ESTE PAGO', DER, yb + 20, { tam: 6.8, negrita: true, color: GRIS });
    doc.texto(sd > 0.005 ? CC.fmt.money2(sd) + ' pendiente' : sd < -0.005 ? CC.fmt.money2(-sd) + ' a favor' : 'Al corriente',
      DER, yb + 35, { tam: 11, negrita: true, color: sd > 0.005 ? MAL : BIEN });

    firma(doc, DER, 318, 158, null, c.administrador || 'Administración', 'Recibió por la administración');
    pie(doc, (p.cancelado ? 'CANCELADO' + (p.motivoCancelacion ? ': ' + p.motivoCancelacion : '') + '. ' : '') +
      'Consérvelo como comprobante de su pago. Generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');

    return Promise.resolve({ doc: doc, nombre: CC.PDF.nombreArchivo('Recibo ' + fol + ' Casa ' + u.clave) });
  }

  /** El mensaje que acompaña al recibo cuando se manda por WhatsApp. */
  function textoReciboPago(pagoId, nombre) {
    var d = CC.Model.datosRecibo(pagoId);
    if (!d) return '';
    var p = d.pago, u = d.unidad || {}, c = CC.Store.condominio();
    var quien = nombre || (u.inquilino || u.propietario || '').split(' ')[0];
    var sd = d.saldoDespues;
    return [
      'Hola ' + quien + ', le confirmamos que recibimos su pago de ' + CC.fmt.money2(p.monto) +
        ' del ' + CC.fmt.fecha(p.fecha) + ' para la casa ' + u.clave + '.',
      '',
      'Recibo folio ' + folio('P-', p.folio),
      'Se aplicó a: ' + (d.lineas.length
        ? d.lineas.map(function (l) { return l.concepto + (l.completo ? '' : ' (abono)'); }).join('; ')
        : (d.aFavor > 0.005 ? 'saldo a favor (se descuenta solo cada mes)' : 'pago a cuenta')),
      'Saldo después del pago: ' + (sd > 0.005 ? CC.fmt.money2(sd) : sd < -0.005 ? CC.fmt.money2(-sd) + ' a favor' : 'al corriente'),
      '',
      'Gracias. ' + (c.administrador || 'La administración') + ', ' + c.nombre + '.'
    ].join('\n');
  }

  /* ---------- Recibos de caja chica y de proveedor ---------- */

  /**
   * Recibo de media carta con datos a la izquierda, total y foto a la derecha
   * y una o dos firmas abajo.
   */
  function reciboSimple(cfg) {
    return Promise.all([
      cfg.firmaImg || Promise.resolve(null),
      cfg.fotoImg || Promise.resolve(null),
      cargarLogo()
    ]).then(function (imgs) {
      var doc = CC.PDF.nuevo({ ancho: 612, alto: 396, titulo: cfg.titulo });
      var top = encabezado(doc, cfg.tipo, cfg.folio, cfg.fecha, imgs[2]);
      var y = top + 24;
      cfg.filas.forEach(function (f) {
        if (f[1]) y = dato(doc, y, f[0], f[1], f[2]);
      });

      var yb = cajaTotal(doc, top + 14, cfg.totalEtiqueta, cfg.monto);
      if (imgs[1]) {
        doc.texto('EVIDENCIA', DER, yb + 18, { tam: 6.8, negrita: true, color: GRIS });
        doc.imagen(imgs[1], DER, yb + 24, 158, 112, { alinear: 'izq' });
      }

      if (cfg.firmaIzq) firma(doc, M, 318, 190, cfg.firmaIzq.conImagen ? imgs[0] : null, cfg.firmaIzq.nombre, cfg.firmaIzq.rol);
      if (cfg.firmaDer) firma(doc, DER, 318, 158, cfg.firmaDer.conImagen ? imgs[0] : null, cfg.firmaDer.nombre, cfg.firmaDer.rol);
      pie(doc, cfg.pie || ('Generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.'));
      return { doc: doc, nombre: CC.PDF.nombreArchivo(cfg.archivo) };
    });
  }

  function cuentaNombre(id) { var c = CC.Store.cuenta(id || 'banco'); return c ? c.nombre : 'Banco'; }

  /* ---------- Recibo de egreso ---------- */

  /**
   * El recibo de cada egreso, con el mismo formato que el recibo de pago (la
   * tabla tipo CondoVive confundió al cliente; Fernando, 27-oct). Lleva lo que
   * pidió la administración de Mallorca en sus notas: folio, quién recibió el
   * dinero (con su firma), quién lo autorizó, quién lo revisó y, si lo hay, el
   * comprobante (la nota, el ticket o la factura) en la mitad de abajo de la hoja.
   */
  function reciboEgreso(gastoId) {
    var g = CC.Store.gasto(gastoId);
    if (!g) return Promise.reject(new Error('No se encontró el egreso.'));
    return Promise.all([
      cargarLogo(),
      imagen(g.firmaId, g.firmaInline, { ladoMax: 640, escalaMax: 3 }),
      g.fotoId ? imagen(g.fotoId, null, { ladoMax: 1100 }) : Promise.resolve(null)
    ]).then(function (imgs) { return documentoEgreso(g, imgs[0], imgs[1], imgs[2]); });
  }

  function documentoEgreso(g, logo, firmaImg, fotoImg) {
    var c = CC.Store.condominio();
    var fol = folio('E-', g.folioE);
    var cancel = g.estado === 'cancelado';
    // Carta vertical (Mallorca, 13-nov: "que sea vertical"); el comprobante, si hay, va abajo
    var doc = CC.PDF.nuevo({ ancho: 612, alto: 792, titulo: 'Recibo ' + fol + ' · ' + g.concepto });
    var top = encabezado(doc, 'Recibo de egreso', fol, g.fecha, logo);
    var y = top + 24;
    y = dato(doc, y, 'Proveedor', g.proveedor, { negrita: true });
    y = dato(doc, y, 'La cantidad de', CC.fmt.letras(g.monto), { tam: 8.5, despues: 8 });
    y = dato(doc, y, 'Por concepto de', g.concepto, { negrita: true });
    y = dato(doc, y, 'Categoría', g.categoria);
    y = dato(doc, y, 'Forma de pago', [g.metodo, g.referencia ? 'referencia ' + g.referencia : ''].filter(Boolean).join(' · '), { tam: 9.5 });
    y = dato(doc, y, 'Autorizó', g.autorizo, { negrita: true });
    if (g.nota) dato(doc, y, 'Nota', g.nota, { tam: 9 });

    var yb = cajaTotal(doc, top + 14, 'Total pagado', g.monto);
    if (cancel) {
      doc.texto('CANCELADO', DER, yb + 20, { tam: 6.8, negrita: true, color: MAL });
      doc.parrafo(g.motivoCancelacion || 'Conserva su folio, pero no cuenta en los egresos.', DER, yb + 34, 158,
        { tam: 9, color: MAL });
    }

    // Se firma en papel: la línea con el nombre de quien recibe
    firma(doc, DER, 318, 158, null, g.proveedor, 'Recibí conforme');
    if (g.identificacion) doc.texto('Identificación: ' + g.identificacion, DER + 79, 351, { tam: 7, color: GRIS, alinear: 'centro' });

    if (fotoImg) {
      doc.linea(M, 384, doc.ancho - M, 384, { grosor: 0.5, color: LINEA, punteada: true });
      doc.texto('COMPROBANTE DEL EGRESO ' + fol + ' (NOTA, TICKET O FACTURA)', M, 404, { tam: 6.8, negrita: true, color: GRIS });
      doc.imagen(fotoImg, M, 414, doc.ancho - 2 * M, doc.alto - 46 - 414);
    }

    pie(doc, (cancel ? 'CANCELADO' + (g.motivoCancelacion ? ': ' + g.motivoCancelacion : '') + '. ' : '') +
      'Comprobante de egreso. Generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');
    return { doc: doc, nombre: CC.PDF.nombreArchivo('Recibo ' + fol + ' ' + g.concepto) };
  }

  /** Recibo de un ingreso que no es cuota (tarjeta de acceso, multa en efectivo). */
  function reciboIngreso(ingresoId) {
    var i = CC.Store.ingreso(ingresoId);
    if (!i) return Promise.reject(new Error('No se encontró el ingreso.'));
    var c = CC.Store.condominio();
    var casa = i.unidadId ? CC.Store.unidad(i.unidadId) : null;
    var fol = folio('I-', i.folio);
    return reciboSimple({
      tipo: 'Recibo de ingreso', folio: fol, fecha: i.fecha,
      titulo: 'Recibo ' + fol + ' · ' + i.concepto,
      archivo: 'Recibo ' + fol + ' ' + i.concepto,
      filas: [
        ['Recibimos de', (i.nombre || '') + (casa ? ' · casa ' + casa.clave : ''), { negrita: true }],
        ['La cantidad de', CC.fmt.letras(i.monto), { tam: 8.5, despues: 8 }],
        ['Por concepto de', i.concepto, { negrita: true }],
        ['Forma de pago', [i.metodo, cuentaNombre(i.cuenta), i.referencia].filter(Boolean).join(' · ')],
        ['Nota', i.nota, { tam: 9 }]
      ],
      totalEtiqueta: 'Cantidad recibida', monto: i.monto,
      firmaImg: imagen(i.firmaId, i.firmaInline, { ladoMax: 640, escalaMax: 3 }),
      firmaIzq: { rol: 'Entregó', nombre: i.nombre, conImagen: true },
      firmaDer: { rol: 'Recibió por la administración', nombre: c.administrador || 'Administración' }
    });
  }

  /** Póliza de traspaso: el depósito del efectivo de la caja al banco, con su ficha. */
  function polizaTraspaso(traspasoId) {
    var t = CC.Store.traspaso(traspasoId);
    if (!t) return Promise.reject(new Error('No se encontró el traspaso.'));
    var c = CC.Store.condominio();
    var fol = folio('T-', t.folio);
    return reciboSimple({
      tipo: 'Póliza de traspaso', folio: fol, fecha: t.fecha,
      titulo: 'Traspaso ' + fol, archivo: 'Poliza de traspaso ' + fol,
      filas: [
        ['De la cuenta', cuentaNombre(t.de), { negrita: true }],
        ['A la cuenta', cuentaNombre(t.a), { negrita: true }],
        ['La cantidad de', CC.fmt.letras(t.monto), { tam: 8.5, despues: 8 }],
        ['Ficha o referencia', t.referencia],
        ['Nota', t.nota, { tam: 9 }]
      ],
      totalEtiqueta: 'Monto traspasado', monto: t.monto,
      firmaIzq: { rol: 'Hizo el traspaso', nombre: c.administrador || 'Administración' },
      firmaDer: { rol: 'Revisó', nombre: '' },
      pie: (t.cancelado ? 'CANCELADO. ' : '') + 'Póliza de traspaso entre cuentas. Generada el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.'
    });
  }

  /** El recibo de un movimiento de antes de empezar: ref = "ing-12", "egr-3" o "tra-0". Lleva el folio que ya tenía. */
  function reciboHistorico(ref) {
    var p = String(ref).split('-'), mv = CC.Store.movimientosCondoVive() || {};
    var x = ({ ing: mv.ingresos, egr: mv.egresos, tra: mv.traspasos }[p[0]] || [])[Number(p[1])];
    if (!x) return Promise.reject(new Error('No se encontró ese movimiento.'));
    var adm = CC.Store.condominio().administrador || 'Administración', fol = String(x.folio || '') || 'S/F';
    var letras = ['La cantidad de', CC.fmt.letras(x.monto), { tam: 8.5, despues: 8 }];
    var nota = 'Movimiento registrado en el sistema anterior con este folio. Generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.';
    if (p[0] === 'tra') {
      return reciboSimple({ tipo: 'Póliza de traspaso', folio: fol, fecha: x.fecha, titulo: 'Traspaso ' + fol, archivo: 'Poliza de traspaso ' + fol,
        filas: [['De la cuenta', cuentaNombre(x.de), { negrita: true }], ['A la cuenta', cuentaNombre(x.a), { negrita: true }], letras, ['Concepto', x.concepto]],
        totalEtiqueta: 'Monto traspasado', monto: x.monto, firmaIzq: { rol: 'Hizo el traspaso', nombre: adm }, firmaDer: { rol: 'Revisó', nombre: '' }, pie: nota });
    }
    if (p[0] === 'egr') {
      return reciboSimple({ tipo: 'Recibo de egreso', folio: fol, fecha: x.fecha, titulo: 'Recibo de egreso ' + fol, archivo: 'Recibo de egreso ' + fol + ' ' + (x.concepto || ''),
        filas: [['Proveedor', x.proveedor, { negrita: true }], letras, ['Por concepto de', x.concepto, { negrita: true }], ['Categoría', x.categoria],
          ['Forma de pago', [x.forma, cuentaNombre(x.cuenta)].filter(Boolean).join(' · ')]],
        totalEtiqueta: 'Total pagado', monto: x.monto, firmaDer: { rol: 'Recibí conforme', nombre: x.proveedor || '' }, pie: 'Comprobante de egreso. ' + nota });
    }
    var u = CC.Store.unidades().filter(function (k) { return String(k.clave) === String(x.casa); })[0];
    var partes = CC.Model.desglosarIngreso(x.concepto, x.monto);
    return reciboSimple({ tipo: 'Recibo de pago', folio: fol, fecha: x.fecha, titulo: 'Recibo ' + fol + ' · Casa ' + (x.casa || ''), archivo: 'Recibo ' + fol + ' Casa ' + (x.casa || ''),
      filas: [['Recibimos de', u ? u.propietario || u.inquilino : '', { negrita: true }], ['Casa', x.casa ? String(x.casa) : ''], letras,
        ['Por concepto de', conceptoLimpio(x.concepto, partes.map(function (k) { return k.monto; })) || x.concepto, { tam: 9 }],
        ['Desglose', partes.length > 1 ? partes.map(function (k) { return k.concepto + ' ' + CC.fmt.money2(k.monto); }).join(' · ') : '', { tam: 9 }],
        ['Forma de pago', [x.forma, cuentaNombre(x.cuenta)].filter(Boolean).join(' · ')]],
      totalEtiqueta: 'Total recibido', monto: x.monto, firmaDer: { rol: 'Recibió por la administración', nombre: adm }, pie: 'Consérvelo como comprobante de su pago. ' + nota });
  }

  /** El recibo de cualquier renglón: tipo de movimiento y su id (o "hist" y su lugar). */
  function deMovimiento(tipo, id) {
    return tipo === 'hist' ? reciboHistorico(id) : tipo === 'egreso' ? reciboEgreso(id) : tipo === 'ingreso' ? reciboIngreso(id)
      : tipo === 'traspaso' ? polizaTraspaso(id) : reciboPago(id);
  }

  /* ---------- Convenio de pago (carta, para firmar) ---------- */

  function convenio(convenioId) {
    return cargarLogo().then(function (logo) { return convenioDoc(convenioId, logo); });
  }

  function convenioDoc(convenioId, logo) {
    var cv = CC.Store.convenio(convenioId);
    if (!cv) return Promise.reject(new Error('No se encontró el convenio.'));
    var e = CC.Model.estadoConvenio(cv);
    var u = CC.Store.unidad(cv.unidadId) || { clave: '—', propietario: '' };
    var c = CC.Store.condominio();
    var fol = folio('CV-', cv.folio);
    var doc = CC.PDF.nuevo({ titulo: 'Convenio ' + fol + ' · Casa ' + u.clave });
    var ancho = doc.ancho - 2 * M;
    var LIMITE = doc.alto - 56;

    var y = encabezado(doc, 'Convenio de pago', fol, cv.fecha, logo) + 34;
    doc.texto('Convenio de pago en parcialidades', M, y, { tam: 15, negrita: true, color: TINTA });
    y += 22;
    y = doc.parrafo('En ' + (c.ciudad || '________') + ', a ' + CC.fmt.fechaLarga(cv.fecha) + ', ' +
      (c.administrador || 'la administración') + ' de ' + c.nombre + ' y ' + (u.propietario || '________') +
      ', propietario(a) de la casa ' + u.clave + ', acuerdan lo siguiente:', M, y, ancho, { tam: 10, color: TINTA2 }) + 8;

    var periodoTxt = cv.cada === 'quincena' ? 'quincenales' : 'mensuales';
    [
      ['Adeudo', 'Al ' + CC.fmt.fechaLarga(cv.fecha) + ' la casa ' + u.clave + ' debe ' + CC.fmt.money2(cv.adeudo) +
        ' (' + CC.fmt.letras(cv.adeudo) + ')' + (cv.detalle ? ', ' + cv.detalle : '') + '.'],
      ['Forma de pago', 'El adeudo se cubre en ' + e.plan.length + ' parcialidades ' + periodoTxt +
        ' en las fechas de la tabla. Cada pago se registra y se entrega su recibo.'],
      ['Cuota del mes', 'Además de las parcialidades, la casa sigue pagando su cuota de mantenimiento de cada mes en su fecha normal.'],
      ['Recargos', 'Mientras el convenio se cumpla, la administración no aplicará recargos por mora sobre este adeudo.'],
      ['Si no se cumple', 'Si se atrasan dos parcialidades, el convenio queda sin efecto y el saldo pendiente se cobra conforme al reglamento interno.']
    ].forEach(function (cl, i) {
      doc.texto((i + 1) + '. ' + cl[0], M, y, { tam: 9.5, negrita: true, color: TINTA });
      y = doc.parrafo(cl[1], M + 14, y + 13, ancho - 14, { tam: 9.2, color: TINTA2 }) + 4;
    });
    if (cv.nota) y = doc.parrafo('Nota: ' + cv.nota, M, y + 2, ancho, { tam: 9, color: GRIS }) + 4;

    function cabeceraTabla() {
      doc.rect(M, y, ancho, 20, { relleno: SUAVE });
      var o = { tam: 7.2, negrita: true, color: ACENTO };
      doc.texto('NO.', M + 10, y + 13, o);
      doc.texto('FECHA', M + 50, y + 13, o);
      doc.texto('MONTO', M + 250, y + 13, Object.assign({ alinear: 'der' }, o));
      doc.texto('PAGADA', M + 300, y + 13, o);
      doc.texto('FIRMA DE RECIBIDO', M + 380, y + 13, o);
      y += 20;
    }
    y += 8;
    cabeceraTabla();
    e.plan.forEach(function (x) {
      if (y + 22 > LIMITE) { doc.nuevaPagina(); y = M + 10; cabeceraTabla(); }
      doc.texto(String(x.n), M + 10, y + 14, { tam: 9.5, color: TINTA });
      doc.texto(CC.fmt.fechaLarga(x.fecha), M + 50, y + 14, { tam: 9.5, color: TINTA });
      doc.texto(CC.fmt.money2(x.monto), M + 250, y + 14, { tam: 9.5, negrita: true, color: TINTA, alinear: 'der' });
      if (x.cubierta) doc.texto('Sí', M + 300, y + 14, { tam: 9.5, negrita: true, color: BIEN });
      doc.linea(M + 380, y + 16, M + ancho - 10, y + 16, { grosor: 0.4, color: LINEA, punteada: true });
      doc.linea(M, y + 22, M + ancho, y + 22, { grosor: 0.4, color: LINEA });
      y += 22;
    });
    doc.texto('Total', M + 50, y + 15, { tam: 9.5, negrita: true, color: TINTA });
    doc.texto(CC.fmt.money2(cv.adeudo), M + 250, y + 15, { tam: 9.5, negrita: true, color: TINTA, alinear: 'der' });
    y += 22;

    if (y + 100 > LIMITE) { doc.nuevaPagina(); y = M + 20; }
    var yFirma = Math.max(y + 78, Math.min(LIMITE - 24, y + 120));
    firma(doc, M + 10, yFirma, 220, null, u.propietario, 'Propietario(a) de la casa ' + u.clave);
    firma(doc, doc.ancho - M - 230, yFirma, 220, null, c.administrador || 'Administración', 'Por la administración');
    pie(doc, 'Convenio ' + fol + ' · casa ' + u.clave + ' · generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');

    return Promise.resolve({ doc: doc, nombre: CC.PDF.nombreArchivo('Convenio ' + fol + ' Casa ' + u.clave) });
  }

  /* ---------- Estado de cuenta de una casa (carta) ---------- */

  /** Lo que se le manda al vecino: de tal mes a tal mes, con cada cargo y cada pago. */
  function estadoCuenta(unidadId, desde, hasta) {
    return cargarLogo().then(function (logo) { return estadoCuentaDoc(unidadId, desde, hasta, logo); });
  }

  /** Los de varias casas en un solo PDF, cada una en su hoja: para imprimirlos o para el comité. */
  function estadosJuntos(ids, desde, hasta) {
    return cargarLogo().then(function (logo) {
      var doc = null, p = Promise.resolve();
      ids.forEach(function (id) { p = p.then(function () { return estadoCuentaDoc(id, desde, hasta, logo, doc); }).then(function (r) { doc = r.doc; }); });
      return p.then(function () {
        doc.titulo = 'Estados de cuenta';
        return { doc: doc, nombre: CC.PDF.nombreArchivo('Estados de cuenta ' + ids.length + ' casas ' + (desde === hasta ? '' : CC.fmt.periodo(desde) + ' a ') + CC.fmt.periodo(hasta)) };
      });
    });
  }

  function estadoCuentaDoc(unidadId, desde, hasta, logo, junto) {
    var u = CC.Store.unidad(unidadId);
    if (!u) return Promise.reject(new Error('No se encontró la casa.'));
    var c = CC.Store.condominio();
    var e = CC.Model.estadoCuentaCasa(unidadId, desde, hasta);
    var titulo = 'Estado de cuenta · Casa ' + u.clave;
    var doc = junto ? junto.nuevaPagina() : CC.PDF.nuevo({ titulo: titulo });
    var ancho = doc.ancho - 2 * M;
    var LIMITE = doc.alto - 56;
    var rango = desde === hasta ? CC.fmt.periodo(desde) : CC.fmt.periodo(desde) + ' a ' + CC.fmt.periodo(hasta);

    var hoja1 = doc.paginas.length - 1, m2 = CC.fmt.money2, debe = e.final > 0.005, favor = e.final < -0.005;
    var sum = function (k) { return e.filas.reduce(function (a, m) { return a + (m[k] || 0); }, 0); };
    var top = encabezado(doc, 'Estado de cuenta', 'Casa ' + u.clave, CC.per.hoyISO(), logo), y = top + 16, AN = 196;

    // Arriba, lo que importa: de quién es y cuánto debe
    var nom = { tam: 15, negrita: true };
    doc.texto('CUENTA DE', M, y + 11, { tam: 6.8, negrita: true, color: GRIS });
    doc.texto(recortar(doc, u.propietario || 'Casa ' + u.clave, ancho - AN - 20, nom), M, y + 29, Object.assign({ color: TINTA }, nom));
    doc.texto(rango + (u.referencia ? ' · referencia ' + u.referencia : ''), M, y + 44, { tam: 9.5, color: GRIS });
    doc.rect(M + ancho - AN, y, AN, 56, { relleno: debe ? MAL : favor ? BIEN : ACENTO, radio: 6 });
    doc.texto(debe ? 'SALDO POR PAGAR' : favor ? 'SALDO A FAVOR' : 'AL CORRIENTE', M + ancho - AN + 13, y + 17, { tam: 7, negrita: true, color: '#FFFFFF' });
    doc.texto(m2(Math.abs(e.final)), M + ancho - 13, y + 43, { tam: 20, negrita: true, color: '#FFFFFF', alinear: 'der' });
    y += 70;

    // Cómo se llega a ese saldo
    var datos = [['Saldo anterior', e.inicial], ['+ Cargos', sum('cargo')], ['- Pagos', sum('abono')], ['= Saldo', e.final]], w4 = ancho / 4;
    doc.rect(M, y, ancho, 38, { relleno: SUAVE, radio: 5 });
    datos.forEach(function (d, k) {
      doc.texto(d[0].toUpperCase(), M + w4 * k + 12, y + 14, { tam: 6.8, negrita: true, color: ACENTO });
      doc.texto((d[1] < -0.005 ? '-' : '') + m2(Math.abs(d[1])), M + w4 * k + 12, y + 29, { tam: 11, negrita: true, color: k === 2 ? BIEN : TINTA });
      if (k) doc.linea(M + w4 * k, y + 8, M + w4 * k, y + 30, { grosor: 0.6, color: LINEA });
    });
    y += 54;

    function cabecera() {
      doc.rect(M, y, ancho, 21, { relleno: ACENTO });
      var o = { tam: 7.2, negrita: true, color: '#FFFFFF' };
      doc.texto('FECHA', M + 8, y + 13.5, o);
      doc.texto('CONCEPTO', M + 70, y + 13.5, o);
      doc.texto('CARGO', M + 370, y + 13.5, Object.assign({ alinear: 'der' }, o));
      doc.texto('PAGO', M + 445, y + 13.5, Object.assign({ alinear: 'der' }, o));
      doc.texto('SALDO', M + ancho - 8, y + 13.5, Object.assign({ alinear: 'der' }, o));
      y += 21;
    }
    function hojaSig() { doc.nuevaPagina(); y = M; doc.texto('Estado de cuenta · Casa ' + u.clave + ' · ' + rango, M, y, { tam: 8.5, negrita: true, color: ACENTO }); y += 12; }
    cabecera();
    doc.texto('Saldo anterior', M + 70, y + 12.5, { tam: 8.5, color: TINTA2 });
    doc.texto(m2(e.inicial), M + ancho - 8, y + 12.5, { tam: 8.5, negrita: true, color: TINTA, alinear: 'der' });
    y += 19;
    e.filas.forEach(function (m, k) {
      if (y + 19 > LIMITE) { hojaSig(); cabecera(); }
      if (k % 2 === 0) doc.rect(M, y, ancho, 19, { relleno: CEBRA });
      doc.texto(CC.fmt.fechaCorta(m.fecha), M + 8, y + 12.5, { tam: 8.5, color: TINTA2 });
      doc.texto(recortar(doc, sinOrigen(m.concepto), 245, { tam: 8.5 }), M + 70, y + 12.5, { tam: 8.5, color: TINTA });
      if (m.cargo) doc.texto(m2(m.cargo), M + 370, y + 12.5, { tam: 8.5, color: TINTA, alinear: 'der' });
      if (m.abono) doc.texto(m2(m.abono), M + 445, y + 12.5, { tam: 8.5, color: BIEN, alinear: 'der' });
      doc.texto(m2(m.saldo), M + ancho - 8, y + 12.5, { tam: 8.5, negrita: true, color: TINTA, alinear: 'der' });
      y += 19;
    });
    if (!e.filas.length) { doc.texto('Sin movimientos en este periodo.', M + 70, y + 12.5, { tam: 8.5, color: GRIS }); y += 19; }
    doc.linea(M, y, M + ancho, y, { grosor: 0.8, color: ACENTO });
    y += 22;

    if (e.pendientes.length) {
      if (y + 50 > LIMITE) { hojaSig(); y += 8; }
      doc.texto('Lo que queda pendiente', M, y, { tam: 10.5, negrita: true, color: TINTA });
      y += 8;
      e.pendientes.forEach(function (p) {
        if (y + 18 > LIMITE) { hojaSig(); }
        doc.texto(CC.fmt.periodo(p.periodo), M + 8, y + 12, { tam: 9, color: TINTA });
        if (p.partes.length > 1) doc.texto(recortar(doc, p.partes.map(function (x) { return x.etiqueta + ' ' + m2(x.monto); }).join(' + '), 260, { tam: 8 }), M + 120, y + 12, { tam: 8, color: GRIS });
        doc.texto(m2(p.total), M + ancho - 8, y + 12, { tam: 9, negrita: true, color: TINTA, alinear: 'der' });
        doc.linea(M, y + 18, M + ancho, y + 18, { grosor: 0.35, color: LINEA });
        y += 18;
      });
      doc.texto('Total por pagar', M + 8, y + 14, { tam: 10, negrita: true, color: MAL });
      doc.texto(m2(e.final), M + ancho - 8, y + 14, { tam: 10, negrita: true, color: MAL, alinear: 'der' });
      y += 34;
    } else {
      doc.texto(favor ? 'Este saldo a favor se aplica a los siguientes meses. ¡Gracias por su pago!' : 'La casa está al corriente. ¡Gracias por su pago!', M, y, { tam: 9.5, color: BIEN, negrita: true });
      y += 20;
    }
    if (c.cuenta && debe) {
      if (y + 44 > LIMITE) { hojaSig(); y += 8; }
      doc.rect(M, y, ancho, 40, { relleno: SUAVE, radio: 5 });
      doc.texto('CÓMO PAGAR', M + 12, y + 14, { tam: 6.8, negrita: true, color: ACENTO });
      doc.texto(recortar(doc, 'Transferencia a ' + c.cuenta + (u.referencia ? ', con la referencia ' + u.referencia : '') + '.', ancho - 24, { tam: 9.5 }), M + 12, y + 28, { tam: 9.5, color: TINTA });
    }
    // el pie, con el número de hoja, en todas las hojas de esta casa
    var total = doc.paginas.length - hoja1;
    for (var k = 0; k < total; k++) {
      doc.ops = doc.paginas[hoja1 + k];
      pie(doc, 'Estado de cuenta de la casa ' + u.clave + ' · generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + (total > 1 ? ' · hoja ' + (k + 1) + ' de ' + total : '') + '.');
    }
    return Promise.resolve({ doc: doc, nombre: CC.PDF.nombreArchivo('Estado de cuenta Casa ' + u.clave + ' ' + rango) });
  }

  /* ---------- Resumen bancario (Mallorca, 22-dic-2026) ----------
   * Una hoja por cuenta con los apartados que ya conocen; con varias cuentas, primero la tabla de todas. */
  function resumenBancario(ids, desde, hasta) {
    return cargarLogo().then(function (logo) {
      hasta = hasta || desde;
      var H = CC.Historico, m2 = CC.fmt.money2, per = H.etiqueta(desde, hasta);
      var lista = ids.map(function (id) { return CC.Model.resumenCuenta(id, desde, hasta); });
      var doc = CC.PDF.nuevo({ titulo: 'Resumen bancario ' + per }), ancho = doc.ancho - 2 * M, primera = true;
      var signo = function (n) { return n === null ? 'sin dato' : m2(n); };
      var color = function (n) { return n < -0.005 ? MAL : BIEN; };
      function hojaNueva(titulo) {
        if (!primera) doc.nuevaPagina();
        primera = false;
        var y = encabezado(doc, titulo, per, CC.per.hoyISO(), logo) + 26;
        return y;
      }
      if (lista.length > 1) {
        var y = hojaNueva('Resumen bancario');
        doc.texto('Resumen bancario', doc.ancho / 2, y, { tam: 15, negrita: true, color: TINTA, alinear: 'centro' });
        doc.texto(H.rango(desde, hasta), doc.ancho / 2, y + 16, { tam: 9.5, color: GRIS, alinear: 'centro' });
        y += 34;
        var X = [M + 238, M + 322, M + 402, M + 466, M + ancho - 8];
        doc.rect(M, y, ancho, 20, { relleno: SUAVE });
        doc.texto('CUENTA', M + 8, y + 13, { tam: 6.8, negrita: true, color: ACENTO });
        ['SALDO INICIAL', 'INGRESOS BANCARIOS', 'EGRESOS BANCARIOS', 'FLUJO', 'SALDO FINAL'].forEach(function (t, i) {
          doc.texto(t, X[i], y + 13, { tam: 6.3, negrita: true, color: ACENTO, alinear: 'der' });
        });
        y += 20;
        lista.forEach(function (r) {
          doc.texto(recortar(doc, r.nombre, 160, { tam: 9, negrita: true }), M + 8, y + 14, { tam: 9, negrita: true, color: TINTA });
          [[r.inicial, TINTA], [r.entradas, BIEN], [r.salidas, MAL], [r.flujo, TINTA], [r.final, TINTA]].forEach(function (v, i) {
            doc.texto(signo(v[0]), X[i], y + 14, { tam: 8.5, negrita: i === 4, color: v[1], alinear: 'der' });
          });
          doc.linea(M, y + 21, M + ancho, y + 21, { grosor: 0.4, color: LINEA });
          y += 21;
        });
        var tot = function (k) { return lista.some(function (r) { return r[k] === null; }) ? null : lista.reduce(function (a, r) { return a + r[k]; }, 0); };
        doc.texto('Total', M + 8, y + 15, { tam: 9.5, negrita: true, color: TINTA });
        doc.texto(signo(tot('inicial')), X[0], y + 15, { tam: 9, negrita: true, color: TINTA, alinear: 'der' });
        doc.texto(signo(tot('final')), X[4], y + 15, { tam: 9, negrita: true, color: color(tot('final') || 0), alinear: 'der' });
        if (lista[0].aviso) doc.parrafo(lista[0].aviso, M, y + 40, ancho, { tam: 8, color: GRIS });
        pie(doc, 'Resumen bancario · ' + per + ' · generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');
      }
      lista.forEach(function (r) {
        var y = hojaNueva('Resumen bancario de cuenta'), medio = (ancho - 14) / 2;
        // renglones más juntos si la cuenta trae muchos conceptos, para que quepa en una hoja
        var n = Math.max(r.ingresos.length, r.egresos.length) + Math.max(r.traspasosEntran.length, r.traspasosSalen.length);
        var alto = Math.max(8, Math.min(17, 350 / Math.max(1, n + 4))), letra = Math.min(9, alto * 0.74);
        function tabla(x, y0, w, titulo, filas, etq, total, col) {
          var y1 = y0;
          doc.rect(x, y1, w, 17, { relleno: SUAVE });
          doc.texto(titulo.toUpperCase(), x + 8, y1 + 11.5, { tam: 7, negrita: true, color: ACENTO });
          y1 += 17;
          filas.forEach(function (f) {
            doc.texto(recortar(doc, f.concepto, w - 92, { tam: letra }), x + 8, y1 + alto * 0.7, { tam: letra, color: TINTA });
            doc.texto(m2(f.total), x + w - 8, y1 + alto * 0.7, { tam: letra, color: TINTA, alinear: 'der' });
            doc.linea(x, y1 + alto, x + w, y1 + alto, { grosor: 0.3, color: LINEA });
            y1 += alto;
          });
          doc.texto(etq, x + 8, y1 + 12, { tam: 9, negrita: true, color: TINTA });
          doc.texto(m2(total), x + w - 8, y1 + 12, { tam: 9, negrita: true, color: col, alinear: 'der' });
          doc.linea(x, y1 + 18, x + w, y1 + 18, { grosor: 0.6, color: LINEA });
          return y1 + 18;
        }
        function seccion(t) { doc.texto(t.toUpperCase(), M, y, { tam: 9, negrita: true, color: TINTA }); y += 8; }
        function saldo(t, v) {
          doc.texto(t + ':', M, y, { tam: 10.5, negrita: true, color: TINTA });
          doc.texto(signo(v), M + doc.medir(t + ':', { tam: 10.5, negrita: true }) + 5, y, { tam: 10.5, negrita: true, color: color(v || 0) });
        }
        doc.texto(r.nombre, doc.ancho / 2, y, { tam: 16, negrita: true, color: TINTA, alinear: 'centro' });
        doc.texto(H.rango(desde, hasta), doc.ancho / 2, y + 16, { tam: 9.5, color: GRIS, alinear: 'centro' });
        y += 40; saldo('Saldo inicial', r.inicial); y += 24;
        seccion('Movimientos financieros');
        y = Math.max(tabla(M, y, medio, 'Ingresos', r.ingresos, 'Subtotal', r.totalIngresos, BIEN),
          tabla(M + medio + 14, y, medio, 'Egresos', r.egresos, 'Subtotal', r.totalEgresos, MAL)) + 22;
        seccion('Traspasos');
        y = Math.max(tabla(M, y, medio, 'Ingresos desde cuentas', r.traspasosEntran, 'Subtotal', r.totalTraspasosEntran, BIEN),
          tabla(M + medio + 14, y, medio, 'Egresos hacia cuentas', r.traspasosSalen, 'Subtotal', r.totalTraspasosSalen, MAL)) + 22;
        seccion('Total');
        var tercio = (ancho - 20) / 3, y0 = y;
        tabla(M, y0, tercio, 'Ingresos bancarios', [], 'Total', r.entradas, BIEN);
        tabla(M + tercio + 10, y0, tercio, 'Egresos bancarios', [], 'Total', r.salidas, MAL);
        y = tabla(M + 2 * (tercio + 10), y0, tercio, 'Flujo', [], 'Total', r.flujo, color(r.flujo)) + 26;
        saldo('Saldo final', r.final);
        if (r.aviso) doc.parrafo(r.aviso, M, y + 18, ancho, { tam: 7.5, color: GRIS });
        pie(doc, 'Resumen bancario de ' + r.nombre + ' · ' + per + ' · generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');
      });
      return { doc: doc, nombre: CC.PDF.nombreArchivo('Resumen bancario ' + (lista.length === 1 ? lista[0].nombre + ' ' : '') + per) };
    });
  }

  /** El mensaje que acompaña al estado de cuenta en WhatsApp. */
  function textoEstadoCuenta(unidadId, desde, hasta, nombre) {
    var u = CC.Store.unidad(unidadId) || {};
    var c = CC.Store.condominio();
    var e = CC.Model.estadoCuentaCasa(unidadId, desde, hasta);
    var quien = nombre === undefined ? (u.propietario || '').split(' ')[0] : nombre;
    var l = ['Hola' + (quien ? ' ' + quien : '') + ', le compartimos el estado de cuenta de la casa ' + u.clave + ' (' +
      (desde === hasta ? CC.fmt.periodo(desde) : CC.fmt.periodo(desde) + ' a ' + CC.fmt.periodo(hasta)) + ').', ''];
    if (e.pendientes.length) {
      l.push('Pendiente:');
      e.pendientes.forEach(function (p) { l.push('• ' + CC.fmt.periodo(p.periodo) + ': ' + CC.fmt.money2(p.total)); });
      l.push('Total: ' + CC.fmt.money2(e.final));
    } else l.push(e.final < -0.005 ? 'Tiene ' + CC.fmt.money2(-e.final) + ' a favor.' : 'Está al corriente. ¡Gracias!');
    l.push('', (c.administrador || 'La administración') + ', ' + c.nombre + '.');
    return l.join('\n');
  }

  /* ---------- Estado financiero para mandar (carta) ----------
   * Los mismos números del reporte «Estado de resultados», de un mes o acumulado. De los cheques solo va el total. */
  function estadoFinanciero(desde, hasta) {
    return cargarLogo().then(function (logo) {
      var r = CC.Model.resultadosCompletos(desde, hasta, null), f = r.financiero, H = CC.Historico, per = H.etiqueta(desde, hasta), m2 = CC.fmt.money2;
      var doc = CC.PDF.nuevo({ titulo: 'Estado financiero ' + per }), ancho = doc.ancho - 2 * M, LIMITE = doc.alto - 60, y = 0, primera = true;
      var signo = function (n) { return n === null || n === undefined ? 'sin dato' : (n < -0.005 ? '-' : '') + m2(Math.abs(n)); };
      var pct = function (n) { return f.ingresos ? (n / f.ingresos * 100).toFixed(2) + '%' : ''; };
      // los renglones se juntan un poco para que el mes quepa en una hoja
      var grupos = [r.fijos, r.variables, r.otros].filter(function (g) { return g.length; });
      var cuantos = r.ingresos.length + 2 + grupos.reduce(function (a, g) { return a + g.length + 2; }, 0) + 10;
      var ALTO = Math.max(11, Math.min(16, (LIMITE - 205) / cuantos));
      var X = M + ancho - 78, Z = M + ancho - 8;
      function hoja() {
        if (!primera) { pie(doc, 'Estado financiero · ' + per + '.'); doc.nuevaPagina(); }
        y = encabezado(doc, 'Estado financiero', per, CC.per.hoyISO(), logo) + 24;
        primera = false;
      }
      function renglon(t, n, p, o) {
        o = o || {};
        var alto = o.alto || ALTO;
        if (y + alto > LIMITE) hoja();
        if (o.fondo) doc.rect(M, y, ancho, alto, { relleno: o.fondo });
        var e = { tam: o.tam || 9, negrita: !!o.negrita, color: o.color || TINTA };
        doc.texto(recortar(doc, t, ancho - 190, e), M + (o.sangria || 8), y + alto * 0.68, e);
        if (n !== null) doc.texto(n, X, y + alto * 0.68, Object.assign({}, e, { alinear: 'der' }));
        if (p) doc.texto(p, Z, y + alto * 0.68, { tam: 8, color: GRIS, alinear: 'der' });
        if (!o.fondo) doc.linea(M, y + alto, M + ancho, y + alto, { grosor: 0.3, color: LINEA });
        y += alto;
      }
      function titulo(t) { if (y + 50 > LIMITE) hoja(); renglon(t.toUpperCase(), null, '', { fondo: SUAVE, negrita: true, tam: 7.5, color: ACENTO }); }
      hoja();
      doc.texto(desde === hasta ? 'Estado de resultados mensual' : 'Estado de resultados acumulado', doc.ancho / 2, y, { tam: 15, negrita: true, color: TINTA, alinear: 'centro' });
      doc.texto(H.rango(desde, hasta), doc.ancho / 2, y + 15, { tam: 9.5, color: GRIS, alinear: 'centro' });
      y += 30;
      titulo('Ingresos');
      r.ingresos.forEach(function (c) { renglon(c.concepto, m2(c.total), pct(c.total), { sangria: 18 }); });
      renglon('Total de ingresos', m2(r.totalIngresos), f.ingresos ? '100.00%' : '', { negrita: true, color: BIEN });
      y += 8;
      [['Gastos fijos', r.fijos, r.totalFijos], ['Gastos variables', r.variables, r.totalVariables], ['Otros gastos', r.otros, r.totalOtros]].forEach(function (g) {
        if (!g[1].length) return;
        titulo(g[0]);
        g[1].forEach(function (c) { renglon(c.concepto, m2(c.total), pct(c.total), { sangria: 18 }); });
        renglon('Total ' + g[0].toLowerCase(), m2(g[2]), pct(g[2]), { negrita: true });
        y += 8;
      });
      renglon('Total de egresos', m2(r.totalEgresos), pct(r.totalEgresos), { negrita: true, color: MAL });
      y += 12;
      if (y + ALTO * 7 + 22 > LIMITE) hoja();
      titulo('Resumen financiero');
      renglon('Saldo inicial', signo(f.inicial), '');
      renglon('Ingresos', m2(f.ingresos), '', { color: BIEN });
      renglon('Egresos', m2(f.egresos), '', { color: MAL });
      renglon('Flujo', signo(f.flujo), '');
      if (Math.abs(f.traspasos || 0) > 0.005) renglon('Traspasos entre cuentas', signo(f.traspasos), '');
      renglon('Saldo final', signo(f.final), '', { negrita: true, tam: 11, alto: 22, fondo: ACENTO, color: '#FFFFFF' });
      var q = hasta.split('-'), fin = hasta + '-' + String(new Date(Number(q[0]), Number(q[1]), 0).getDate()).padStart(2, '0');
      var sin = CC.Model.chequesEnCirculacion(fin, null).reduce(function (a, c) { return a + c.monto; }, 0);
      if (sin > 0.005) renglon('Informativo: cheques girados sin cobrar, ya restados del saldo final', m2(sin), '', { tam: 8, color: GRIS });
      pie(doc, 'Estado financiero · ' + per + ' · generado el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');
      return { doc: doc, nombre: CC.PDF.nombreArchivo('Estado financiero ' + per) };
    });
  }

  /* ---------- Hoja de arranque (carta, para firmar) ---------- */

  /**
   * Todo lo que se capturó para arrancar con el sistema: reglas, saldos y lo que
   * debía cada casa. La firman la administración y el comité (la administradora lo
   * pidió en la reunión: "que me den el visto bueno… y que lo revisen").
   */
  function hojaArranque() {
    return cargarLogo().then(function (logo) {
      var c = CC.Store.condominio();
      var inicio = c.inicio || CC.per.hoy();
      var doc = CC.PDF.nuevo({ titulo: 'Hoja de arranque · ' + (c.nombre || 'Condominio') });
      var ancho = doc.ancho - 2 * M, LIMITE = doc.alto - 56;
      var y = encabezado(doc, 'Hoja de arranque', CC.fmt.periodo(inicio), CC.per.hoyISO(), logo) + 30;
      doc.texto('Con esto arranca el sistema', M, y, { tam: 15, negrita: true, color: TINTA });
      y = doc.parrafo('Lo que se capturó para empezar a cobrar con Cuota Clara en ' + CC.fmt.periodo(inicio).toLowerCase() +
        '. Revísenlo contra lo que tenían antes; si algo no coincide, se corrige antes de firmar.', M, y + 16, ancho, { tam: 9.5, color: TINTA2 }) + 10;

      function titulo(t) {
        if (y + 40 > LIMITE) { doc.nuevaPagina(); y = M + 10; }
        doc.texto(t.toUpperCase(), M, y, { tam: 7.5, negrita: true, color: ACENTO });
        doc.linea(M, y + 5, M + ancho, y + 5, { grosor: 0.5, color: LINEA });
        y += 20;
      }
      function fila(et, val) {
        if (y + 16 > LIMITE) { doc.nuevaPagina(); y = M + 10; }
        y = dato(doc, y, et, val, { ancho: ancho - 88, tam: 9.5 });
      }

      var tramos = c.recargoModo === 'tramos' && (c.recargoTramos || []).length
        ? c.recargoTramos.map(function (t) { return 'desde el día ' + t.dia + ', ' + CC.fmt.money2(t.monto); }).join('; ')
        : c.recargoModo === 'porcentaje' && c.tasaMoraMensual ? c.tasaMoraMensual + '% mensual' : 'sin recargos';
      titulo('El condominio');
      fila('Nombre', c.nombre);
      fila('Dirección', [c.direccion, c.ciudad].filter(Boolean).join(', '));
      fila('Administra', c.administrador);
      fila('Cuenta de pago', c.cuenta);
      titulo('Reglas de cobro');
      fila('Cuota mensual', c.cuotaCasa ? CC.fmt.money2(c.cuotaCasa) + ' por casa' : 'la de cada casa');
      fila('Fecha límite', 'el día ' + c.diaVencimiento + ' de cada mes');
      fila('Recargos', tramos);
      fila('Empiezan', CC.fmt.periodo(inicio));

      titulo('Saldos con los que empiezan');
      CC.Store.cuentas().forEach(function (cu) { fila(cu.nombre, CC.fmt.money2(cu.saldoInicial || 0)); });

      var casas = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
      var cuenta = function (k) { return casas.filter(function (u) { return u[k]; }).length; };
      titulo('Las casas');
      fila('Casas', casas.length + ' · con dueño ' + cuenta('propietario') + ' · con teléfono ' + cuenta('telefono') + ' · con correo ' + cuenta('email'));

      var debe = {};
      CC.Store.cargos().filter(function (x) { return x.tipo === 'inicial'; }).forEach(function (x) {
        var d = debe[x.unidadId] = debe[x.unidadId] || { monto: 0, meses: 0 };
        d.monto += Number(x.monto) || 0; d.meses++;
      });
      var conDeuda = casas.filter(function (u) { return debe[u.id]; });
      var total = conDeuda.reduce(function (a, u) { return a + debe[u.id].monto; }, 0);
      titulo('Lo que debía cada casa al empezar');
      fila('Total', conDeuda.length ? conDeuda.length + (conDeuda.length === 1 ? ' casa debe ' : ' casas deben ') + CC.fmt.money2(total) : 'Ninguna casa debía');
      if (conDeuda.length) {
        var cab = function () {
          doc.rect(M, y, ancho, 18, { relleno: SUAVE });
          var o = { tam: 7.2, negrita: true, color: ACENTO };
          doc.texto('CASA', M + 8, y + 12, o);
          doc.texto('DUEÑO', M + 70, y + 12, o);
          doc.texto('MESES', M + 390, y + 12, Object.assign({ alinear: 'der' }, o));
          doc.texto('DEBE', M + ancho - 8, y + 12, Object.assign({ alinear: 'der' }, o));
          y += 18;
        };
        y += 4;
        cab();
        conDeuda.forEach(function (u) {
          if (y + 16 > LIMITE) { doc.nuevaPagina(); y = M + 10; cab(); }
          doc.texto(u.clave, M + 8, y + 11.5, { tam: 9, negrita: true, color: TINTA });
          doc.texto(recortar(doc, u.propietario || '—', 300, { tam: 9 }), M + 70, y + 11.5, { tam: 9, color: TINTA2 });
          doc.texto(String(debe[u.id].meses), M + 390, y + 11.5, { tam: 9, color: TINTA2, alinear: 'der' });
          doc.texto(CC.fmt.money2(debe[u.id].monto), M + ancho - 8, y + 11.5, { tam: 9, color: TINTA, alinear: 'der' });
          doc.linea(M, y + 16, M + ancho, y + 16, { grosor: 0.3, color: LINEA });
          y += 16;
        });
        y += 18;
      }

      var us = CC.Store.usuarios().filter(function (u) { return u.activo; });
      if (us.length) {
        titulo('Quiénes usan el sistema');
        us.forEach(function (u) { fila(CC.Sesion.nombreRol(u.rol), u.nombre); });
      }

      if (y + 110 > LIMITE) { doc.nuevaPagina(); y = M + 30; }
      var yF = Math.max(y + 80, LIMITE - 40), w = (ancho - 40) / 3;
      var admin = us.filter(function (u) { return u.rol === 'admin'; })[0];
      var comite = us.filter(function (u) { return u.rol === 'comite'; });
      firma(doc, M, yF, w, null, admin ? admin.nombre : (c.administrador || ''), 'Elaboró (administración)');
      firma(doc, M + w + 20, yF, w, null, comite[0] ? comite[0].nombre : '', 'Visto bueno (comité)');
      firma(doc, M + 2 * (w + 20), yF, w, null, comite[1] ? comite[1].nombre : '', 'Visto bueno (comité)');
      pie(doc, 'Hoja de arranque de ' + (c.nombre || 'el condominio') + ' · generada el ' + CC.fmt.fechaCorta(CC.per.hoyISO()) + '.');
      return { doc: doc, nombre: CC.PDF.nombreArchivo('Hoja de arranque ' + (c.nombre || '')) };
    });
  }

  /* ---------- Acta de entrega-recepción (carta, para firmar) ---------- */

  function actaEntrega(entregaId) {
    var e = CC.Store.entregas().filter(function (x) { return x.id === entregaId; })[0];
    if (!e) return Promise.reject(new Error('No se encontró la entrega.'));
    return cargarLogo().then(function (logo) {
      var c = CC.Store.condominio();
      var hoyISO = CC.fmt.local(e.fecha).slice(0, 10);
      var doc = CC.PDF.nuevo({ titulo: 'Acta de entrega-recepción · ' + (c.nombre || '') });
      var ancho = doc.ancho - 2 * M, LIMITE = doc.alto - 56;
      var y = encabezado(doc, 'Entrega-recepción', CC.fmt.fechaCorta(hoyISO), hoyISO, logo) + 30;
      doc.texto('Acta de entrega-recepción de la administración', M, y, { tam: 15, negrita: true, color: TINTA });
      y = doc.parrafo('En ' + (c.ciudad || '________') + ', el ' + CC.fmt.fechaLarga(hoyISO) + ', ' + e.entrega + ' entrega la administración de ' +
        (c.nombre || 'el condominio') + ' a ' + e.recibe + (e.comite ? ', ante ' + e.comite + ' por el comité' : '') +
        '. Lo que sigue sale del sistema Cuota Clara ese mismo día; el efectivo de la caja chica se contó frente a los presentes.',
        M, y + 16, ancho, { tam: 9.5, color: TINTA2 }) + 10;

      function titulo(t) {
        if (y + 44 > LIMITE) { doc.nuevaPagina(); y = M + 10; }
        doc.texto(t.toUpperCase(), M, y, { tam: 7.5, negrita: true, color: ACENTO });
        doc.linea(M, y + 5, M + ancho, y + 5, { grosor: 0.5, color: LINEA });
        y += 20;
      }
      function fila(et, val, o) {
        if (y + 16 > LIMITE) { doc.nuevaPagina(); y = M + 10; }
        y = dato(doc, y, et, val, Object.assign({ ancho: ancho - 88, tam: 9.5 }, o || {}));
      }

      titulo('1. El dinero');
      fila('Banco', CC.fmt.money2(e.banco) + ' según el sistema (comparar con el estado de cuenta)');
      fila('Caja chica', 'según el sistema ' + CC.fmt.money2(e.cajaSistema) + ' · contado ' + CC.fmt.money2(e.cajaContado) +
        (Math.abs(e.diferencia) < 0.005 ? ' · cuadra' : ' · ' + (e.diferencia < 0 ? 'faltan ' : 'sobran ') + CC.fmt.money2(Math.abs(e.diferencia))),
        { negrita: Math.abs(e.diferencia) >= 0.005, color: Math.abs(e.diferencia) >= 0.005 ? MAL : TINTA });

      titulo('2. Folios');
      (typeof seriesFolios === 'function' ? seriesFolios() : []).forEach(function (s) {
        var t = s.ultimo ? 'del ' + textoFolio(s, 1) + ' al ' + textoFolio(s, s.ultimo) + ' · ' + s.cancelados.length + ' cancelados · ' +
          (s.faltan.length ? 'FALTAN ' + s.faltan.map(function (n) { return textoFolio(s, n); }).join(', ') : 'no falta ninguno') : 'ninguno emitido';
        fila({ 'P-': 'Pagos', 'E-': 'Egresos', 'I-': 'Ingresos', 'T-': 'Traspasos', 'CV-': 'Convenios' }[s.pre] || s.nombre, t,
          { color: s.faltan.length ? MAL : TINTA });
      });
      var cerrados = CC.Store.cierres().filter(function (x) { return !x.reabierto; }).map(function (x) { return x.periodo; }).sort();
      fila('Meses cerrados', cerrados.length ? 'hasta ' + CC.fmt.periodo(cerrados[cerrados.length - 1]) : 'ninguno todavía');

      // Lo vencido: la cuota del mes que todavía no vence no es deuda (se anota aparte)
      var todas = CC.Model.padron(CC.per.hoy());
      var pad = todas.filter(function (x) { return x.situacion.vencido > 0.005; })
        .sort(function (a, b) { return CC.Model.ordenCasas(a.unidad, b.unidad); });
      var tot = pad.reduce(function (a, x) { return a + x.situacion.vencido; }, 0);
      var porVencer = todas.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo - x.situacion.vencido); }, 0);
      titulo('3. Quién debe');
      fila('Vencido', pad.length ? pad.length + (pad.length === 1 ? ' casa debe ' : ' casas deben ') + CC.fmt.money2(tot) : 'Nadie debe');
      if (porVencer > 0.005) fila('Por vencer', CC.fmt.money2(porVencer) + ' de cuotas de este mes que todavía no vencen');
      if (pad.length) {
        var cab = function () {
          doc.rect(M, y, ancho, 18, { relleno: SUAVE });
          var o = { tam: 7.2, negrita: true, color: ACENTO };
          doc.texto('CASA', M + 8, y + 12, o);
          doc.texto('DUEÑO', M + 70, y + 12, o);
          doc.texto('DEBE DESDE', M + 330, y + 12, o);
          doc.texto('VENCIDO', M + ancho - 8, y + 12, Object.assign({ alinear: 'der' }, o));
          y += 18;
        };
        y += 4; cab();
        pad.forEach(function (x) {
          if (y + 16 > LIMITE) { doc.nuevaPagina(); y = M + 10; cab(); }
          doc.texto(x.unidad.clave, M + 8, y + 11.5, { tam: 9, negrita: true, color: TINTA });
          doc.texto(recortar(doc, x.unidad.propietario || '—', 245, { tam: 9 }), M + 70, y + 11.5, { tam: 9, color: TINTA2 });
          doc.texto(x.situacion.desde ? CC.fmt.periodo(x.situacion.desde) : '—', M + 330, y + 11.5, { tam: 9, color: TINTA2 });
          doc.texto(CC.fmt.money2(x.situacion.vencido), M + ancho - 8, y + 11.5, { tam: 9, color: TINTA, alinear: 'der' });
          doc.linea(M, y + 16, M + ancho, y + 16, { grosor: 0.3, color: LINEA });
          y += 16;
        });
        y += 18;
      }

      var vig = CC.Model.gastosVigentes();
      var porPagar = vig.filter(function (g) { return g.estado === 'pendiente'; });
      var convenios = CC.Store.convenios().filter(function (cv) { return cv.estado === 'activo'; });
      titulo('4. Lo que queda pendiente');
      fila('Egresos por pagar', porPagar.length ? porPagar.map(function (g) { return folio('E-', g.folioE) + ' ' + g.concepto + ' ' + CC.fmt.money2(g.monto); }).join('; ') : 'ninguno');
      var nEg = function (n) { return n + (n === 1 ? ' egreso' : ' egresos'); };
      fila('Sin revisar', nEg(vig.filter(function (g) { return !g.revision; }).length));
      fila('Sin comprobante', nEg(vig.filter(function (g) { return !g.fotoId; }).length));
      fila('Convenios activos', convenios.length ? convenios.map(function (cv) {
        var u = CC.Store.unidad(cv.unidadId); return folio('CV-', cv.folio) + ' casa ' + (u ? u.clave : '—');
      }).join('; ') : 'ninguno');
      if (e.nota) { titulo('5. Notas'); fila('Se entrega', e.nota); }

      if (y + 110 > LIMITE) { doc.nuevaPagina(); y = M + 30; }
      var yF = Math.max(y + 80, LIMITE - 40), w = (ancho - 40) / 3;
      firma(doc, M, yF, w, null, e.entrega, 'Entrega');
      firma(doc, M + w + 20, yF, w, null, e.recibe, 'Recibe');
      firma(doc, M + 2 * (w + 20), yF, w, null, e.comite || '', 'Por el comité');
      pie(doc, 'Acta de entrega-recepción · ' + (c.nombre || '') + ' · ' + CC.fmt.fechaCorta(hoyISO) + '.');
      CC.Store.anotar('Bajó el acta de entrega-recepción', e.entrega + ' a ' + e.recibe);
      return { doc: doc, nombre: CC.PDF.nombreArchivo('Acta de entrega-recepcion ' + hoyISO) };
    });
  }

  /* ---------- Salida ---------- */

  function descargar(promesa, silencioso) {
    return promesa.then(function (r) {
      r.doc.descargar(r.nombre);
      if (!silencioso) CC.ui.toast('Descargado: ' + r.nombre, 'good');
      return r;
    }).catch(function (err) {
      CC.ui.toast((err && err.message) || 'No se pudo generar el PDF', 'crit');
    });
  }

  function telWa(telefono) {
    var d = String(telefono || '').replace(/\D/g, '');
    // En el demo para enseñar, el WhatsApp le llega a quien lo prueba (js/demo.js);
    // si aún no da su número, el enlace lleva un 0 y se le pide al tocarlo
    if (d && CC.Demo && CC.Demo.activo()) return CC.Demo.numero() || '0';
    return d.length === 10 ? '52' + d : d;
  }

  /**
   * En el celular abre el menú de compartir con el PDF adjunto (ahí se elige
   * WhatsApp). En la computadora baja el PDF y abre WhatsApp con el mensaje,
   * para adjuntarlo a mano: wa.me no deja mandar archivos.
   */
  function compartir(promesa, texto, telefono) {
    return promesa.then(function (r) {
      var archivo = r.doc.archivo(r.nombre);
      var tactil = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
      function respaldo() {
        CC.Vista.copiarPDF(archivo).then(abrirChat);
      }
      function abrirChat(copia) {
        if (!copia) r.doc.descargar(r.nombre);
        var enlace = 'https://wa.me/' + telWa(telefono) + '?text=' + encodeURIComponent(texto);
        if (CC.Demo && CC.Demo.activo()) CC.Demo.conNumero(function (n) { CC.Demo.abrir(enlace, n); });
        else if (telWa(telefono)) window.open(enlace, '_blank', 'noopener');
        CC.ui.toast(copia && copia.copiado ? 'El PDF ya está copiado: da Ctrl + V en el chat y envíalo' : 'PDF descargado. Adjúntalo en el chat que se abrió.', 'good');
      }
      if (tactil && navigator.canShare && navigator.canShare({ files: [archivo] })) {
        return navigator.share({ files: [archivo], title: r.nombre, text: texto }).catch(function (err) {
          if (!err || err.name !== 'AbortError') respaldo();
        });
      }
      respaldo();
    }).catch(function (err) {
      CC.ui.toast((err && err.message) || 'No se pudo generar el PDF', 'crit');
    });
  }

  return {
    folio: folio,
    reciboPago: reciboPago,
    textoReciboPago: textoReciboPago,
    reciboEgreso: reciboEgreso,
    reciboIngreso: reciboIngreso,
    reciboHistorico: reciboHistorico,
    deMovimiento: deMovimiento,
    hojaArranque: hojaArranque,
    actaEntrega: actaEntrega,
    polizaTraspaso: polizaTraspaso,
    estadoCuenta: estadoCuenta,
    estadosJuntos: estadosJuntos,
    estadoFinanciero: estadoFinanciero,
    resumenBancario: resumenBancario,
    textoEstadoCuenta: textoEstadoCuenta,
    convenio: convenio,
    descargar: descargar,
    compartir: compartir,
    telWa: telWa
  };
})();
