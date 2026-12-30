/* views/folios.js — el control de folios: que no falte ninguno.
 *
 * Fernando, 27-oct-2026, con las notas de la administración de Mallorca sobre la
 * póliza de CondoVive ("ver folios"): "que sean foliados para que no haya ninguna
 * trampa". Cada documento lleva un folio consecutivo que pone el sistema y nada se
 * borra: lo que se cancela conserva su folio con el motivo y las correcciones
 * guardan lo que decía antes. Aquí se ve, serie por serie, que van completos, y se
 * busca un folio para comparar un recibo en papel contra lo que dice el sistema.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

var folioBuscado = '';
var filtroBitacora = { quien: 'todos', texto: '' };

/** Todas las series con sus documentos, en la misma forma. */
function seriesFolios() {
  var meta = CC.Store.estado().meta;
  var casa = function (id) {
    var u = CC.Store.unidad(id);
    return u ? 'Casa ' + u.clave + (u.propietario ? ' · ' + u.propietario : '') : '';
  };
  var cuenta = function (id) { var c = CC.Store.cuenta(id); return c ? c.nombre : id; };
  return [
    {
      pre: 'P-', nombre: 'Recibos de pago', uno: 'Recibo de pago', contador: meta.folioPago,
      docs: CC.Store.todosLosPagos().map(function (p) {
        return { tipo: 'pago', id: p.id, n: p.folio, fecha: p.fecha, quien: casa(p.unidadId), monto: p.monto,
          concepto: 'Pago ' + (p.metodo ? 'en ' + p.metodo.toLowerCase() : '') + ' aplicado a ' + CC.fmt.periodo(p.periodo),
          cancelado: !!p.cancelado, motivo: p.motivoCancelacion, corr: 0, unidadId: p.unidadId };
      })
    },
    {
      pre: 'E-', nombre: 'Recibos de egreso', uno: 'Recibo de egreso', contador: meta.folioEgreso,
      docs: CC.Store.gastos().map(function (g) {
        return { tipo: 'egreso', id: g.id, n: g.folioE, fecha: g.fecha, quien: g.proveedor || '', monto: g.monto,
          concepto: g.concepto + (g.autorizo ? ' · autorizó ' + g.autorizo : ''),
          cancelado: g.estado === 'cancelado', motivo: g.motivoCancelacion, corr: (g.historial || []).length };
      })
    },
    {
      pre: 'I-', nombre: 'Recibos de ingreso', uno: 'Recibo de ingreso', contador: meta.folioIngreso,
      docs: CC.Store.ingresos().map(function (i) {
        return { tipo: 'ingreso', id: i.id, n: i.folio, fecha: i.fecha, quien: i.nombre || casa(i.unidadId), monto: i.monto,
          concepto: i.concepto, cancelado: !!i.cancelado, motivo: i.motivoCancelacion || '', corr: (i.historial || []).length };
      })
    },
    {
      pre: 'T-', nombre: 'Traspasos entre cuentas', uno: 'Traspaso', contador: meta.folioTraspaso,
      docs: CC.Store.traspasos().map(function (t) {
        return { tipo: 'traspaso', id: t.id, n: t.folio, fecha: t.fecha, quien: cuenta(t.de) + ' → ' + cuenta(t.a), monto: t.monto,
          concepto: t.nota || 'Traspaso', cancelado: !!t.cancelado, motivo: t.motivoCancelacion || '', corr: (t.historial || []).length };
      })
    },
    {
      pre: 'CV-', nombre: 'Convenios de pago', uno: 'Convenio de pago', contador: meta.folioConvenio,
      docs: CC.Store.convenios().map(function (c) {
        return { tipo: 'convenio', id: c.id, n: c.folio, fecha: c.fecha, quien: casa(c.unidadId), monto: c.adeudo,
          concepto: 'Convenio en ' + c.parcialidades + ' parcialidades', cancelado: c.estado === 'cancelado', motivo: '', corr: 0 };
      })
    }
  ].map(function (s) {
    // Los de casas de prueba eliminadas: el número sigue ocupado y se dice por qué
    CC.Store.foliosBaja().forEach(function (b) {
      if (b.pre !== s.pre) return;
      s.docs.push({ tipo: 'baja', id: null, n: b.folio, fecha: b.fecha, quien: 'Casa ' + b.clave, monto: b.monto,
        concepto: 'De una casa de prueba que se eliminó', cancelado: true, motivo: 'Casa de prueba eliminada el ' + CC.fmt.fechaCorta(b.baja), corr: 0 });
    });
    // Del 1 al último folio dado: cuáles faltan y cuáles se repiten
    var veces = {}, max = Number(s.contador) || 0;
    s.docs.forEach(function (d) {
      var n = Number(d.n) || 0;
      if (n > 0) { veces[n] = (veces[n] || 0) + 1; if (n > max) max = n; }
    });
    s.ultimo = max;
    s.faltan = [];
    for (var n = 1; n <= max; n++) if (!veces[n]) s.faltan.push(n);
    s.repetidos = Object.keys(veces).filter(function (k) { return veces[k] > 1; }).map(Number);
    s.sinFolio = s.docs.filter(function (d) { return !(Number(d.n) > 0); }).length;
    s.cancelados = s.docs.filter(function (d) { return d.cancelado; });
    s.corregidos = s.docs.filter(function (d) { return d.corr > 0; }).length;
    return s;
  });
}

function textoFolio(s, n) { return s.pre + String(n).padStart(4, '0'); }

/** "E-12", "e 0012", "P-0345" o solo "345" (lo busca en todas las series). */
function buscarFolios(series, texto) {
  var m = String(texto || '').trim().match(/^(cv|p|e|i|t)?\s*-?\s*0*(\d+)$/i);
  if (!m) return null;
  var pre = m[1] ? m[1].toUpperCase() + '-' : null, n = Number(m[2]);
  var hallados = [];
  series.forEach(function (s) {
    if (pre && s.pre !== pre) return;
    s.docs.forEach(function (d) { if (Number(d.n) === n) hallados.push({ serie: s, doc: d }); });
  });
  return { pre: pre, n: n, hallados: hallados };
}

function pdfDeFolio(d) {
  var C = CC.Comprobantes;
  if (d.tipo === 'pago') return C.reciboPago(d.id);
  if (d.tipo === 'egreso') return C.reciboEgreso(d.id);
  if (d.tipo === 'ingreso') return C.reciboIngreso(d.id);
  if (d.tipo === 'traspaso') return C.polizaTraspaso(d.id);
  return C.convenio(d.id);
}

/** Las líneas de la bitácora que pasan el filtro, la más reciente primero. */
function lineasBitacora() {
  var f = filtroBitacora;
  return CC.Store.bitacora().slice().reverse().filter(function (b) {
    if (f.quien === 'nadie' && b.por) return false;
    if (f.quien !== 'todos' && f.quien !== 'nadie' && (!b.por || b.por.id !== f.quien)) return false;
    return CC.ui.coincide(b.accion + ' ' + b.detalle + ' ' + (b.por ? b.por.nombre : ''), f.texto);
  });
}

CC.vistas.folios = {
  titulo: 'Folios y bitácora',
  sub: function () {
    var s = seriesFolios();
    var faltan = s.reduce(function (a, x) { return a + x.faltan.length + x.repetidos.length; }, 0);
    var total = s.reduce(function (a, x) { return a + x.docs.length; }, 0);
    return total + ' documentos con folio · ' + (faltan ? 'revisar: faltan o se repiten folios' : 'ninguno falta');
  },
  acciones: function () {
    return [
      { texto: 'Folios a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'exportar' },
      { texto: 'Bitácora a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'exportarBitacora' }
    ];
  },

  render: function () {
    var esc = CC.ui.esc;
    var series = seriesFolios();
    var out = [];
    var problemas = series.filter(function (s) { return s.faltan.length || s.repetidos.length || s.sinFolio; });

    out.push('<div class="note"><div>Cada recibo, traspaso y convenio lleva un <strong>folio consecutivo que pone el sistema</strong>; ' +
      'nadie lo escoge. <strong>Nada se borra:</strong> lo que se cancela conserva su folio con el motivo, y lo que se corrige guarda lo que decía antes. ' +
      'Si alguien trae un recibo en papel, busca aquí su folio: si el nombre o el monto no coinciden, el papel está alterado.</div></div>');

    /* --- Buscar un folio --- */
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Buscar un folio</h3>' +
      '<span class="eyebrow">Por ejemplo P-0012, E-0007 o solo el número</span></div>' +
      '<div class="panelbox__body"><div class="fila2" style="max-width:460px">' +
      '<label class="search"><svg class="i"><use href="#i-buscar"/></svg>' +
      '<input class="input mono" id="fBuscar" value="' + esc(folioBuscado) + '" placeholder="P-0012" autocomplete="off" aria-label="Folio"></label>' +
      '<button class="btn" id="fIr">Buscar</button></div>' +
      '<div id="fResultado" style="margin-top:14px"></div></div></div>');

    /* --- Serie por serie --- */
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Folios por serie</h3>' +
      '<span class="eyebrow">' + (problemas.length ? 'hay folios por aclarar' : 'todas las series van completas') + '</span></div>' +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th>Serie</th><th>Documento</th><th class="r">Emitidos</th>' +
      '<th class="r">Vigentes</th><th class="r">Cancelados</th><th class="r">Corregidos</th><th>Faltan</th></tr></thead><tbody>' +
      series.map(function (s) {
        var mal = s.faltan.length || s.repetidos.length || s.sinFolio;
        var detalle = [];
        if (s.faltan.length) detalle.push('faltan ' + s.faltan.slice(0, 8).map(function (n) { return textoFolio(s, n); }).join(', ') +
          (s.faltan.length > 8 ? ' y ' + (s.faltan.length - 8) + ' más' : ''));
        if (s.repetidos.length) detalle.push('repetidos ' + s.repetidos.map(function (n) { return textoFolio(s, n); }).join(', '));
        if (s.sinFolio) detalle.push(s.sinFolio + ' sin folio');
        return '<tr><td class="mono strong">' + esc(s.pre.replace('-', '')) + '</td>' +
          '<td><div class="cellstack"><span>' + esc(s.nombre) + '</span><small>' +
          (s.ultimo ? 'del ' + esc(textoFolio(s, 1)) + ' al ' + esc(textoFolio(s, s.ultimo)) : 'todavía ninguno') + '</small></div></td>' +
          '<td class="r">' + s.ultimo + '</td>' +
          '<td class="r strong">' + (s.docs.length - s.cancelados.length) + '</td>' +
          '<td class="r">' + (s.cancelados.length || '—') + '</td>' +
          '<td class="r">' + (s.corregidos || '—') + '</td>' +
          '<td>' + (mal ? '<span class="pill pill--crit">' + esc(detalle.join(' · ')) + '</span>'
            : '<span class="pill pill--good">Ninguno</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>');

    /* --- Cancelados, con su motivo --- */
    var cancelados = [];
    series.forEach(function (s) { s.cancelados.forEach(function (d) { cancelados.push({ serie: s, doc: d }); }); });
    cancelados.sort(function (a, b) { return (b.doc.fecha || '') < (a.doc.fecha || '') ? -1 : 1; });
    out.push('<div class="panelbox"><div class="panelbox__head"><h3>Cancelados</h3>' +
      '<span class="eyebrow">' + cancelados.length + (cancelados.length === 1 ? ' documento' : ' documentos') + ' · siguen con su folio</span></div>' +
      (cancelados.length
        ? '<div class="tablewrap"><table class="ledger"><thead><tr><th>Folio</th><th>Fecha</th><th>Documento</th><th>De quién</th>' +
          '<th class="r">Monto</th><th>Motivo</th></tr></thead><tbody>' +
          cancelados.map(function (x) {
            return '<tr><td class="mono" style="font-size:12px">' + esc(textoFolio(x.serie, x.doc.n)) + '</td>' +
              '<td class="mono" style="font-size:12px">' + esc(CC.fmt.fechaCorta(x.doc.fecha)) + '</td>' +
              '<td>' + esc(x.serie.uno) + '</td>' +
              '<td>' + esc(x.doc.quien || '—') + '</td>' +
              '<td class="r">' + esc(CC.fmt.money2(x.doc.monto)) + '</td>' +
              '<td>' + esc(x.doc.motivo || '—') + '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty"><strong>Ninguno cancelado</strong><p>Si se cancela un pago o un egreso, aparece aquí con su motivo.</p></div>') +
      '</div>');

    /* --- Bitácora: quién hizo qué --- */
    var todas = lineasBitacora(), MAX = 300;
    var personas = CC.Store.usuarios();
    out.push('<div class="panelbox" id="bitacora"><div class="panelbox__head"><h3>Bitácora: quién hizo qué</h3>' +
      '<span class="eyebrow">' + todas.length + (todas.length === 1 ? ' movimiento' : ' movimientos') + ' · no se puede borrar</span></div>' +
      '<div class="panelbox__body formrow" style="border-bottom:1px solid var(--rule)">' +
      '<select class="input input--sm" id="bQuien" aria-label="Persona" style="max-width:220px"><option value="todos">Todas las personas</option>' +
      personas.map(function (u) {
        return '<option value="' + esc(u.id) + '"' + (filtroBitacora.quien === u.id ? ' selected' : '') + '>' + esc(u.nombre) + (u.activo ? '' : ' (de baja)') + '</option>';
      }).join('') + '<option value="nadie"' + (filtroBitacora.quien === 'nadie' ? ' selected' : '') + '>Sin usuario (antes de las contraseñas)</option></select>' +
      CC.ui.cajaBuscar('bTexto', filtroBitacora.texto, 'Buscar: canceló, casa 12, E-0007…', 'search--sm') + '</div>' +
      (todas.length
        ? '<div class="tablewrap"><table class="ledger"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué hizo</th><th>Detalle</th></tr></thead><tbody>' +
          todas.slice(0, MAX).map(function (b) {
            var grave = /^(Canceló|Borró|Eliminó|Condonó|Reabrió|Corrigió|Dio de baja|Abrió una base|Cambió los datos de la cuenta)/.test(b.accion);
            return '<tr' + (grave ? ' class="row--warn"' : '') + '><td class="mono" style="font-size:12px;white-space:nowrap">' +
              esc(CC.fmt.fechaCorta(b.fecha)) + ' ' + esc(CC.fmt.local(b.fecha).slice(11, 16)) + '</td>' +
              '<td>' + (b.por ? esc(b.por.nombre) : '<span class="muted">—</span>') + '</td>' +
              '<td class="strong">' + esc(b.accion) + '</td><td>' + esc(b.detalle || '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          (todas.length > MAX ? '<div class="panelbox__body"><p class="field__hint">Se muestran los ' + MAX + ' más recientes; en Excel van todos.</p></div>' : '')
        : '<div class="empty"><strong>Sin movimientos</strong><p>Cada pago, egreso, corrección o cancelación queda aquí con quién la hizo.</p></div>') +
      '</div>');

    return out.join('');
  },

  montar: function (raiz, ctx, redibujar) {
    var esc = CC.ui.esc;
    raiz.querySelector('#bQuien').onchange = function () { filtroBitacora.quien = this.value; redibujar(); };
    var espera = null;
    CC.ui.conectarBuscar(raiz, 'bTexto', function (val) {
      clearTimeout(espera);
      espera = setTimeout(function () { filtroBitacora.texto = val; redibujar(true); }, 220);
    });
    if (ctx.param) {
      var ancla = raiz.querySelector('#' + ctx.param);
      if (ancla) setTimeout(function () { ancla.scrollIntoView({ block: 'start' }); }, 60);
    }
    var inp = raiz.querySelector('#fBuscar');
    var caja = raiz.querySelector('#fResultado');

    function buscar() {
      folioBuscado = inp.value.trim();
      if (!folioBuscado) { caja.innerHTML = ''; return; }
      var r = buscarFolios(seriesFolios(), folioBuscado);
      if (!r) { caja.innerHTML = '<p class="muted">Escribe el folio como viene en el papel: P-0012, E-0007…</p>'; return; }
      if (!r.hallados.length) {
        caja.innerHTML = '<div class="note note--crit"><div><strong>No existe ' + esc(r.pre ? r.pre + String(r.n).padStart(4, '0') : 'ningún folio ' + r.n) +
          '.</strong> Si alguien tiene un recibo con ese folio, no salió de este sistema.</div></div>';
        return;
      }
      caja.innerHTML = r.hallados.map(function (h, i) {
        var d = h.doc;
        return '<div class="recibo recibo--comp' + (d.cancelado ? ' recibo--cancelado' : '') + '" style="margin-bottom:10px">' +
          '<div class="recibo__head"><div><p class="eyebrow">' + esc(h.serie.uno) + '</p>' +
          '<h3>' + esc(d.quien || '—') + '</h3>' +
          '<p class="muted" style="font-size:12.5px;margin-top:4px">' + esc(d.concepto || '') + '</p></div>' +
          '<div class="recibo__folio">Folio ' + esc(textoFolio(h.serie, d.n)) + '<br>' + esc(CC.fmt.fechaCorta(d.fecha)) + '<br>' +
          (d.cancelado ? '<span class="pill pill--crit">Cancelado</span>' : '<span class="pill pill--good">Vigente</span>') + '</div></div>' +
          (d.cancelado && d.motivo ? '<p style="font-size:13px;margin:0 0 8px">Motivo: ' + esc(d.motivo) + '</p>' : '') +
          (d.corr ? '<p class="muted" style="font-size:12.5px;margin:0 0 8px">Se corrigió ' + d.corr + (d.corr === 1 ? ' vez' : ' veces') +
            '; lo que decía antes queda en su historial.</p>' : '') +
          '<div class="recibo__tot"><span>Monto en el sistema</span><strong>' + esc(CC.fmt.money2(d.monto)) + '</strong></div>' +
          '<div class="recibo__acciones noprint">' +
          (d.tipo === 'baja' || (d.tipo === 'pago' && d.cancelado) ? '' : '<button class="btn btn--sm btn--soft" data-fpdf="' + i + '">' +
            CC.ui.icono('imprimir', 'i--sm') + ' Descargar PDF</button>') +
          (d.tipo === 'egreso' ? '<button class="btn btn--sm btn--ghost" data-fabrir="' + i + '">' + (d.cancelado ? 'Ver' : 'Ver o corregir') + '</button>' : '') +
          (d.unidadId ? '<a class="btn btn--sm btn--ghost" href="#/unidad/' + esc(d.unidadId) + '">Ver la casa</a>' : '') +
          '</div></div>';
      }).join('');
      caja.querySelectorAll('[data-fpdf]').forEach(function (b) {
        b.onclick = function () { CC.Comprobantes.descargar(pdfDeFolio(r.hallados[Number(b.getAttribute('data-fpdf'))].doc)); };
      });
      caja.querySelectorAll('[data-fabrir]').forEach(function (b) {
        b.onclick = function () { CC.vistas.gastos.editar(r.hallados[Number(b.getAttribute('data-fabrir'))].doc.id); };
      });
    }

    raiz.querySelector('#fIr').onclick = buscar;
    inp.onkeydown = function (e) { if (e.key === 'Enter') buscar(); };
    if (folioBuscado) buscar();
  },

  exportarBitacora: function () {
    CC.ui.descargarCSV('Bitacora ' + CC.per.hoyISO(), ['Fecha', 'Hora', 'Quién', 'Qué hizo', 'Detalle'],
      CC.Store.bitacora().map(function (b) {
        return [CC.fmt.local(b.fecha).slice(0, 10), CC.fmt.local(b.fecha).slice(11, 19), b.por ? b.por.nombre : '', b.accion, b.detalle || ''];
      }));
  },

  /** Todos los folios en una hoja de Excel, para la auditoría. */
  exportar: function () {
    var filas = [];
    seriesFolios().forEach(function (s) {
      s.docs.slice().sort(function (a, b) { return (a.n || 0) - (b.n || 0); }).forEach(function (d) {
        filas.push([textoFolio(s, d.n || 0), s.nombre, d.fecha || '', d.quien || '', d.concepto || '', Number(d.monto) || 0,
          d.cancelado ? 'Cancelado' : 'Vigente', d.motivo || '', d.corr || 0]);
      });
      s.faltan.forEach(function (n) { filas.push([textoFolio(s, n), s.nombre, '', '', 'FALTA ESTE FOLIO', '', '', '', '']); });
    });
    CC.ui.descargarCSV('Control de folios ' + CC.per.hoyISO(),
      ['Folio', 'Serie', 'Fecha', 'De quién', 'Concepto', 'Monto', 'Estado', 'Motivo de cancelación', 'Correcciones'], filas);
  }
};
