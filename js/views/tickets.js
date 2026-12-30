/* views/tickets.js — buzón de quejas y reportes de los vecinos (los "tickets" de CondoVive).
 *
 * El vecino reporta algo (por WhatsApp, en persona o desde el portal) y la
 * administración lo anota con su folio R-0001. Cada reporte va de activo → en
 * proceso → resuelto, con su seguimiento, y al vecino se le puede avisar por
 * WhatsApp en cada paso. Arriba, cuántos hay por categoría y en cuántos días se
 * resuelven en promedio (lo que en CondoVive es "Reporte de tickets").
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

var filtroTickets = 'abiertos';
var buscaTickets = '';

var CATEGORIAS_TICKET = ['Mascotas', 'Ruido', 'Basura', 'Estacionamiento', 'Seguridad', 'Agua', 'Alumbrado',
  'Jardinería', 'Áreas comunes', 'Mantenimiento', 'Vecinos', 'Administración', 'Otro'];
var ESTADO_TICKET = {
  activo: { texto: 'Activo', clase: 'pill--crit' },
  pendiente: { texto: 'En proceso', clase: 'pill--warn' },
  resuelto: { texto: 'Resuelto', clase: 'pill--good' },
  cancelado: { texto: 'Cancelado', clase: 'pill--mute' }
};

var CC_T = {
  folio: function (t) { return 'R-' + String(t.folio || 0).padStart(4, '0'); },
  casa: function (t) { var u = CC.Store.unidad(t.unidadId); return u ? u.clave : (t.casaTexto || '—'); },
  pill: function (t) {
    var e = ESTADO_TICKET[t.estado] || ESTADO_TICKET.activo;
    return '<span class="pill ' + e.clase + '">' + e.texto + '</span>';
  },
  /** Días que lleva abierto, o los que tardó en resolverse. */
  dias: function (t) {
    var fin = t.estado === 'resuelto' && t.resuelto ? t.resuelto : CC.per.hoyISO();
    var d = Math.round((new Date(fin + 'T12:00:00') - new Date(String(t.fecha).slice(0, 10) + 'T12:00:00')) / 864e5);
    return Math.max(0, d || 0);
  },
  /** El teléfono de quien reportó: el del arrendatario si reportó el residente de una casa rentada. */
  tel: function (t) {
    var u = CC.Store.unidad(t.unidadId);
    if (!u) return '';
    var delInq = t.perfil === 'Residente' && u.inquilino && u.telInquilino;
    return CC.Comprobantes.telWa(delInq ? u.telInquilino : (u.telefono || u.telInquilino));
  },
  mensaje: function (t) {
    var c = CC.Store.condominio().nombre || 'la administración';
    var ult = (t.seguimiento || []).filter(function (s) { return s.texto; }).slice(-1)[0];
    var e = t.estado === 'resuelto' ? 'ya quedó *resuelto*' : t.estado === 'pendiente' ? 'está *en proceso*' : t.estado === 'cancelado' ? 'se cerró' : 'lo *recibimos* y ya lo estamos viendo';
    return 'Hola' + (t.quien ? ' ' + String(t.quien).split(' ')[0] : '') + ', le escribe ' + c + '.\n' +
      'Su reporte *' + CC_T.folio(t) + '* (' + (t.categoria || 'reporte') + ') ' + e + '.' +
      (ult && t.estado !== 'activo' ? '\n' + ult.texto : '') + '\nGracias por avisarnos.';
  }
};

/** Anotar un reporte nuevo. pre.unidadId fija la casa (desde el portal o la ficha de la casa). */
function formularioTicket(pre) {
  pre = pre || {};
  var esc = CC.ui.esc;
  var casas = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
  var fija = pre.unidadId ? CC.Store.unidad(pre.unidadId) : null;
  CC.ui.modal('Anotar un reporte' + (fija ? ' — casa ' + fija.clave : ''),
    '<div class="formgrid">' +
    (fija ? '' :
      '<label class="field"><span class="field__lab">Casa</span><select class="input" id="tkCasa">' +
      '<option value="">Elige la casa…</option>' + casas.map(function (u) {
        return '<option value="' + esc(u.id) + '">' + esc(u.clave) + (u.propietario || u.inquilino ? ' — ' + esc(u.inquilino || u.propietario) : '') + '</option>';
      }).join('') + '<option value="-">Sin casa (área común, caseta…)</option></select></label>') +
    '<label class="field"><span class="field__lab">Quién reporta</span><select class="input" id="tkPerfil">' +
    ['Propietario', 'Residente', 'Comité', 'Vigilancia', 'Administración'].map(function (p) {
      return '<option' + (p === (pre.perfil || 'Propietario') ? ' selected' : '') + '>' + p + '</option>';
    }).join('') + '</select></label>' +
    '<label class="field"><span class="field__lab">Nombre</span><input class="input" id="tkQuien" placeholder="Se llena con el de la casa"></label>' +
    '<label class="field"><span class="field__lab">Categoría</span><select class="input" id="tkCat">' +
    CATEGORIAS_TICKET.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
    '<label class="field"><span class="field__lab">Fecha</span><input class="input" type="date" id="tkFecha" value="' + esc(CC.per.hoyISO()) + '" max="' + esc(CC.per.hoyISO()) + '"></label>' +
    '</div>' +
    '<label class="field" style="margin-top:14px"><span class="field__lab">Qué pasa</span>' +
    '<textarea class="input" id="tkTexto" rows="3" placeholder="Ej.: dejan las heces del perro en el andador frente a la casa"></textarea></label>' +
    '<div class="field" style="margin-top:12px"><span class="field__lab">Foto (opcional)</span>' +
    '<label class="btn btn--ghost btn--sm" style="width:auto;display:inline-flex"><input type="file" id="tkFoto" accept="image/*" hidden><span id="tkFotoEtiq">Poner foto</span></label>' +
    '<div id="tkFotoPrev" style="margin-top:8px;max-width:260px"></div></div>' +
    '<label class="check" style="margin-top:10px"><input type="checkbox" id="tkAvisar" checked> Avisarle por WhatsApp que se recibió (con su folio)</label>' +
    '<div class="formactions">' +
    '<button type="button" class="btn btn--ghost" id="tkCancel">Cancelar</button>' +
    '<button type="button" class="btn" id="tkOk">Guardar reporte</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      var foto = null;
      var llenarNombre = function () {
        var u = fija || CC.Store.unidad(q('tkCasa') ? q('tkCasa').value : '');
        if (!u) return;
        var n = q('tkPerfil').value === 'Residente' && u.inquilino ? u.inquilino : u.propietario;
        if (n && (!q('tkQuien').value || q('tkQuien').dataset.auto)) { q('tkQuien').value = n; q('tkQuien').dataset.auto = '1'; }
      };
      if (q('tkCasa')) q('tkCasa').onchange = llenarNombre;
      q('tkPerfil').onchange = llenarNombre;
      q('tkQuien').oninput = function () { delete q('tkQuien').dataset.auto; };
      llenarNombre();
      q('tkFoto').onchange = function () {
        var f = q('tkFoto').files && q('tkFoto').files[0];
        if (!f) return;
        CC.Archivos.comprimir(f, 1200, 0.7).then(function (d) {
          foto = d;
          q('tkFotoPrev').innerHTML = '<img src="' + d + '" alt="Foto del reporte" style="max-width:100%;border-radius:6px;display:block">';
          q('tkFotoEtiq').textContent = 'Cambiar foto';
        }, function (err) { CC.ui.toast(err.message || 'No se pudo leer la imagen', 'crit'); });
      };
      q('tkCancel').onclick = CC.ui.cerrarModal;
      q('tkOk').onclick = function () {
        var casa = fija ? fija.id : q('tkCasa').value;
        var texto = q('tkTexto').value.trim();
        if (!casa) { CC.ui.toast('Falta la casa (o "Sin casa")', 'crit'); return; }
        if (!texto) { CC.ui.toast('Falta escribir qué pasa', 'crit'); return; }
        q('tkOk').disabled = true;
        var avisar = q('tkAvisar').checked, perfil = q('tkPerfil').value, quien = q('tkQuien').value.trim(),
          cat = q('tkCat').value, fecha = q('tkFecha').value || CC.per.hoyISO();
        (foto ? CC.Archivos.guardar(foto, 'foto') : Promise.resolve(null)).then(function (fotoId) {
          var t = CC.Store.agregarTicket({
            fecha: fecha, unidadId: casa === '-' ? null : casa,
            perfil: perfil, quien: quien, categoria: cat,
            comentario: texto, fotoId: fotoId || null, origen: pre.origen || 'administración'
          });
          CC.ui.cerrarModal();
          CC.ui.toast('Reporte ' + CC_T.folio(t) + ' guardado', 'good');
          var tel = CC_T.tel(t);
          if (avisar && tel) window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(CC_T.mensaje(t)), '_blank', 'noopener');
          else if (avisar && t.unidadId) CC.ui.toast('La casa no tiene teléfono: no se pudo avisar por WhatsApp', 'warn');
        });
      };
    });
}

/** Ver un reporte: sus datos, la foto, el seguimiento y cambiarle el estado. */
function verTicket(id) {
  var esc = CC.ui.esc, t = CC.Store.ticket(id);
  if (!t) return;
  var NOMBRE = { activo: 'Activo', pendiente: 'En proceso', resuelto: 'Resuelto', cancelado: 'Cancelado' };
  var tel = CC_T.tel(t);
  var fila = function (k, v) { return v ? '<div style="display:flex;gap:10px;padding:3px 0"><span class="muted" style="min-width:120px">' + esc(k) + '</span><span>' + v + '</span></div>' : ''; };
  CC.ui.modal('Reporte ' + CC_T.folio(t),
    fila('Estado', CC_T.pill(t) + ' <small class="muted">' + (t.estado === 'resuelto' ? 'se resolvió en ' + CC_T.dias(t) + ' días' : 'lleva ' + CC_T.dias(t) + ' días') + '</small>') +
    fila('Fecha', esc(CC.fmt.fecha(String(t.fecha).slice(0, 10)))) +
    fila('Casa', t.unidadId ? '<a href="#/unidad/' + esc(t.unidadId) + '" data-tkcerrar="1">' + esc(CC_T.casa(t)) + '</a>' : 'Sin casa') +
    fila('Reportó', esc((t.quien || '—') + ' · ' + (t.perfil || ''))) +
    fila('Categoría', esc(t.categoria || '')) +
    (t.origen === 'condovive' ? fila('Origen', 'Traído de CondoVive' + (t.cvId ? ' (ticket ' + esc(t.cvId) + ')' : '')) : '') +
    '<div class="panelbox" style="margin:10px 0;padding:10px 12px;white-space:pre-wrap">' + esc(t.comentario || '') + '</div>' +
    (t.fotoId ? '<div data-img="' + esc(t.fotoId) + '" data-alt="Foto del reporte" style="max-width:320px;margin-bottom:10px"></div>' : '') +
    ((t.seguimiento || []).length ? '<p class="field__lab" style="margin:8px 0 4px">Seguimiento</p><ul class="reslista">' +
      t.seguimiento.map(function (s) {
        return '<li><span>' + (s.cambio ? '<b>' + esc(NOMBRE[s.cambio] || s.cambio) + '</b>' + (s.texto ? ' · ' : '') : '') + esc(s.texto || '') +
          '</span><small class="muted">' + esc(CC.fmt.fecha(String(s.fecha).slice(0, 10))) + '</small></li>';
      }).join('') + '</ul>' : '') +
    '<label class="field" style="margin-top:10px"><span class="field__lab">Agregar nota o respuesta</span>' +
    '<textarea class="input" id="tkNota" rows="2" placeholder="Ej.: se habló con el vecino de la casa 18"></textarea></label>' +
    '<label class="check" style="margin-top:6px"><input type="checkbox" id="tkAvisar2"' + (tel ? ' checked' : ' disabled') + '> Avisarle al vecino por WhatsApp' + (tel ? '' : ' (la casa no tiene teléfono)') + '</label>' +
    '<div class="formactions" style="flex-wrap:wrap">' +
    '<button type="button" class="btn btn--ghost" id="tkCerrar">Cerrar</button>' +
    '<button type="button" class="btn btn--ghost" data-tkest="">Solo guardar la nota</button>' +
    (t.estado !== 'pendiente' && t.estado !== 'resuelto' ? '<button type="button" class="btn btn--ghost" data-tkest="pendiente">En proceso</button>' : '') +
    (t.estado === 'resuelto' || t.estado === 'cancelado' ? '<button type="button" class="btn btn--ghost" data-tkest="activo">Reabrir</button>'
      : '<button type="button" class="btn" data-tkest="resuelto">Marcar resuelto</button>') +
    '</div>',
    function (cuerpo) {
      if (typeof pintarImagenes === 'function') pintarImagenes(cuerpo);
      cuerpo.querySelector('#tkCerrar').onclick = CC.ui.cerrarModal;
      cuerpo.querySelectorAll('[data-tkcerrar]').forEach(function (a) { a.addEventListener('click', CC.ui.cerrarModal); });
      cuerpo.querySelectorAll('[data-tkest]').forEach(function (b) {
        b.onclick = function () {
          var est = b.getAttribute('data-tkest'), nota = cuerpo.querySelector('#tkNota').value.trim();
          var avisar = cuerpo.querySelector('#tkAvisar2').checked;
          if (!est && !nota) { CC.ui.toast('Escribe la nota primero', 'crit'); return; }
          var r = CC.Store.actualizarTicket(t.id, est ? { estado: est } : {}, nota);
          CC.ui.cerrarModal();
          CC.ui.toast(est ? 'Reporte ' + CC_T.folio(r) + ': ' + NOMBRE[est] : 'Nota guardada', 'good');
          if (avisar && tel) {
            window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(CC_T.mensaje(r)), '_blank', 'noopener');
          }
        };
      });
    }, { ancho: true });
}

CC.vistas.buzon = {
  titulo: 'Quejas y reportes',
  sub: function () {
    var l = CC.Store.tickets();
    var abiertos = l.filter(function (t) { return t.estado === 'activo' || t.estado === 'pendiente'; }).length;
    return 'Buzón de los vecinos · ' + (abiertos ? abiertos + (abiertos === 1 ? ' abierto' : ' abiertos') : 'nada pendiente');
  },
  acciones: function () {
    return [
      { texto: 'Anotar reporte', icono: 'mas', clase: 'btn', accion: 'nuevo' },
      { texto: 'Imprimir', icono: 'imprimir', clase: 'btn btn--ghost', accion: 'imprimir' },
      { texto: 'Bajar a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'excel' }
    ];
  },

  render: function () {
    var esc = CC.ui.esc, out = [];
    var todos = CC.Store.tickets().slice().sort(function (a, b) { return (b.fecha + b.folio) < (a.fecha + a.folio) ? -1 : 1; });
    var cuenta = function (e) { return todos.filter(function (t) { return t.estado === e; }).length; };
    var resueltos = todos.filter(function (t) { return t.estado === 'resuelto'; });
    var prom = resueltos.length ? resueltos.reduce(function (a, t) { return a + CC_T.dias(t); }, 0) / resueltos.length : null;

    out.push(CC.ui.stats([
      { lab: 'Activos', val: String(cuenta('activo')), tono: cuenta('activo') ? 'crit' : 'good', nota: '<span>sin atender todavía</span>' },
      { lab: 'En proceso', val: String(cuenta('pendiente')), tono: cuenta('pendiente') ? 'warn' : '', nota: '<span>ya se están viendo</span>' },
      { lab: 'Resueltos', val: String(resueltos.length), tono: 'good', nota: '<span>de ' + todos.length + ' en total</span>' },
      { lab: 'Promedio de resolución', val: prom === null ? '—' : (Math.round(prom * 10) / 10) + ' días', nota: '<span>de que llega a que se resuelve</span>' }
    ]));

    if (todos.length) {
      var porCat = {};
      todos.forEach(function (t) { var k = t.categoria || 'Otro'; porCat[k] = (porCat[k] || 0) + 1; });
      var cats = Object.keys(porCat).sort(function (a, b) { return porCat[b] - porCat[a]; });
      out.push('<div class="panelbox"><div class="panelbox__head"><h3>Por categoría</h3><span class="eyebrow">qué es lo que más reportan</span></div><div class="panelbox__body">' +
        CC.ui.barras(cats.map(function (k) {
          var abiertos = todos.filter(function (t) { return (t.categoria || 'Otro') === k && (t.estado === 'activo' || t.estado === 'pendiente'); }).length;
          return { lab: k, frac: porCat[k], val: porCat[k] + (abiertos ? ' · ' + abiertos + ' abierto' + (abiertos === 1 ? '' : 's') : ''), tono: abiertos ? 'warn' : 'good' };
        })) + '</div></div>');
    }

    var FILTROS = [['abiertos', 'Abiertos', cuenta('activo') + cuenta('pendiente')], ['activo', 'Activos', cuenta('activo')],
      ['pendiente', 'En proceso', cuenta('pendiente')], ['resuelto', 'Resueltos', resueltos.length], ['todos', 'Todos', todos.length]];
    var lista = todos.filter(function (x) {
      if (filtroTickets === 'abiertos' && !(x.estado === 'activo' || x.estado === 'pendiente')) return false;
      if (filtroTickets !== 'abiertos' && filtroTickets !== 'todos' && x.estado !== filtroTickets) return false;
      return CC.ui.coincide([CC_T.folio(x), CC_T.casa(x), x.quien, x.categoria, x.comentario].join(' '), buscaTickets);
    });
    var filas = lista.map(function (x) {
      return '<tr data-tkver="' + esc(x.id) + '" style="cursor:pointer">' +
        '<td class="mono">' + esc(CC_T.folio(x)) + '</td>' +
        '<td style="white-space:nowrap">' + esc(CC.fmt.fechaCorta(String(x.fecha).slice(0, 10))) + '</td>' +
        '<td class="strong">' + esc(CC_T.casa(x)) + '</td>' +
        '<td><div class="cellstack"><span>' + esc(x.quien || '—') + '</span><small>' + esc(x.perfil || '') + '</small></div></td>' +
        '<td>' + esc(x.categoria || '') + '</td>' +
        '<td>' + CC_T.pill(x) + '</td>' +
        '<td style="max-width:340px"><span class="muted" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(x.comentario || '') + '</span></td>' +
        '<td class="r num">' + CC_T.dias(x) + '</td>' +
        '<td class="noprint"><button class="btn btn--sm btn--soft" data-tkver="' + esc(x.id) + '">Ver</button></td></tr>';
    }).join('');

    out.push('<div class="section">' +
      '<div class="section__head noprint" style="align-items:center;gap:10px;flex-wrap:wrap">' +
      '<div class="chips">' + FILTROS.map(function (f) {
        return '<button class="chip' + (filtroTickets === f[0] ? ' is-on' : '') + '" data-tkfiltro="' + f[0] + '">' + esc(f[1]) + ' <em class="chip__n">' + f[2] + '</em></button>';
      }).join('') + '</div>' +
      CC.ui.cajaBuscar('qTicket', buscaTickets, 'Buscar folio, casa, nombre o texto…') + '</div>' +
      '<div class="panelbox inf">' +
      (filas
        ? '<div class="tablewrap"><table class="ledger"><thead><tr><th>Folio</th><th>Fecha</th><th>Casa</th><th>Reportó</th><th>Categoría</th>' +
          '<th>Estado</th><th>Qué pasa</th><th class="r">Días</th><th class="noprint"></th></tr></thead><tbody>' + filas + '</tbody></table></div>'
        : '<div class="empty"><strong>' + (todos.length ? 'Nada en esta lista' : 'Todavía no hay reportes') + '</strong>' +
          '<p>Cuando un vecino reporte algo (por WhatsApp, en persona o en la caseta), anótalo con <b>Anotar reporte</b>: queda con su folio y se le puede avisar cuando se resuelva.</p></div>') +
      '</div></div>');
    return out.join('');
  },

  montar: function (raiz, ctx, redibujar) {
    raiz.querySelectorAll('[data-tkver]').forEach(function (el) {
      el.onclick = function (e) { e.stopPropagation(); verTicket(el.getAttribute('data-tkver')); };
    });
    raiz.querySelectorAll('[data-tkfiltro]').forEach(function (b) {
      b.onclick = function () { filtroTickets = b.getAttribute('data-tkfiltro'); redibujar(); };
    });
    var espTk = null;
    CC.ui.conectarBuscar(raiz, 'qTicket', function (val) {
      clearTimeout(espTk);
      espTk = setTimeout(function () { buscaTickets = val; redibujar(true); }, 180);
    });
  },

  nuevo: function () { formularioTicket(); },
  imprimir: function () { CC.Vista.pantalla(); },
  excel: function () {
    var l = CC.Store.tickets().slice().sort(function (a, b) { return (a.folio || 0) - (b.folio || 0); });
    CC.ui.descargarCSV('Quejas y reportes', ['Folio', 'Fecha', 'Casa', 'Reportó', 'Perfil', 'Categoría', 'Estado', 'Qué pasa', 'Días', 'Resuelto el'],
      l.map(function (t) {
        return [CC_T.folio(t), String(t.fecha).slice(0, 10), CC_T.casa(t), t.quien || '', t.perfil || '', t.categoria || '',
          (ESTADO_TICKET[t.estado] || ESTADO_TICKET.activo).texto, t.comentario || '', CC_T.dias(t), t.resuelto || ''];
      }));
  },
  /** Desde el portal del residente o la ficha de la casa. */
  reportar: function (unidadId, origen) { formularioTicket({ unidadId: unidadId, perfil: 'Residente', origen: origen }); },
  ver: verTicket,
  delaCasa: function (unidadId) { return CC.Store.tickets().filter(function (t) { return t.unidadId === unidadId; }); },
  folio: function (t) { return CC_T.folio(t); }
};
