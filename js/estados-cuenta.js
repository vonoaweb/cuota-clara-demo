/* estados-cuenta.js — mandar el estado de cuenta a cada casa, por WhatsApp o por correo (dentro de Difusión).
 *
 * Mallorca, 22-dic-2026: "también difusión para mandar el estado de cuenta, que sea una forma sencilla… y por
 * WhatsApp". Se escoge a quiénes y de qué meses; cada casa recibe su PDF y su saldo. «Mandar uno por uno» las va
 * pasando en orden y anota a quién ya se le mandó.
 */
window.CC = window.CC || {};

CC.EstadosCuenta = (function () {
  'use strict';
  var grupo = 'deudores', desde = null, hasta = null, delPeriodo = null, busca = '';

  function rango(periodo) {
    if (delPeriodo !== periodo) { delPeriodo = periodo; hasta = periodo; desde = null; }   // al cambiar el mes de arriba, el corte lo sigue
    var meses = CC.Model.periodos().slice().sort();
    if (!desde || desde > hasta) desde = meses[0] && meses[0] <= hasta ? meses[0] : hasta;
    return { desde: desde, hasta: hasta, meses: meses };
  }
  function lista(periodo) { rango(periodo); return destinatarios(grupo, hasta); }
  function enviado(id) { return CC.Store.enviosEstado().filter(function (e) { return e.unidadId === id && e.hasta === hasta; })[0]; }
  function visibles(periodo) {
    return lista(periodo).filter(function (x) { return CC.ui.coincideCasa(x.unidad.clave, [x.unidad.propietario, x.unidad.inquilino].join(' '), busca) >= 0; });
  }

  function render(ctx) {
    var esc = CC.ui.esc, r = rango(ctx.periodo), l = lista(ctx.periodo), faltan = l.filter(function (x) { return !enviado(x.unidad.id); }).length;
    var opc = function (sel) { return r.meses.map(function (p) { return '<option value="' + p + '"' + (p === sel ? ' selected' : '') + '>' + esc(CC.fmt.periodo(p)) + '</option>'; }).join(''); };
    return '<div class="panelbox"><div class="panelbox__head"><h3>Mandar el estado de cuenta</h3><span class="eyebrow">' + (l.length - faltan) + ' de ' + l.length + ' mandados</span></div>' +
      '<div class="panelbox__body stack"><div class="chips">' + [['deudores', 'Las que deben'], ['todos', 'Todas las casas'], ['corriente', 'Las que están al corriente']].map(function (g) {
        return '<button type="button" class="chip' + (grupo === g[0] ? ' is-on' : '') + '" data-ecgrupo="' + g[0] + '">' + g[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="formrow ec__fila"><label class="field"><span class="field__lab">Desde</span><select class="input" id="ecIni">' + opc(r.desde) + '</select></label>' +
      '<label class="field"><span class="field__lab">Hasta</span><select class="input" id="ecFin">' + opc(r.hasta) + '</select></label>' +
      '<button type="button" class="btn" id="ecCola"' + (l.length ? '' : ' disabled') + '>' + CC.ui.icono('wa', 'i--sm') + ' ' + (faltan && faltan < l.length ? 'Seguir con las ' + faltan + ' que faltan' : 'Mandar uno por uno') + '</button>' +
      (CC.Correo.puede() ? '<button type="button" class="btn" id="ecTodos"' + (l.length ? '' : ' disabled') + '>' + CC.ui.icono('difusion', 'i--sm') + ' Mandar todos por correo</button>' : '') +
      '<button type="button" class="btn btn--ghost" id="ecJuntos"' + (l.length ? '' : ' disabled') + '>Todos en un solo PDF</button></div>' +
      '<p class="field__hint">A cada casa le llega solo lo suyo: su mensaje, su saldo y su estado de cuenta en PDF.</p></div>' +
      (l.length ? '<div class="ec__busca">' + CC.ui.cajaBuscar('qEstados', busca, 'Buscar casa o nombre…', 'search--sm') + '</div>' +
        '<div class="tablewrap"><table class="ledger" id="tablaEC"><thead><tr><th>Casa</th><th>Nombre</th><th class="r">Saldo</th><th>Mandado</th><th class="noprint"></th></tr></thead><tbody>' +
        l.map(function (x) {
          var u = x.unidad, e = enviado(u.id), s = CC.Model.estadoCuentaCasa(u.id, r.desde, r.hasta).final;   // el mismo saldo que lleva su PDF y su mensaje
          return '<tr data-ecfila="' + esc(u.id) + '"><td class="strong">' + esc(u.clave) + '</td><td>' + esc(u.propietario || '—') + '</td><td class="r strong">' + esc(CC.fmt.money2(Math.abs(s) < 0.005 ? 0 : s)) + '</td>' +
            '<td>' + (e ? '<span class="pill pill--good">' + (e.medio === 'wa' ? 'WhatsApp' : 'Correo') + ' · ' + esc(CC.fmt.fechaCorta(e.fecha.slice(0, 10))) + '</span>' : '<span class="muted">—</span>') + '</td>' +
            '<td class="r noprint" style="white-space:nowrap"><button type="button" class="btn btn--sm btn--soft" data-ecwa="' + esc(u.id) + '">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp</button> ' +
            '<button type="button" class="btn btn--sm btn--ghost" data-eccorreo="' + esc(u.id) + '">Correo</button> <button type="button" class="btn btn--sm btn--ghost" data-ecver="' + esc(u.id) + '">Ver</button></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="empty"><strong>Ninguna casa en este grupo</strong><p>Escoge «Todas las casas» para mandárselo a todos.</p></div>') + '</div>';
  }

  /** El estado de cuenta de una casa en pantalla, con WhatsApp y Correo; con varias, pasa a la siguiente. */
  function abrir(ids, i, medio) {
    var u = CC.Store.unidad(ids[i]), d = desde, h = hasta, esc = CC.ui.esc;
    if (!u) return;
    CC.Comprobantes.estadoCuenta(u.id, d, h).then(function (r) {
      var ultima = i === ids.length - 1;
      CC.Vista.mostrar(r.doc.archivo(r.nombre), 'Estado de cuenta · casa ' + u.clave, {
        mandar: medio, alAbrir: function (c) {
          if (c.querySelector('#ecAnt')) c.querySelector('#ecAnt').onclick = function () { abrir(ids, i - 1); };
          if (c.querySelector('#ecSig')) c.querySelector('#ecSig').onclick = function () { if (ultima) CC.ui.cerrarModal(); else abrir(ids, i + 1); };
        },
        arriba: ids.length < 2 ? '' : '<div class="cola__prog ec__prog"><button type="button" class="btn btn--sm btn--ghost" id="ecAnt"' + (i ? '' : ' disabled') + '>Anterior</button><span class="mono">' + (i + 1) + ' de ' + ids.length + '</span>' +
          '<strong>Casa ' + esc(u.clave + (u.propietario ? ' · ' + u.propietario : '')) + '</strong><button type="button" class="btn btn--sm" id="ecSig">' + (ultima ? 'Terminar' : 'Siguiente casa') + '</button></div>',
        enviar: { unidadId: u.id, que: 'el estado de cuenta', asunto: 'Estado de cuenta casa ' + u.clave + ' — ' + CC.Store.condominio().nombre,
          texto: function (nombre) { return CC.Comprobantes.textoEstadoCuenta(u.id, d, h, nombre); },
          alMandar: function (m) { CC.Store.anotarEnvioEstado({ unidadId: u.id, desde: d, hasta: h, medio: m }); } }
      });
    }).catch(function (e) { CC.ui.toast((e && e.message) || 'No se pudo hacer el estado de cuenta', 'crit'); });
  }

  /** A todas las casas del grupo de una vez, cada una con su PDF adjunto. Las que ya se mandaron no se repiten. */
  function todosPorCorreo(l) {
    var esc = CC.ui.esc, d = desde, h = hasta, sigue = true, f = l.filter(function (x) { return !enviado(x.unidad.id); }), van = f.length ? f : l;
    var de = function (x) { return String(CC.Vista.contactos(x.unidad)[0].correo || '').trim(); }, con = van.filter(function (x) { return CC.Correo.valido(de(x)); }), sin = van.filter(function (x) { return !CC.Correo.valido(de(x)); });
    CC.ui.modal('Mandar todos por correo', '<div class="vistaenv" id="etCaja"></div>', function (c) {
      var caja = c.querySelector('#etCaja');
      CC.Correo.estado().then(function pinta(s) {
        if (!s || !s.correo) { CC.Correo.formulario(caja, function () { CC.Correo.estado().then(pinta); }); return; }
        caja.innerHTML = '<p>Se mandan <strong>' + con.length + (con.length === 1 ? ' correo' : ' correos') + '</strong> desde ' + esc(s.correo) + ', uno a cada casa con su estado de cuenta en PDF (' + esc(CC.fmt.periodo(d) + (d === h ? '' : ' a ' + CC.fmt.periodo(h))) + ').</p>' +
          (sin.length ? '<p class="vistaenv__falta">Sin correo capturado, no les llega: casas ' + esc(sin.map(function (x) { return x.unidad.clave; }).join(', ')) + '.</p>' : '') +
          '<div class="formrow"><button type="button" class="btn" id="etOk"' + (con.length ? '' : ' disabled') + '>Enviar ' + con.length + (con.length === 1 ? ' correo' : ' correos') + '</button><button type="button" class="btn btn--ghost" id="etNo">Cancelar</button></div>';
        caja.querySelector('#etNo').onclick = CC.ui.cerrarModal;
        caja.querySelector('#etOk').onclick = function () {
          var i = 0, bien = 0, mal = [], fin = function (t) {
            var m = document.getElementById('etCaja'), texto = '<strong>' + bien + (bien === 1 ? ' correo enviado' : ' correos enviados') + '</strong> con su PDF adjunto.';
            if (!m) { CC.ui.toast(bien + ' correos enviados', 'good'); return; }
            m.innerHTML = '<p class="vistaenv__listo">' + texto + '</p>' + (t || mal.length ? '<p class="vistaenv__falta">' + esc(t || '') + (mal.length ? ' No salió: ' + esc(mal.join(', ')) + '.' : '') + '</p>' : '') + '<div class="formrow"><button type="button" class="btn" id="etFin">Terminar</button></div>';
            m.querySelector('#etFin').onclick = CC.ui.cerrarModal;
          };
          caja.innerHTML = '<p id="etVa" aria-live="polite">Enviando…</p><progress class="correo__barra" id="etBarra" max="' + con.length + '" value="0"></progress><div class="formrow"><button type="button" class="btn btn--ghost" id="etAlto">Detener</button></div>';
          caja.querySelector('#etAlto').onclick = function () { sigue = false; };
          (function otro() {
            if (!sigue) { fin('Se detuvo: faltaron ' + (con.length - i) + '.'); return; }
            if (i >= con.length) { fin(''); return; }
            var x = con[i], u = x.unidad, va = document.getElementById('etVa');
            if (!va) sigue = false;   // cerraron la ventana: no se sigue mandando
            if (!sigue) { otro(); return; }
            va.textContent = 'Enviando ' + (i + 1) + ' de ' + con.length + ': casa ' + u.clave; document.getElementById('etBarra').value = i;
            CC.Comprobantes.estadoCuenta(u.id, d, h).then(function (r) {
              return CC.Correo.mandar({ para: [de(x)], asunto: 'Estado de cuenta casa ' + u.clave + ' — ' + CC.Store.condominio().nombre,
                texto: CC.Comprobantes.textoEstadoCuenta(u.id, d, h, (CC.Vista.contactos(u)[0].nombre || '').split(' ')[0]), archivos: [r.doc.archivo(r.nombre)] });
            }).catch(function (e) { return { ok: false, error: e && e.message }; }).then(function (r) {
              if (r.ok) { bien++; CC.Store.anotarEnvioEstado({ unidadId: u.id, desde: d, hasta: h, medio: 'correo' }); }
              else if (r.alto) { fin(r.error + ' Faltaron ' + (con.length - i) + '.'); return; }
              else mal.push('casa ' + u.clave);
              i++; otro();
            });
          })();
        };
      });
    });
  }
  function juntos(l) {
    var n = l.length;
    CC.Comprobantes.estadosJuntos(l.map(function (x) { return x.unidad.id; }), desde, hasta).then(function (r) {
      CC.Vista.mostrar(r.doc.archivo(r.nombre), 'Estados de cuenta · ' + n + (n === 1 ? ' casa' : ' casas'), {
        arriba: '<p class="field__hint" style="margin:0 0 10px">Trae los datos de ' + (n === 1 ? 'una casa' : 'las ' + n + ' casas') + ': es para imprimir, archivar o para el comité. A los vecinos mándales el suyo.</p>',
        enviar: { otro: true, que: 'el PDF', asunto: 'Estados de cuenta — ' + CC.Store.condominio().nombre, texto: function () { return 'Hola, le compartimos los estados de cuenta de ' + n + (n === 1 ? ' casa' : ' casas') + '.\n\n' + (CC.Store.condominio().administrador || 'La administración') + ', ' + CC.Store.condominio().nombre + '.'; } }
      });
    }).catch(function (e) { CC.ui.toast((e && e.message) || 'No se pudo hacer el PDF', 'crit'); });
  }

  function montar(raiz, ctx) {
    if (!raiz.querySelector('#ecIni')) return;
    raiz.querySelectorAll('[data-ecgrupo]').forEach(function (b) { b.onclick = function () { grupo = b.getAttribute('data-ecgrupo'); CC.redibujar(); }; });
    raiz.querySelector('#ecIni').onchange = function (e) { desde = e.target.value; if (desde > hasta) hasta = desde; CC.redibujar(); };
    raiz.querySelector('#ecFin').onchange = function (e) { hasta = e.target.value; if (desde > hasta) desde = hasta; CC.redibujar(); };
    if (raiz.querySelector('#ecTodos')) raiz.querySelector('#ecTodos').onclick = function () { todosPorCorreo(lista(ctx.periodo)); };
    raiz.querySelector('#ecJuntos').onclick = function () { juntos(lista(ctx.periodo)); };
    raiz.querySelector('#ecCola').onclick = function () {
      var ids = lista(ctx.periodo).map(function (x) { return x.unidad.id; }), f = ids.filter(function (id) { return !enviado(id); });
      abrir(f.length ? f : ids, 0);
    };
    [['data-ecwa', 'wa'], ['data-eccorreo', 'correo'], ['data-ecver', null]].forEach(function (k) {
      raiz.querySelectorAll('[' + k[0] + ']').forEach(function (b) { b.onclick = function () { abrir([b.getAttribute(k[0])], 0, k[1]); }; });
    });
    var filtrar = function (t) {
      busca = t;
      var ok = {};
      visibles(ctx.periodo).forEach(function (x) { ok[x.unidad.id] = 1; });
      raiz.querySelectorAll('[data-ecfila]').forEach(function (tr) { tr.hidden = !ok[tr.getAttribute('data-ecfila')]; });
    };
    CC.ui.conectarBuscar(raiz, 'qEstados', filtrar);
    if (busca) filtrar(busca);
  }

  return { render: render, montar: montar, abrir: function (id, d, h, medio) { desde = d; hasta = h; abrir([id], 0, medio); } };
})();
