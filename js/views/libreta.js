/* views/libreta.js — ingresos, egresos y caja chica en una sola hoja, como en Excel.
 *
 * Lo pidió la administración de Villas Cádiz (17-dic): algo sencillo, porque
 * usan mucho Excel. Una tabla con renglones numerados: fecha, concepto, entra,
 * sale y saldo. Arriba se captura en un renglón; abajo se baja todo a Excel.
 *
 * No guarda nada aparte: lo que se captura aquí son los mismos ingresos y
 * egresos del sistema (con su folio), y lo que se captura en Cobranza o en
 * Egresos aparece aquí solo. Las cuotas de las casas se juntan por día para
 * que la hoja no se llene de renglones.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

var libretaCuenta = 'todo';   // todo o el id de la cuenta
var libretaTipo = 'todos';    // todos | entra | sale
var libretaBusca = '';

// Fechas elegidas a mano: { periodo, desde, hasta }. Al cambiar el periodo de arriba se vuelve al mes completo.
var libretaRango = null;

function rangoLibreta(periodo) {
  if (libretaRango && libretaRango.periodo === periodo) return libretaRango;
  libretaRango = null;
  var p = periodo.split('-');
  return { periodo: periodo, desde: periodo + '-01', hasta: periodo + '-' + String(new Date(Number(p[0]), Number(p[1]), 0).getDate()).padStart(2, '0'), mes: true };
}
function textoRango(g) {
  return g.mes ? CC.fmt.periodo(g.periodo) : g.desde === g.hasta ? CC.fmt.fechaLarga(g.desde) : 'del ' + CC.fmt.fechaCorta(g.desde) + ' al ' + CC.fmt.fechaCorta(g.hasta);
}

/** Los renglones de un día a otro, con el saldo corriendo desde el saldo inicial de ese primer día. */
function renglonesLibreta(g) {
  var filas = [], primero = null;
  for (var p = g.desde.slice(0, 7); p <= g.hasta.slice(0, 7); p = CC.per.suma(p, 1)) {
    var m = renglonesDelMes(p);
    if (!primero) primero = m;
    filas = filas.concat(m.filas);
  }
  filas.sort(function (a, b) {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    var da = a.sale > 0 ? 1 : 0, db = b.sale > 0 ? 1 : 0;
    if (da !== db) return da - db;
    return String(a.folio || '') < String(b.folio || '') ? -1 : 1;
  });
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var sin = primero.inicial === null, saldo = sin ? 0 : primero.inicial, inicial = saldo, entra = 0, sale = 0, tras = 0, vis = [];
  filas.forEach(function (f) {
    f.entra = r2(f.entra); f.sale = r2(f.sale);
    saldo = r2(saldo + f.entra - f.sale);
    if (f.fecha < g.desde) { inicial = saldo; return; }
    if (f.fecha > g.hasta) return;
    if (f.tipo === 'traspaso') tras += f.entra - f.sale; else { entra += f.entra; sale += f.sale; }
    f.saldo = saldo;
    vis.push(f);
  });
  return { inicial: r2(inicial), filas: vis, entra: r2(entra), sale: r2(sale), traspasos: r2(tras), final: vis.length ? vis[vis.length - 1].saldo : r2(inicial), sinSaldoCuenta: sin };
}

/** Lo que se ve con los filtros puestos (ingresos o egresos, y lo que se escribió en el buscador). */
function filtrarLibreta(filas) {
  return filas.filter(function (f) {
    if (libretaTipo === 'entra' && !(f.entra > 0)) return false;
    if (libretaTipo === 'sale' && !(f.sale > 0)) return false;
    return true;
  });
}
function textoBusqueda(f) {
  return [f.fecha, CC.fmt.fechaCorta(f.fecha), f.folio, f.concepto, f.categoria, f.forma, f.cheque ? 'cheque ' + f.cheque : '', nombreCuentaCorto(f.cuenta), f.entra || '', f.sale || ''].join(' ');
}

/** Los renglones del mes para la hoja: incluye histórico (meses antes del inicio) y todos los movimientos individuales. */
function renglonesDelMes(periodo) {
  var cuentas = libretaCuenta === 'todo' ? CC.Store.cuentas().map(function (c) { return c.id; }) : [libretaCuenta];
  var inicioCC = CC.Store.condominio().inicio || '9999-99';
  var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
  var hist = CC.Store.historial && CC.Store.historial();
  var histMes = hist && hist.meses ? hist.meses[periodo] : null;
  var esHist = periodo < inicioCC && !!(mv && ((mv.ingresos && mv.ingresos.length) || (mv.egresos && mv.egresos.length)));
  var inicial = 0, filas = [];

  if (esHist) {
    var usrPorClave = {};
    CC.Store.unidades().forEach(function (u) { usrPorClave[String(u.clave)] = u.propietario || u.inquilino || ''; });
    var okCta = function (cta) { return libretaCuenta === 'todo' || (cta || 'banco') === libretaCuenta; };
    (mv.ingresos || []).forEach(function (x, i) {
      if (String(x.fecha || '').slice(0, 7) !== periodo || !okCta(x.cuenta)) return;
      var usr = x.casa ? (usrPorClave[String(x.casa)] || '') : '';
      var quien = x.casa ? 'Casa ' + x.casa + (usr ? ' · ' + usr : '') : '';
      filas.push({
        fecha: x.fecha, cuenta: x.cuenta || 'banco', folio: x.folio || '',
        concepto: (quien ? quien + ' — ' : '') + (x.concepto || 'Ingreso'),
        categoria: '', forma: x.forma || '', entra: Number(x.monto) || 0, sale: 0, tipo: 'hist-ing', historico: true, ref: 'ing-' + i, ajuste: x.ajuste
      });
    });
    (mv.egresos || []).forEach(function (x, i) {
      if (String(x.fecha || '').slice(0, 7) !== periodo || !okCta(x.cuenta)) return;
      filas.push({
        fecha: x.fecha, cuenta: x.cuenta || 'banco', folio: x.folio || '',
        concepto: (x.concepto || 'Egreso') + (x.proveedor ? ' · ' + x.proveedor : ''),
        categoria: x.categoria || '', forma: x.forma || '', entra: 0, sale: Number(x.monto) || 0, tipo: 'hist-egr', historico: true, ref: 'egr-' + i, ajuste: x.ajuste, cheque: /cheque/i.test(x.forma || '') ? 'pagado' : ''
      });
    });
    // viendo una sola cuenta, los traspasos sí mueven su saldo
    if (libretaCuenta !== 'todo') (mv.traspasos || []).forEach(function (t, i) {
      if (String(t.fecha).slice(0, 7) !== periodo || (t.de !== libretaCuenta && t.a !== libretaCuenta)) return;
      var llega = t.a === libretaCuenta;
      filas.push({
        fecha: t.fecha, cuenta: libretaCuenta, folio: t.folio || '',
        concepto: 'Traspaso ' + (llega ? 'de ' : 'a ') + nombreCuentaCorto(llega ? t.de : t.a) + (t.concepto ? ' · ' + t.concepto : ''),
        categoria: '', entra: llega ? t.monto : 0, sale: llega ? 0 : t.monto, tipo: 'traspaso', historico: true, ref: 'tra-' + i
      });
    });
    if (libretaCuenta !== 'todo') inicial = CC.Model.resumenCuenta(libretaCuenta, periodo).inicial;
    else inicial = histMes && histMes.inicial !== null && histMes.inicial !== undefined ? (Number(histMes.inicial) || 0) + CC.Model.propiosAntes(periodo) : null;
  }

  cuentas.forEach(function (id) {
    var e = CC.Model.estadoCuentaBanco(id, periodo);
    if (!esHist) inicial += e.inicial;
    e.filas.forEach(function (m) {
      // un traspaso entre banco y caja no es ingreso ni egreso del condominio
      if (m.tipo === 'traspaso' && libretaCuenta === 'todo') return;
      var g = m.tipo === 'egreso' ? CC.Store.gasto(m.id) : null;
      var mov = g || (m.tipo === 'ingreso' ? CC.Store.ingreso(m.id) : m.tipo === 'traspaso' ? null : CC.Store.pago(m.id));
      filas.push({
        fecha: m.fecha, cuenta: id, concepto: m.concepto, categoria: m.categoria || '',
        entra: m.entra, sale: m.sale, tipo: m.tipo, folio: m.folio, id: m.id, forma: (mov && mov.metodo) || '',
        cheque: g && g.metodo === 'Cheque' ? (g.chequeEstado === 'girado' ? 'girado' : 'pagado') : '',
        porFirmar: !!(g && g.porFirmar), firmadoPapel: g ? g.firmadoPapel || '' : ''
      });
    });
  });

  filas.sort(function (a, b) {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    var da = a.sale > 0 ? 1 : 0, db = b.sale > 0 ? 1 : 0;
    if (da !== db) return da - db;
    return String(a.folio || '') < String(b.folio || '') ? -1 : 1;
  });
  var saldo = inicial, entra = 0, sale = 0;
  filas.forEach(function (f) {
    f.entra = Math.round(f.entra * 100) / 100;
    f.sale = Math.round(f.sale * 100) / 100;
    entra += f.entra; sale += f.sale;
    saldo = Math.round((saldo + f.entra - f.sale) * 100) / 100;
    f.saldo = saldo;
  });
  return {
    inicial: inicial === null ? null : Math.round(inicial * 100) / 100, filas: filas,
    entra: Math.round(entra * 100) / 100, sale: Math.round(sale * 100) / 100, final: saldo,
    historico: esHist, sinSaldoCuenta: esHist && libretaCuenta !== 'todo'
  };
}

function nombreCuentaCorto(id) {
  var c = CC.Store.cuenta(id);
  return c ? c.nombre : id;
}

/**
 * Abre el recibo listo para imprimir, para que lo firmen en papel en ese momento.
 * En la computadora sale el cuadro de imprimir; en el celular se abre el PDF en
 * otra pestaña (la ventana se pide al tocar el botón, si no el navegador la bloquea).
 */
function imprimirRecibo(promesa, ventana) {
  return promesa.then(function (r) {
    var url = URL.createObjectURL(r.doc.archivo(r.nombre));
    if (ventana) { ventana.location.href = url; return r; }
    var viejo = document.getElementById('marcoImprimir');
    if (viejo) viejo.remove();
    var marco = document.createElement('iframe');
    marco.id = 'marcoImprimir';
    marco.title = 'Recibo para imprimir';
    marco.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    marco.onload = function () {
      setTimeout(function () {
        try { marco.contentWindow.focus(); marco.contentWindow.print(); }
        catch (e) { r.doc.descargar(r.nombre); CC.ui.toast('No se pudo abrir para imprimir; se descargó el recibo', 'warn'); }
      }, 350);
    };
    marco.src = url;
    document.body.appendChild(marco);
    return r;
  }).catch(function (err) {
    if (ventana) ventana.close();
    CC.ui.toast((err && err.message) || 'No se pudo hacer el recibo', 'crit');
  });
}

function esCelular() {
  return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
}

/** Ya firmaron el recibo en papel: se le toma foto (si quieren) y se guarda con el egreso. */
function yaFirmo(gastoId) {
  var g = CC.Store.gasto(gastoId);
  if (!g) return;
  var fol = 'E-' + String(g.folioE || 0).padStart(4, '0');
  var foto = null;
  CC.ui.modal('Recibo ' + fol + ' firmado',
    '<p class="field__hint" style="margin-bottom:12px">Tómale foto al recibo ya firmado y se guarda junto con el egreso. ' +
    'Si no hay cámara a la mano, guárdalo sin foto: el papel firmado se archiva como siempre.</p>' +
    '<label class="dropfoto" for="fFoto">' + CC.ui.icono('recibos') + '<span>Tomar foto del recibo firmado</span><small>opcional</small></label>' +
    '<input type="file" id="fFoto" accept="image/*" capture="environment" hidden><div id="fPrev"></div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="fCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="fOk">Ya firmó, guardar</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      q('fCerrar').onclick = CC.ui.cerrarModal;
      q('fFoto').onchange = function () {
        var f = q('fFoto').files && q('fFoto').files[0];
        if (!f) return;
        CC.Archivos.comprimir(f, 1400, 0.72).then(function (d) {
          foto = d;
          q('fPrev').innerHTML = '<img src="' + d + '" alt="Recibo firmado" style="max-width:100%;max-height:260px;border-radius:8px;margin-top:10px;display:block">';
        }, function () { CC.ui.toast('No se pudo leer la foto', 'crit'); });
      };
      q('fOk').onclick = function () {
        q('fOk').disabled = true;
        (foto ? CC.Archivos.guardar(foto, 'foto') : Promise.resolve(null)).then(function (fotoId) {
          var cambios = { porFirmar: false, firmadoPapel: CC.per.hoyISO() };
          if (fotoId) cambios.fotoId = fotoId;
          CC.Store.actualizarGasto(g.id, cambios);
          CC.ui.cerrarModal();
          CC.ui.toast('Recibo ' + fol + ' firmado y guardado' + (foto && !fotoId ? ', pero la foto no se pudo guardar' : ''), foto && !fotoId ? 'warn' : 'good');
          CC.redibujar();
        });
      };
    });
}

/** La categoría del egreso: la que se parezca al concepto, o "Otros gastos". */
function categoriaDe(concepto) {
  var limpio = function (x) { return String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  var t = limpio(concepto);
  var palabras = t.split(/[^a-z0-9]+/).filter(Boolean);
  var cat = CC.Store.categorias().filter(function (c) {
    var n = limpio(c.nombre);
    if (t.indexOf(n) >= 0 || n.indexOf(t) >= 0) return true;
    // "jardinero" es Jardinería, "vigilante" es Vigilancia: se compara el principio de cada palabra
    return n.split(/[^a-z0-9]+/).some(function (w) {
      return w.length >= 5 && palabras.some(function (p) { return p.slice(0, 5) === w.slice(0, 5); });
    });
  })[0];
  return cat ? cat.nombre : 'Otros gastos';
}

function rangoRapido(cual, periodo) {
  var fin = rangoFin(periodo), a = periodo.slice(0, 4);
  return cual === 'q1' ? { periodo: periodo, desde: periodo + '-01', hasta: periodo + '-15' }
    : cual === 'q2' ? { periodo: periodo, desde: periodo + '-16', hasta: fin }
    : cual === 'anio' ? { periodo: periodo, desde: a + '-01-01', hasta: a + '-12-31' } : null;
}
function rangoFin(periodo) { var p = periodo.split('-'); return periodo + '-' + String(new Date(Number(p[0]), Number(p[1]), 0).getDate()).padStart(2, '0'); }

/** Al registrar algo se quitan los filtros, para que el renglón nuevo no quede escondido. */
function mostrarTodoLibreta() { libretaTipo = 'todos'; libretaBusca = ''; CC.Ordenar.olvidar('tablaLibreta'); }

CC.vistas.libreta = {
  titulo: 'Ingresos y egresos',
  sub: function () { return 'Todos los movimientos, con el recibo de cada uno'; },
  acciones: function () {
    return [{ texto: 'Vista previa e imprimir', icono: 'imprimir', clase: 'btn btn--ghost', accion: 'imprimir' },
      { texto: 'Bajar a Excel', icono: 'reportes', clase: 'btn', accion: 'exportar' }];
  },

  render: function (ctx) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2;
    if (libretaCuenta !== 'todo' && !CC.Store.cuenta(libretaCuenta)) libretaCuenta = 'todo';
    var g = rangoLibreta(ctx.periodo), r = renglonesLibreta(g);
    var todo = libretaCuenta === 'todo';
    var out = [];

    // Mallorca, 22-dic-2026: "si quiero registrar un ingreso está difícil, ponlo en el apartado ingresos y egresos"
    out.push('<div class="libreg noprint"><span class="field__lab">Registrar</span>' +
      [['pagoCasa', 'Pago de una casa', 'Ingreso: mantenimiento, recargo, TAG, terraza…', 'libreg__b--in'],
        ['ingreso', 'Otro ingreso', 'Intereses, tarjetas, rentas y lo que no es de una cuota', 'libreg__b--in'],
        ['egreso', 'Egreso', 'Pagos a proveedores, sueldos y gastos', 'libreg__b--eg']].map(function (b) {
        return '<button type="button" class="libreg__b ' + b[3] + '" data-accion="' + b[0] + '">' + CC.ui.icono('mas', 'i--sm') +
          '<span><strong>' + b[1] + '</strong><small>' + b[2] + '</small></span></button>';
      }).join('') + '</div>');

    out.push('<div class="section__head noprint" style="align-items:center;gap:10px;flex-wrap:wrap">' +
      '<div class="libreta__tabs chips">' + [['todo', 'Todas las cuentas']].concat(CC.Store.cuentas().map(function (k) { return [k.id, k.nombre]; })).map(function (t) {
        return '<button type="button" class="chip' + (libretaCuenta === t[0] ? ' is-on' : '') + '" data-libcuenta="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
      }).join('') + '</div>' +
      '<div class="chips">' + [['todos', 'Todos (' + r.filas.length + ')'],
        ['entra', 'Ingresos (' + r.filas.filter(function (f) { return f.entra > 0; }).length + ')'],
        ['sale', 'Egresos (' + r.filas.filter(function (f) { return f.sale > 0; }).length + ')']].map(function (t) {
        return '<button type="button" class="chip' + (libretaTipo === t[0] ? ' is-on' : '') + '" data-libtipo="' + t[0] + '">' + esc(t[1]) + '</button>';
      }).join('') + '</div>' +
      '</div>');

    var anio = ctx.periodo.slice(0, 4);
    out.push('<div class="hoja__filtros noprint"><span class="field__lab">Fecha</span>' +
      '<label>Del <input class="hoja__in" type="date" id="libDesde" value="' + esc(g.desde) + '"></label>' +
      '<label>al <input class="hoja__in" type="date" id="libHasta" value="' + esc(g.hasta) + '"></label>' +
      '<div class="chips">' + [['mes', CC.fmt.periodo(ctx.periodo)], ['q1', '1 al 15'], ['q2', '16 al fin de mes'], ['anio', 'Todo ' + anio]].map(function (t) {
        var x = rangoRapido(t[0], ctx.periodo), on = x ? x.desde === g.desde && x.hasta === g.hasta : !!g.mes;
        return '<button type="button" class="chip' + (on ? ' is-on' : '') + '" data-librango="' + t[0] + '">' + esc(t[1]) + '</button>';
      }).join('') + '</div></div>');

    out.push('<div class="recibo hoja__resumen"><h3 class="inf__sec">' + esc((todo ? 'Todas las cuentas' : nombreCuentaCorto(libretaCuenta)) + ' · ' + textoRango(g)) + '</h3>' +
      CC.Informes.tablaResumen({ inicial: r.sinSaldoCuenta ? null : r.inicial, ingresos: r.entra, egresos: r.sale, traspasos: r.traspasos,
        final: r.sinSaldoCuenta ? null : r.final, cuenta: todo ? null : libretaCuenta, desde: g.desde, hasta: g.hasta }) +
      '<p class="noprint er2__chqs"><a class="enlace" href="#/cheques">Administrar cheques</a></p></div>');

    var hoy = CC.per.de(CC.per.hoyISO()) === ctx.periodo ? CC.per.hoyISO() : ctx.periodo + '-01';
    var cols = todo ? 8 : 7;
    var n = 0;
    var filasVis = filtrarLibreta(r.filas);
    // Mallorca, 22-dic-2026: "un buscador que escriba y lo vea, como supón que pone efectivo". Junto a la tabla, con su total.
    var formas = ['Efectivo', 'Transferencia', 'Cheque', 'Tarjeta', 'Domiciliación'].filter(function (x) { return r.filas.some(function (f) { return CC.ui.coincide(f.forma, x); }); });
    out.push('<div class="libbusca noprint">' + CC.ui.cajaBuscar('qLibreta', libretaBusca, 'Escribe para buscar: efectivo, casa 12, vigilancia, TAG…') +
      '<div class="chips">' + formas.map(function (x) { return '<button type="button" class="chip" data-libforma="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>' +
      '<p class="libbusca__res" id="libRes" aria-live="polite" hidden></p></div>');
    out.push('<div class="hoja"><table id="tablaLibreta"><thead><tr><th class="hoja__n"></th><th>Fecha</th><th>Folio y recibo</th><th>Concepto</th>' +
      (todo ? '<th>Cuenta</th>' : '') + '<th class="r">Ingreso</th><th class="r">Egreso</th><th class="r">' + (r.sinSaldoCuenta ? 'Flujo' : 'Saldo') + '</th></tr></thead><tbody>' +
      // renglón para capturar, como el primero de una hoja en blanco
      '<tr class="hoja__captura noprint"><td class="hoja__n">+</td>' +
      '<td><input class="hoja__in" id="lFecha" type="date" value="' + esc(hoy) + '"></td>' +
      '<td class="hoja__auto">automático</td>' +
      '<td><div class="hoja__dos"><input class="hoja__in" id="lConcepto" placeholder="Concepto: jardinería, garrafones, renta de la casa club…" autocomplete="off" list="lConceptos">' +
      '<input class="hoja__in" id="lQuien" placeholder="¿Quién paga o a quién?" autocomplete="off"></div>' +
      '<datalist id="lConceptos">' + CC.Store.categorias().map(function (c) { return '<option value="' + esc(c.nombre) + '">'; }).join('') + '</datalist></td>' +
      (todo ? '<td><select class="hoja__in" id="lCuenta">' + CC.Store.cuentas().map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === 'caja' ? ' selected' : '') + '>' + esc(c.nombre) + '</option>';
      }).join('') + '</select></td>' : '') +
      '<td><input class="hoja__in r" id="lEntra" type="number" min="0" step="0.01" placeholder="0.00"></td>' +
      '<td><input class="hoja__in r" id="lSale" type="number" min="0" step="0.01" placeholder="0.00"></td>' +
      '<td class="r"><button type="button" class="btn btn--sm" id="lAgregar">Agregar</button></td></tr>' +
      (!r.sinSaldoCuenta ? '<tr class="hoja__ini"><td class="hoja__n">' + (++n) + '</td><td></td><td></td><td>Saldo inicial</td>' + (todo ? '<td></td>' : '') +
        '<td></td><td></td><td class="r">' + esc(m2(r.inicial)) + '</td></tr>' : '') +
      filasVis.map(function (f) {
        var bLib = textoBusqueda(f);
        return '<tr data-librow="1" data-libbusca="' + esc(bLib) + '" data-libentra="' + (f.entra || 0) + '" data-libsale="' + (f.sale || 0) + '"' +
          (f.tipo === 'traspaso' ? ' class="hoja__tras"' : '') + '><td class="hoja__n">' + (++n) + '</td>' +
          '<td class="mono" style="white-space:nowrap">' + esc(CC.fmt.fechaCorta(f.fecha)) + '</td>' +
          '<td style="white-space:nowrap">' + (f.folio ? (f.ref && f.tipo !== 'traspaso' ? '<button type="button" class="hoja__folio" data-hist="' + esc(f.ref) + '" title="Ver el detalle de este movimiento">' + esc(f.folio) + '</button>' : '<span class="mono muted" style="font-size:12px">' + esc(f.folio) + '</span>') : '') +
          (f.id || f.ref ? '<button type="button" class="enlace hoja__rec noprint" data-recibo="' + esc((f.id ? f.tipo : 'hist') + '|' + (f.id || f.ref)) + '">Ver recibo</button>' : '') +
          (f.id || (f.ref && f.tipo !== 'traspaso') ? '<span class="hoja__mas noprint"><button type="button" class="enlace" data-recedit="' + esc((f.id ? f.tipo : 'hist') + '|' + (f.id || f.ref)) + '">Editar</button> ' +
            '<button type="button" class="enlace enlace--crit" data-recdel="' + esc((f.id ? f.tipo : 'hist') + '|' + (f.id || f.ref)) + '">Eliminar</button> ' + CC.Adjuntos.enlace(f.id ? f.tipo : 'hist', f.id || f.ref) + '</span>' : '') + '</td>' +
          '<td>' + esc(f.concepto) + (f.categoria ? ' <span class="muted">· ' + esc(f.categoria) + '</span>' : '') + (f.forma && !f.cheque ? ' <span class="muted">· ' + esc(f.forma) + '</span>' : '') +
          (f.cheque ? ' <span class="pill ' + (f.cheque === 'girado' ? 'pill--warn">Cheque girado' : 'pill--good">Cheque pagado') + '</span>' : '') + (f.ajuste ? ' <span class="pill pill--mute">Corregido</span>' : '') +
          (f.porFirmar ? ' <span class="hoja__firma"><span class="pill pill--warn">Falta firma</span>' +
            '<button type="button" class="btn btn--sm btn--soft noprint" data-yafirmo="' + esc(f.id) + '">Ya firmó</button></span>'
            : f.firmadoPapel ? ' <span class="hoja__firmado" title="Firmado el ' + esc(CC.fmt.fechaCorta(f.firmadoPapel)) + '">✓ firmado</span>' : '') + '</td>' +
          (todo ? '<td class="muted" style="white-space:nowrap">' + esc(nombreCuentaCorto(f.cuenta)) + '</td>' : '') +
          '<td class="r hoja__entra">' + (f.entra ? esc(m2(f.entra)) : '') + '</td>' +
          '<td class="r hoja__sale">' + (f.sale ? esc(m2(f.sale)) : '') + '</td>' +
          '<td class="r">' + esc(m2(f.saldo)) + '</td></tr>';
      }).join('') +
      '<tr id="libVacio"' + (filasVis.length ? ' hidden' : '') + '><td class="hoja__n">—</td><td colspan="' + (cols - 1) + '" class="muted">Sin movimientos que coincidan</td></tr>' +
      '</tbody><tfoot><tr><td class="hoja__n"></td><td></td><td></td><td id="libPieCuenta">Total (' + filasVis.length + ' movimientos)</td>' + (todo ? '<td></td>' : '') +
      '<td class="r" id="libPieEntra">' + esc(m2(filasVis.reduce(function (a, f) { return a + f.entra; }, 0))) + '</td>' +
      '<td class="r" id="libPieSale">' + esc(m2(filasVis.reduce(function (a, f) { return a + f.sale; }, 0))) + '</td>' +
      '<td class="r">' + esc(m2(r.final)) + '</td></tr></tfoot>' +
      '</table></div>');

    out.push('<p class="field__hint libreta__nota">Las cuotas de las casas se suman solas desde Cobranza. ' +
      (todo ? 'Los traspasos entre el banco y la caja chica no cuentan como ingreso ni egreso. ' : '') +
      'Cada renglón que se agrega saca solo su recibo foliado para imprimir (I- si entra, E- si sale). En los egresos, cuando lo firmen, toca «Ya firmó». ' +
      'Toca <strong>Ver recibo</strong> en cualquier renglón para verlo, imprimirlo o descargarlo, también en los meses anteriores. ' +
      'Cualquier renglón se corrige con <strong>Editar</strong> o se quita con <strong>Eliminar</strong>, también los de meses anteriores: los saldos y los reportes se ajustan solos.' +
      (CC.Store.ajustesHistorico().length ? ' <button type="button" class="enlace noprint" data-cambioshist>Ver los cambios al histórico (' + CC.Store.ajustesHistorico().length + ')</button>' : '') + '</p>');
    return out.join('');
  },

  pagoCasa: function (ctx) { mostrarTodoLibreta(); CC.vistas.cobranza.formularioPago(null, ctx.periodo); },
  ingreso: function () { mostrarTodoLibreta(); formularioIngreso(); },
  egreso: function () { mostrarTodoLibreta(); CC.vistas.gastos.gasto(); },

  montar: function (raiz, ctx) {
    raiz.querySelectorAll('[data-libcuenta]').forEach(function (b) {
      b.onclick = function () { libretaCuenta = b.getAttribute('data-libcuenta'); CC.redibujar(); };
    });
    raiz.querySelectorAll('[data-libtipo]').forEach(function (b) {
      b.onclick = function () { libretaTipo = b.getAttribute('data-libtipo'); CC.redibujar(); };
    });
    CC.Historico.conectar(raiz);
    CC.Corregir.conectar(raiz);
    CC.Adjuntos.conectar(raiz);
    raiz.querySelectorAll('[data-librango]').forEach(function (b) {
      b.onclick = function () { libretaRango = rangoRapido(b.getAttribute('data-librango'), ctx.periodo); CC.redibujar(); };
    });
    ['libDesde', 'libHasta'].forEach(function (id) {
      raiz.querySelector('#' + id).onchange = function () {
        var d = raiz.querySelector('#libDesde').value, h = raiz.querySelector('#libHasta').value;
        if (!/^20\d\d-/.test(d) || !/^20\d\d-/.test(h)) return;
        // si la fecha que se acaba de mover pasa a la otra, la otra la acompaña
        if (d > h) { if (id === 'libDesde') h = d; else d = h; }
        libretaRango = { periodo: ctx.periodo, desde: d, hasta: h };
        CC.redibujar();
      };
    });
    var tblLib = raiz.querySelector('#tablaLibreta');
    if (tblLib) {
      var filtrarLib = function (txt) {
        libretaBusca = txt;
        var n = 0, sE = 0, sS = 0;
        tblLib.querySelectorAll('tbody tr[data-librow]').forEach(function (tr) {
          var ok = CC.ui.coincide(tr.getAttribute('data-libbusca'), txt, true);
          tr.hidden = !ok;
          if (ok) {
            n++;
            sE += Number(tr.getAttribute('data-libentra')) || 0;
            sS += Number(tr.getAttribute('data-libsale')) || 0;
          }
        });
        var vac = tblLib.querySelector('#libVacio');
        if (vac) vac.hidden = n > 0;
        var res = raiz.querySelector('#libRes'), hay = !!txt.trim(), g = rangoLibreta(ctx.periodo), anio = rangoRapido('anio', ctx.periodo);
        res.hidden = !hay;
        if (hay) res.innerHTML = '<strong>' + n + (n === 1 ? ' movimiento' : ' movimientos') + '</strong> con «' + CC.ui.esc(txt.trim()) + '»' + (n ? ' · Ingresos <strong>' + CC.fmt.money2(sE) + '</strong> · Egresos <strong>' + CC.fmt.money2(sS) + '</strong>' : '') +
          (g.desde === anio.desde && g.hasta === anio.hasta ? '' : ' <button type="button" class="enlace" id="libAnio">Buscar en todo ' + anio.desde.slice(0, 4) + '</button>');
        if (res.querySelector('#libAnio')) res.querySelector('#libAnio').onclick = function () { libretaRango = anio; CC.redibujar(); };
        raiz.querySelectorAll('[data-libforma]').forEach(function (b) { b.classList.toggle('is-on', CC.ui.normBusca(txt) === CC.ui.normBusca(b.getAttribute('data-libforma'))); });
        var pc = tblLib.querySelector('#libPieCuenta'), pe = tblLib.querySelector('#libPieEntra'), ps = tblLib.querySelector('#libPieSale');
        if (pc) pc.textContent = (txt.trim() ? 'Filtrados' : 'Total') + ' (' + n + (n === 1 ? ' movimiento)' : ' movimientos)');
        if (pe) pe.textContent = CC.fmt.money2(sE);
        if (ps) ps.textContent = CC.fmt.money2(sS);
      };
      var cajaLib = CC.ui.conectarBuscar(raiz, 'qLibreta', filtrarLib);
      raiz.querySelectorAll('[data-libforma]').forEach(function (b) {
        b.onclick = function () { cajaLib.value = b.classList.contains('is-on') ? '' : b.getAttribute('data-libforma'); cajaLib.dispatchEvent(new Event('input')); };
      });
      if (libretaBusca) filtrarLib(libretaBusca);
    }
    raiz.querySelectorAll('[data-recibo]').forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-recibo').split('|');
        CC.Vista.recibo(p[0], p[1]);
      };
    });
    raiz.querySelectorAll('[data-yafirmo]').forEach(function (b) {
      b.onclick = function () { yaFirmo(b.getAttribute('data-yafirmo')); };
    });
    var q = function (id) { return raiz.querySelector('#' + id); };
    // Escribir en Entra borra Sale y al revés: un renglón es una cosa o la otra
    q('lEntra').oninput = function () { if (q('lEntra').value) q('lSale').value = ''; };
    q('lSale').oninput = function () { if (q('lSale').value) q('lEntra').value = ''; };
    raiz.querySelectorAll('.hoja__captura .hoja__in').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q('lAgregar').click(); } });
    });
    q('lAgregar').onclick = function () { agregarRenglon(false); };
    function agregarRenglon(seguro) {
      var fecha = q('lFecha').value || CC.per.hoyISO();
      var concepto = q('lConcepto').value.trim();
      var entra = Number(q('lEntra').value) || 0, sale = Number(q('lSale').value) || 0;
      var cuenta = q('lCuenta') ? q('lCuenta').value : libretaCuenta;
      if (!concepto) { CC.ui.toast('Escribe el concepto', 'crit'); q('lConcepto').focus(); return; }
      if (!(entra > 0) && !(sale > 0)) { CC.ui.toast('Pon cuánto entra o cuánto sale', 'crit'); q('lEntra').focus(); return; }
      if (sale > 0 && cuenta === 'caja' && sale > CC.Model.saldoCuenta('caja') + 0.005) {
        CC.ui.toast('En la caja chica solo hay ' + CC.fmt.money2(CC.Model.saldoCuenta('caja')) + '. Ponlo en Banco o haz un traspaso.', 'crit');
        return;
      }
      if (entra > 0 && !seguro && pareceCuota(concepto)) {
        preguntarPagoCasa(concepto, fecha, function () { agregarRenglon(true); });
        return;
      }
      // en el celular la pestaña del recibo se abre ya, mientras se toca el botón
      var ventana = esCelular() ? window.open('', '_blank') : null;
      var quien = CC.Sesion.usuario() ? CC.Sesion.usuario().nombre : 'Administración';
      var nombre = q('lQuien').value.trim();
      try {
        if (sale > 0) {
          var g = CC.Store.agregarGasto({
            periodo: CC.per.de(fecha), fecha: fecha, fechaPago: fecha, categoria: categoriaDe(concepto), concepto: concepto,
            proveedor: nombre, autorizo: quien, monto: sale, metodo: cuenta === 'caja' ? 'Efectivo' : 'Transferencia', cuenta: cuenta,
            referencia: '', estado: 'pagado', nota: 'Capturado en Ingresos y egresos', recibo: false, identificacion: '',
            porFirmar: true
          });
          imprimirRecibo(CC.Comprobantes.reciboEgreso(g.id), ventana);
          CC.ui.toast('Egreso E-' + String(g.folioE).padStart(4, '0') + ' agregado: imprime el recibo para que lo firmen', 'good');
        } else {
          var i = CC.Store.agregarIngreso({
            fecha: fecha, concepto: concepto, nombre: nombre, unidadId: null, monto: entra,
            metodo: cuenta === 'caja' ? 'Efectivo' : 'Transferencia', cuenta: cuenta, referencia: '', categoria: concepto
          });
          imprimirRecibo(CC.Comprobantes.reciboIngreso(i.id), ventana);
          CC.ui.toast('Ingreso I-' + String(i.folio).padStart(4, '0') + ' agregado; recibo listo para imprimir', 'good');
        }
      } catch (err) {
        if (ventana) ventana.close();
        CC.ui.toast(err && err.message ? err.message : 'No se pudo guardar', 'crit');
      }
    }
  },

  imprimir: function (ctx) {
    CC.Vista.pantalla(nombreLibreta(rangoLibreta(ctx.periodo)));
  },

  /** Baja justo lo que se está viendo: la cuenta, las fechas, ingresos o egresos y lo que se haya buscado. */
  exportar: function (ctx) {
    var g = rangoLibreta(ctx.periodo), r = renglonesLibreta(g), todo = libretaCuenta === 'todo';
    var l = filtrarLibreta(r.filas).filter(function (f) { return CC.ui.coincide(textoBusqueda(f), libretaBusca, true); });
    // en el mismo orden que la pantalla
    var ord = CC.Ordenar.actual('tablaLibreta'), campo = ord && { Fecha: 'fecha', Ingreso: 'entra', Egreso: 'sale', Saldo: 'saldo', Flujo: 'saldo' }[ord.col];
    if (campo) l = CC.Ordenar.lista(l, function (f) { return f[campo] || (campo === 'saldo' ? 0 : null); }, ord.dir);
    var iniAbajo = campo && !(campo === 'fecha' && ord.dir === 'asc');
    var filaIni = function () { if (!r.sinSaldoCuenta) filas.push([t(''), t(''), t('Saldo inicial'), t(''), t(''), t(''), t(''), t(''), d(r.inicial)]); };
    var sum = function (k) { return Math.round(l.reduce(function (a, f) { return a + f[k]; }, 0) * 100) / 100; };
    var t = function (v, e) { return { v: v, t: 's', e: e || 'normal-txt' }; }, d = function (v, e) { return v === null || v === '' ? t('', (e || 'normal') + '-txt') : { v: v, t: 'n', e: (e || 'normal') + '-din' }; };
    var filas = [], unir = [];
    [[(CC.Store.condominio().nombre || 'Condominio').trim().toUpperCase(), 'cond'], ['Ingresos y egresos', 'titulo'],
      [(todo ? 'Todas las cuentas' : nombreCuentaCorto(libretaCuenta)) + ' · ' + textoRango(g) + (libretaTipo === 'entra' ? ' · solo ingresos' : libretaTipo === 'sale' ? ' · solo egresos' : '') +
        (libretaBusca.trim() ? ' · búsqueda: ' + libretaBusca.trim() : ''), 'sub']].forEach(function (x) {
      filas.push([t(x[0], x[1])]); unir.push('A' + filas.length + ':I' + filas.length);
    });
    filas.push([]);
    // el resumen financiero, igual que en la pantalla
    document.querySelectorAll('#view .hoja__resumen .er2 tr').forEach(function (tr) {
      var c = Array.prototype.map.call(tr.children, function (x) { return x.textContent.replace(/\s+/g, ' ').trim(); });
      var rol = tr.parentNode.tagName === 'THEAD' ? 'hdr' : /--bien/.test(tr.className) ? 'bien' : /--mal/.test(tr.className) ? 'mal' : /er2__fin/.test(tr.className) ? 'fin' : /er2__sec/.test(tr.className) ? 'sec' : 'normal';
      var n = /\$/.test(c[1]) ? Number(c[1].replace(/[^\d.]/g, '')) * (/^-/.test(c[1]) ? -1 : 1) : null, q = /%$/.test(c[2]) && rol !== 'hdr' ? parseFloat(c[2]) / 100 : null;
      filas.push([t('', rol + '-txt'), t('', rol + '-txt'), t(c[0], rol + '-txt'), n === null ? t(c[1], rol + '-txt') : d(n, rol), q === null ? t(c[2], rol + '-txt') : { v: q, t: 'n', e: rol + '-pct' }]);
    });
    filas.push([]);
    filas.push(['Fecha', 'Folio', 'Concepto', 'Categoría', 'Forma de pago', 'Cuenta', 'Ingreso', 'Egreso', 'Saldo'].map(function (x) { return t(x, 'hdr-txt'); }));
    if (!iniAbajo) filaIni();
    l.forEach(function (f) {
      filas.push([t(CC.fmt.fechaCorta(f.fecha)), t(f.folio || ''), t(f.concepto), t(f.categoria || ''), t(f.forma || ''), t(nombreCuentaCorto(f.cuenta)), d(f.entra || ''), d(f.sale || ''), r.sinSaldoCuenta ? t('') : d(f.saldo)]);
    });
    if (iniAbajo) filaIni();
    filas.push([t('', 'tot-txt'), t('', 'tot-txt'), t('Total (' + l.length + ' movimientos)', 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), t('', 'tot-txt'), d(sum('entra'), 'tot'), d(sum('sale'), 'tot'), r.sinSaldoCuenta ? t('', 'tot-txt') : d(r.final, 'tot')]);
    CC.Xlsx.descargar(nombreLibreta(g), { filas: filas, anchos: [12, 12, 70, 28, 18, 20, 16, 16, 16], unir: unir, hoja: 'Ingresos y egresos', horizontal: true });
  }
};

function nombreLibreta(g) {
  return (CC.Store.condominio().nombre || 'Condominio').trim() + ' - Ingresos y egresos ' + textoRango(g).replace(/\//g, '-') + (libretaCuenta === 'todo' ? '' : ' - ' + nombreCuentaCorto(libretaCuenta));
}
