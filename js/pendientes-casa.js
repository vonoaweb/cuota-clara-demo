/* pendientes-casa.js — aviso personal a cada casa con lo que le falta.
 *
 * Mallorca, 30-nov-2026: "un comunicado personal, a cada quien, como le falta pintar
 * su casa o el césped, etc.". La administración recorre el condominio, anota en cada casa lo
 * que tiene pendiente (de una lista o escrito a mano) y el sistema le arma a cada quien su
 * mensaje, con SU nombre, SU casa y SOLO lo suyo. Se manda por WhatsApp o correo con un clic
 * (el último clic, enviar, lo da la administración, como en Morosos) y queda en el historial
 * de la casa. Cuando lo arreglan, "Ya quedó" lo quita.
 *
 * Los pendientes viven en la casa (unidad.pendientes = [{id, texto, desde, avisado}]) y se
 * guardan con actualizarUnidad, así que quedan en la bitácora como cualquier cambio.
 * Se pinta como un panel dentro de Difusión (views/difusion.js).
 */
window.CC = window.CC || {};

CC.PendientesCasa = (function () {
  var COMUNES = [
    'Pintar la fachada',
    'Cortar el pasto',
    'Arreglar el jardín del frente',
    'Podar el árbol o las plantas',
    'Limpiar la banqueta',
    'Retirar escombro o basura',
    'Arreglar la puerta o el portón',
    'Retirar cosas del área común'
  ];
  var plazoDias = 15;          // lo que se le da para arreglarlo; se cambia en pantalla
  var abierta = null;          // casa que se está capturando

  function esc(t) { return CC.ui.esc(t); }
  function hoy() { return CC.per.hoyISO(); }
  function sumarDias(iso, n) {
    var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function lista(u) { return Array.isArray(u && u.pendientes) ? u.pendientes : []; }
  function nuevoId() { return 'pen-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function telWa(t) {
    var d = String(t || '').replace(/\D/g, '');
    if (d.length === 10) return '52' + d;
    if (d.length === 13 && d.indexOf('521') === 0) return '52' + d.slice(3);
    return d.length === 12 && d.indexOf('52') === 0 ? d : '';
  }

  /** El mensaje de una casa: su nombre, su casa y solo lo que le falta a ella. */
  function mensaje(u) {
    var c = CC.Store.condominio();
    var nombre = (u.propietario || '').trim();
    var cosas = lista(u).map(function (p) { return '• ' + p.texto; }).join('\n');
    var fecha = CC.fmt.fechaLarga(sumarDias(hoy(), plazoDias));
    return (nombre ? 'Hola, ' + nombre + '.' : 'Hola, buen día.') + '\n\n' +
      'Le escribe la administración de ' + (c.nombre || 'el condominio') + '. En el recorrido por el ' +
      'condominio vimos que en la casa ' + u.clave + ' queda pendiente:\n\n' + cosas + '\n\n' +
      'Le pedimos de favor atenderlo a más tardar el ' + fecha + ', para que el condominio se siga viendo ' +
      'bonito y cuidado para todos. Si ya lo resolvió, le agradecemos y haga caso omiso de este mensaje.\n\n' +
      'Cualquier duda, con gusto le atendemos.\n' + (c.administrador || 'La administración');
  }

  function guardar(u, pendientes) {
    CC.Store.actualizarUnidad(u.id, { pendientes: pendientes });
  }

  function anotarEnHistorial(u, medio) {
    CC.Store.agregarNota({
      unidadId: u.id, tipo: 'aviso', fecha: hoy(),
      texto: 'Aviso personal por ' + medio + ': ' + lista(u).map(function (p) { return p.texto; }).join(', ') +
        ' (plazo ' + plazoDias + ' días).'
    });
    guardar(u, lista(u).map(function (p) { return Object.assign({}, p, { avisado: hoy() }); }));
  }

  /* ---------- Pantalla ---------- */
  function render() {
    var casas = CC.Store.unidades();
    if (!casas.length) return '';
    var con = casas.filter(function (u) { return lista(u).length; });
    var opciones = casas.map(function (u) {
      return '<option value="' + esc(u.id) + '"' + (abierta === u.id ? ' selected' : '') + '>Casa ' + esc(u.clave) +
        (u.propietario ? ' — ' + esc(u.propietario) : '') + '</option>';
    }).join('');

    var u = abierta ? CC.Store.unidad(abierta) : null;
    var yaTiene = {}; lista(u).forEach(function (p) { yaTiene[p.texto] = 1; });

    return '<div class="panelbox" id="pendientesCasa">' +
      '<div class="panelbox__head"><h3>Aviso a una casa</h3>' +
      '<span class="eyebrow">' + con.length + (con.length === 1 ? ' casa con pendientes' : ' casas con pendientes') + '</span></div>' +
      '<div class="panelbox__body stack">' +
      '<p class="field__hint">Para lo que le toca a cada quien: pintar la fachada, cortar el césped… Anota en cada casa ' +
      'lo que le falta y el sistema le escribe <strong>su propio mensaje</strong>, con su nombre y solo lo suyo. ' +
      'Nadie ve lo de los demás.</p>' +
      '<div class="formrow">' +
      '<label class="field" style="flex:1 1 260px">Casa<select class="input" id="penCasa"><option value="">Elige una casa…</option>' + opciones + '</select></label>' +
      '<label class="field" style="flex:0 1 160px">Días para arreglarlo<input class="input" id="penPlazo" type="text" inputmode="numeric" value="' + plazoDias + '"></label>' +
      '</div>' +
      (u
        ? '<div class="chips" aria-label="Lo que le falta">' + COMUNES.map(function (t) {
            return '<button type="button" class="chip' + (yaTiene[t] ? ' is-on' : '') + '" data-penchip="' + esc(t) + '">' + esc(t) + '</button>';
          }).join('') + '</div>' +
          '<div class="formrow"><input class="input" id="penOtro" style="flex:1 1 260px" placeholder="Otra cosa (ej. quitar el anuncio de la ventana)">' +
          '<button type="button" class="btn btn--soft" id="penAgregar">Agregar</button></div>' +
          // Mallorca, 14-dic: elegir la casa, picarle a lo que le falta y mandarlo ahí mismo
          (lista(u).length
            ? '<div class="penenvio"><span class="field__lab">Le va a llegar a ' + esc(u.propietario || ('la casa ' + u.clave)) + '</span>' +
              '<pre class="penenvio__texto">' + esc(mensaje(u)) + '</pre>' +
              '<div class="formrow" style="gap:8px">' +
              (telWa(u.telefono) ? '<button type="button" class="btn" data-penwa="' + esc(u.id) + '">' + CC.ui.icono('wa', 'i--sm') + ' Mandar por WhatsApp</button>' : '') +
              (String(u.email || '').indexOf('@') > 0 ? '<button type="button" class="btn btn--soft" data-penmail="' + esc(u.id) + '">Mandar por correo</button>' : '') +
              '<button type="button" class="btn btn--ghost" data-penver="' + esc(u.id) + '">Copiar</button>' +
              (!telWa(u.telefono) && String(u.email || '').indexOf('@') < 0
                ? '<span class="field__hint" style="align-self:center">Esta casa no tiene teléfono ni correo: cópialo y mándalo tú, o captúralos en la casa.</span>' : '') +
              '</div><span class="field__hint">Al mandarlo queda anotado en el historial de la casa.</span></div>'
            : '<p class="field__hint">Pícale a lo que le falta (o escríbelo) y aquí mismo te sale su mensaje para mandarlo.</p>')
        : '') +
      '</div>' +
      (con.length
        ? '<div class="tablewrap"><table class="ledger"><thead><tr><th>Casa</th><th>Le falta</th><th>Avisado</th><th class="noprint"></th></tr></thead><tbody>' +
          con.map(function (c) {
            var tel = telWa(c.telefono), correo = String(c.email || '').indexOf('@') > 0;
            var avisado = lista(c).map(function (p) { return p.avisado; }).filter(Boolean).sort().pop();
            return '<tr><td class="strong">' + esc(c.clave) + '<div class="muted" style="font-size:12px;font-weight:400">' + esc(c.propietario || '') + '</div></td>' +
              '<td><div class="chips">' + lista(c).map(function (p) {
                return '<span class="chip" style="cursor:default">' + esc(p.texto) +
                  ' <button type="button" class="iconbtn" style="width:20px;height:20px" title="Ya quedó: quitarlo" data-penlisto="' + esc(c.id) + '|' + esc(p.id) + '">' +
                  CC.ui.icono('cerrar', 'i--sm') + '</button></span>';
              }).join('') + '</div></td>' +
              '<td class="muted" style="font-size:12px;white-space:nowrap">' + (avisado ? esc(CC.fmt.fechaCorta(avisado)) : '—') + '</td>' +
              '<td class="r noprint" style="white-space:nowrap">' +
              (tel ? '<button class="btn btn--sm btn--soft" data-penwa="' + esc(c.id) + '">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp</button> ' : '') +
              (correo ? '<button class="btn btn--sm btn--ghost" data-penmail="' + esc(c.id) + '">Correo</button> ' : '') +
              '<button class="btn btn--sm btn--ghost" data-penver="' + esc(c.id) + '">Ver mensaje</button>' +
              (!tel && !correo ? '<div class="muted" style="font-size:11.5px">Sin teléfono ni correo</div>' : '') +
              '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '') +
      '</div>';
  }

  function montar(raiz, redibujar) {
    var caja = raiz.querySelector('#pendientesCasa');
    if (!caja) return;
    var sel = caja.querySelector('#penCasa');
    sel.onchange = function () { abierta = sel.value || null; redibujar(); };
    var plazo = caja.querySelector('#penPlazo');
    plazo.onchange = function () {
      var n = parseInt(plazo.value, 10);
      plazoDias = n > 0 && n < 366 ? n : 15;
      plazo.value = plazoDias;
    };

    function agregar(texto) {
      var u = CC.Store.unidad(abierta);
      texto = String(texto || '').trim();
      if (!u || !texto) return;
      var l = lista(u).slice();
      var i = l.map(function (p) { return p.texto; }).indexOf(texto);
      if (i >= 0) l.splice(i, 1);                     // tocar otra vez lo quita
      else l.push({ id: nuevoId(), texto: texto, desde: hoy(), avisado: null });
      guardar(u, l);
      redibujar();
    }
    caja.querySelectorAll('[data-penchip]').forEach(function (b) {
      b.onclick = function () { agregar(b.getAttribute('data-penchip')); };
    });
    var otro = caja.querySelector('#penOtro');
    var bOtro = caja.querySelector('#penAgregar');
    if (bOtro) {
      bOtro.onclick = function () { agregar(otro.value); };
      otro.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); agregar(otro.value); } };
    }

    caja.querySelectorAll('[data-penlisto]').forEach(function (b) {
      b.onclick = function () {
        var par = b.getAttribute('data-penlisto').split('|');
        var u = CC.Store.unidad(par[0]);
        if (!u) return;
        var p = lista(u).filter(function (x) { return x.id === par[1]; })[0];
        guardar(u, lista(u).filter(function (x) { return x.id !== par[1]; }));
        if (p) CC.Store.agregarNota({ unidadId: u.id, tipo: 'aviso', fecha: hoy(), texto: 'Ya quedó: ' + p.texto + '.' });
        CC.ui.toast('Quitado: ya quedó', 'good');
        redibujar();
      };
    });
    caja.querySelectorAll('[data-penwa]').forEach(function (b) {
      b.onclick = function () {
        var u = CC.Store.unidad(b.getAttribute('data-penwa'));
        if (!u) return;
        window.open('https://wa.me/' + telWa(u.telefono) + '?text=' + encodeURIComponent(mensaje(u)), '_blank', 'noopener');
        anotarEnHistorial(u, 'WhatsApp');
        CC.ui.toast('Se abrió su WhatsApp con el mensaje. Quedó anotado en el historial de la casa ' + u.clave, 'good');
        redibujar();
      };
    });
    caja.querySelectorAll('[data-penmail]').forEach(function (b) {
      b.onclick = function () {
        var u = CC.Store.unidad(b.getAttribute('data-penmail'));
        if (!u) return;
        var asunto = 'Casa ' + u.clave + ': pendiente de mantenimiento — ' + (CC.Store.condominio().nombre || '');
        window.location.href = 'mailto:' + encodeURIComponent(String(u.email).trim()) +
          '?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(mensaje(u));
        anotarEnHistorial(u, 'correo');
        redibujar();
      };
    });
    caja.querySelectorAll('[data-penver]').forEach(function (b) {
      b.onclick = function () {
        var u = CC.Store.unidad(b.getAttribute('data-penver'));
        if (!u) return;
        var texto = mensaje(u);
        CC.ui.modal('Mensaje para la casa ' + u.clave,
          '<textarea class="input" id="penTexto" rows="14" readonly>' + esc(texto) + '</textarea>' +
          '<div class="formactions"><button type="button" class="btn btn--ghost" id="penCerrar">Cerrar</button>' +
          '<button type="button" class="btn" id="penCopiar">Copiar</button></div>',
          function (cuerpo) {
            cuerpo.querySelector('#penCerrar').onclick = CC.ui.cerrarModal;
            cuerpo.querySelector('#penCopiar').onclick = function () { CC.ui.copiar(texto, 'Mensaje copiado'); };
          });
      };
    });
  }

  /** Desde la casa: abre Difusión con esa casa ya elegida. */
  function abrir(unidadId) {
    abierta = unidadId;
    CC.vistas.difusion.pestana = 'casa';
    if (location.hash === '#/difusion') CC.redibujar();
    location.hash = '#/difusion';
    setTimeout(function () { var c = document.getElementById('pendientesCasa'); if (c) c.scrollIntoView({ block: 'start' }); }, 250);
  }

  return { render: render, montar: montar, mensaje: mensaje, abrir: abrir, COMUNES: COMUNES };
})();
