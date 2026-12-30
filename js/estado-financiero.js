/* estado-financiero.js — mandar el estado financiero a las personas que se marquen en una lista (dentro de Difusión).
 *
 * Mallorca, 22-dic-2026: "mandar el estado financiero a ciertas personas, que pueda ver la lista". La lista se
 * queda guardada: cada mes ya están marcados los mismos. También se agrega a quien no tiene casa (contador, comité).
 */
window.CC = window.CC || {};

CC.EstadoFinanciero = (function () {
  'use strict';
  var acumulado = false, soloMarcadas = false, busca = '';
  var PERFIL = { dueno: 'Dueño', residente: 'Residente', arrendatario: 'Arrendatario' };

  function rango(periodo) { return { desde: acumulado ? periodo.slice(0, 4) + '-01' : periodo, hasta: periodo }; }
  function etiqueta(r) { return r.desde === r.hasta ? CC.fmt.periodo(r.hasta).toLowerCase() : CC.fmt.periodo(r.desde).toLowerCase() + ' a ' + CC.fmt.periodo(r.hasta).toLowerCase(); }
  /** Todos a los que se les puede mandar: las personas de cada casa y las agregadas a mano. */
  function personas() {
    var g = CC.Store.listaFinanciero(), l = [];
    g.otros.forEach(function (o) { l.push({ clave: 'x|' + o.id, otro: o.id, nombre: o.nombre, de: 'Fuera de las casas', tel: o.tel, correo: o.correo }); });
    CC.Store.unidades().forEach(function (u) {
      personasDe(u).forEach(function (p, i) {
        if (p.nombre || p.tel || p.correo) l.push(Object.assign({}, p, { clave: u.id + '|' + i, unidadId: u.id, de: 'Casa ' + u.clave + ' · ' + (PERFIL[p.perfil] || '') }));
      });
    });
    return l.map(function (p) { p.marcada = g.marcados.indexOf(p.clave) >= 0; return p; });
  }
  function enviado(p, r) { return CC.Store.enviosEstado().filter(function (e) { return e.tipo === 'financiero' && e.persona === p.clave && e.desde === r.desde && e.hasta === r.hasta; })[0]; }
  function marcar(clave, si) {
    var g = CC.Store.listaFinanciero(), m = g.marcados.filter(function (k) { return k !== clave; });
    CC.Store.guardarListaFinanciero({ marcados: si ? m.concat([clave]) : m, otros: g.otros });
  }
  function texto(r, nombre) {
    var c = CC.Store.condominio(), f = CC.Model.resultadosCompletos(r.desde, r.hasta, null).financiero, din = function (n) { return n === null || n === undefined ? 'sin dato' : (n < -0.005 ? '-' : '') + CC.fmt.money2(Math.abs(n)); };
    return 'Hola' + (nombre ? ' ' + nombre : '') + ', le compartimos el estado financiero de ' + (c.nombre || 'el condominio') + ' (' + etiqueta(r) + ').\n\nSaldo inicial: ' + din(f.inicial) + '\nIngresos: ' + din(f.ingresos) +
      '\nEgresos: ' + din(f.egresos) + '\nSaldo final: ' + din(f.final) + '\n\n' + (c.administrador || 'La administración') + (c.nombre ? ', ' + c.nombre : '') + '.';
  }

  function render(ctx) {
    var esc = CC.ui.esc, r = rango(ctx.periodo), todas = personas(), m = todas.filter(function (p) { return p.marcada; });
    var l = soloMarcadas ? m : m.concat(todas.filter(function (p) { return !p.marcada; })), correos = m.filter(function (p) { return /@/.test(p.correo || ''); });
    return '<div class="panelbox"><div class="panelbox__head"><h3>Mandar el estado financiero</h3><span class="eyebrow">' + esc(etiqueta(r)) + '</span></div><div class="panelbox__body stack">' +
      '<div class="chips"><button type="button" class="chip' + (acumulado ? '' : ' is-on') + '" data-efcual="mes">Del mes</button><button type="button" class="chip' + (acumulado ? ' is-on' : '') + '" data-efcual="anio">Acumulado del año</button></div>' +
      '<div><span class="field__lab">Se le manda a ' + m.length + (m.length === 1 ? ' persona' : ' personas') + '</span><div class="chips ef__marcadas">' + (m.length ? m.map(function (p) {
        return '<span class="chip">' + esc((p.nombre || 'Sin nombre') + ' · ' + p.de) + ' <button type="button" class="iconbtn" title="Quitar de la lista" aria-label="Quitar a ' + esc(p.nombre || p.de) + '" data-efquita="' + esc(p.clave) + '">' + CC.ui.icono('cerrar', 'i--sm') + '</button></span>';
      }).join('') : '<span class="muted">Marca abajo a quién se le manda. La lista se queda guardada para el próximo mes.</span>') + '</div></div>' +
      '<div class="formrow"><button type="button" class="btn" id="efCola"' + (m.length ? '' : ' disabled') + '>' + CC.ui.icono('wa', 'i--sm') + ' Mandar uno por uno</button>' +
      '<button type="button" class="btn btn--soft" id="efCorreo"' + (correos.length ? '' : ' disabled') + '>' + CC.ui.icono('difusion', 'i--sm') + ' Un solo correo (' + correos.length + ')</button>' +
      '<button type="button" class="btn btn--ghost" id="efVer">Ver el documento</button></div><div class="vistaenv" id="efAviso" aria-live="polite"></div></div>' +
      '<div class="ec__busca"><div class="chips"><button type="button" class="chip' + (soloMarcadas ? '' : ' is-on') + '" data-efsolo="0">Todas las personas (' + todas.length + ')</button><button type="button" class="chip' + (soloMarcadas ? ' is-on' : '') + '" data-efsolo="1">Marcadas (' + m.length + ')</button></div>' +
      CC.ui.cajaBuscar('qFin', busca, 'Buscar nombre o casa…', 'search--sm') + '<button type="button" class="btn btn--sm btn--ghost" id="efNueva">Agregar otra persona</button></div>' +
      (l.length ? '<div class="tablewrap"><table class="ledger" id="tablaFin"><thead><tr><th>Mandar</th><th>Nombre</th><th>Quién es</th><th>Contacto</th><th>Mandado</th></tr></thead><tbody>' + l.map(function (p, i) {
        var e = enviado(p, r);
        return '<tr data-effila="' + esc([p.nombre, p.de].join(' ')) + '"><td><input type="checkbox" class="ef__marca" id="ef' + i + '" data-efmarca="' + esc(p.clave) + '"' + (p.marcada ? ' checked' : '') + ' aria-label="Mandar a ' + esc(p.nombre || p.de) + '"></td>' +
          '<td class="strong"><label for="ef' + i + '">' + esc(p.nombre || '—') + '</label></td><td>' + esc(p.de) + '</td><td class="muted">' + ([p.tel ? 'WhatsApp' : '', p.correo ? 'Correo' : ''].filter(Boolean).join(' y ') || 'Sin teléfono ni correo') +
          (p.otro ? ' <button type="button" class="enlace enlace--crit" data-efborra="' + esc(p.otro) + '">Borrar</button>' : '') + '</td><td>' +
          (e ? '<span class="pill pill--good">' + (e.medio === 'wa' ? 'WhatsApp' : 'Correo') + ' · ' + esc(CC.fmt.fechaCorta(e.fecha.slice(0, 10))) + '</span>' : '<span class="muted">—</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty"><strong>Todavía no hay nadie marcado</strong></div>') + '</div>';
  }

  function documento(r) { return CC.Comprobantes.estadoFinanciero(r.desde, r.hasta); }
  function abrir(l, i, r) {
    var p = l[i], esc = CC.ui.esc, ultima = i === l.length - 1;
    documento(r).then(function (d) {
      CC.Vista.mostrar(d.doc.archivo(d.nombre), 'Estado financiero · ' + etiqueta(r), {
        arriba: '<div class="cola__prog ec__prog"><button type="button" class="btn btn--sm btn--ghost" id="ecAnt"' + (i ? '' : ' disabled') + '>Anterior</button><span class="mono">' + (i + 1) + ' de ' + l.length + '</span>' +
          '<strong>' + esc((p.nombre || 'Sin nombre') + ' · ' + p.de) + '</strong><button type="button" class="btn btn--sm" id="ecSig">' + (ultima ? 'Terminar' : 'Siguiente persona') + '</button></div>',
        alAbrir: function (c) {
          c.querySelector('#ecAnt').onclick = function () { abrir(l, i - 1, r); };
          c.querySelector('#ecSig').onclick = function () { if (ultima) CC.ui.cerrarModal(); else abrir(l, i + 1, r); };
        },
        enviar: { persona: p, unidadId: p.unidadId, que: 'el estado financiero', asunto: 'Estado financiero ' + etiqueta(r) + ' — ' + CC.Store.condominio().nombre,
          texto: function (nombre) { return texto(r, nombre); }, alMandar: function (m) { anotar([p], r, m); } }
      });
    }).catch(function (e) { CC.ui.toast((e && e.message) || 'No se pudo hacer el documento', 'crit'); });
  }
  function anotar(l, r, medio) {
    CC.Store.anotarEnvioEstado(l.map(function (p) { return { tipo: 'financiero', persona: p.clave, nombre: p.nombre, desde: r.desde, hasta: r.hasta, medio: medio }; }));
  }
  function nueva() {
    CC.ui.modal('Agregar otra persona', '<p class="field__hint" style="margin-bottom:12px">Para quien no aparece en las casas: el contador, alguien del comité, la mesa directiva.</p><div class="formgrid">' +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Nombre</span><input class="input" id="enNombre" autocomplete="off"></label>' +
      '<label class="field"><span class="field__lab">Celular</span><input class="input" id="enTel" type="tel" placeholder="10 dígitos" autocomplete="off"></label>' +
      '<label class="field"><span class="field__lab">Correo</span><input class="input" id="enCorreo" type="email" autocomplete="off"></label></div>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="enNo">Cancelar</button><button type="button" class="btn" id="enOk">Agregar a la lista</button></div>', function (c) {
      var q = function (id) { return c.querySelector('#' + id); };
      q('enNo').onclick = CC.ui.cerrarModal;
      q('enOk').onclick = function () {
        var n = q('enNombre').value.trim(), t = q('enTel').value.trim(), m = q('enCorreo').value.trim();
        if (!n) { CC.ui.toast('Falta el nombre', 'crit'); return; }
        if (!t && !m) { CC.ui.toast('Pon su celular o su correo', 'crit'); return; }
        if (t && t.replace(/\D/g, '').length !== 10) { CC.ui.toast('El celular lleva 10 dígitos', 'crit'); return; }
        if (m && !/^\S+@\S+\.\S+$/.test(m)) { CC.ui.toast('Revisa el correo', 'crit'); return; }
        var g = CC.Store.listaFinanciero(), id = CC.Store.nuevoId('per');
        CC.Store.guardarListaFinanciero({ marcados: g.marcados.concat(['x|' + id]), otros: g.otros.concat([{ id: id, nombre: n, tel: t, correo: m }]) });
        CC.ui.cerrarModal(); CC.ui.toast(n + ' quedó en la lista', 'good');
      };
    });
  }

  function montar(raiz, ctx) {
    if (!raiz.querySelector('#efCola')) return;
    var r = rango(ctx.periodo), marcadas = function () { return personas().filter(function (p) { return p.marcada; }); }, q = function (id) { return raiz.querySelector('#' + id); };
    raiz.querySelectorAll('[data-efcual]').forEach(function (b) { b.onclick = function () { acumulado = b.getAttribute('data-efcual') === 'anio'; CC.redibujar(); }; });
    raiz.querySelectorAll('[data-efsolo]').forEach(function (b) { b.onclick = function () { soloMarcadas = b.getAttribute('data-efsolo') === '1'; CC.redibujar(); }; });
    raiz.querySelectorAll('[data-efquita]').forEach(function (b) { b.onclick = function () { marcar(b.getAttribute('data-efquita'), false); }; });
    raiz.querySelectorAll('[data-efmarca]').forEach(function (b) { b.onchange = function () { marcar(b.getAttribute('data-efmarca'), b.checked); }; });
    raiz.querySelectorAll('[data-efborra]').forEach(function (b) {
      b.onclick = function () {
        var g = CC.Store.listaFinanciero(), id = b.getAttribute('data-efborra');
        CC.Store.guardarListaFinanciero({ marcados: g.marcados.filter(function (k) { return k !== 'x|' + id; }), otros: g.otros.filter(function (o) { return o.id !== id; }) });
      };
    });
    q('efNueva').onclick = nueva;
    q('efVer').onclick = function () { CC.Vista.documento(documento(r), 'Estado financiero · ' + etiqueta(r)); };
    q('efCola').onclick = function () { var l = marcadas(), f = l.filter(function (p) { return !enviado(p, r); }); abrir(f.length ? f : l, 0, r); };
    q('efCorreo').onclick = function () {
      var l = marcadas().filter(function (p) { return /@/.test(p.correo || ''); });
      documento(r).then(function (d) {
        CC.Vista.aOtro('correo', { que: 'el estado financiero', asunto: 'Estado financiero ' + etiqueta(r) + ' — ' + CC.Store.condominio().nombre, texto: function () { return texto(r, ''); }, bcc: l.map(function (p) { return p.correo.trim(); }),
          archivo: d.doc.archivo(d.nombre), alMandar: function () { anotar(l, r, 'correo'); }, idAviso: 'efAviso' });
      }).catch(function (e) { CC.ui.toast((e && e.message) || 'No se pudo hacer el documento', 'crit'); });
    };
    var filtrar = function (t) { busca = t; raiz.querySelectorAll('[data-effila]').forEach(function (tr) { tr.hidden = !CC.ui.coincide(tr.getAttribute('data-effila'), t); }); };
    CC.ui.conectarBuscar(raiz, 'qFin', filtrar);
    if (busca) filtrar(busca);
  }
  return { render: render, montar: montar };
})();
