/* adjuntos.js — archivos adjuntos: PDF, fotos, Word o Excel de una casa, de un movimiento o del condominio.
 *
 * Mallorca, 22-dic-2026: "lo que falta, un apartado de adjuntar archivos… y que también se manden por WhatsApp".
 * En el programa instalado cada archivo se guarda con su nombre en la carpeta «Archivos», junto a la base de
 * datos; en el navegador, en el mismo almacén que las fotos. El registro solo guarda el nombre y de qué es.
 */
window.CC = window.CC || {};

CC.Adjuntos = (function () {
  'use strict';
  var E = window.escritorio, D = E && E.archivos;
  var SIRVEN = /\.(pdf|jpe?g|png|webp|docx?|xlsx?|pptx?|csv|txt|xml)$/i, TOPE = 25 * 1024 * 1024;
  var ACEPTA = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.xml';
  var MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

  function ext(n) { return (/\.([a-z0-9]+)$/i.exec(n) || ['', ''])[1].toLowerCase(); }
  function tam(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function todos() { return CC.Store.adjuntos(); }
  function uno(id) { return todos().filter(function (a) { return a.id === id; })[0]; }

  /** De qué es: los del histórico se reconocen por sus datos, porque su lugar en la lista cambia. */
  function de(tipo, id) {
    var S = CC.Store, m2 = CC.fmt.money2, F = CC.Comprobantes.folio, x, u;
    if (tipo === 'cuota') tipo = 'pago';
    if (tipo === 'casa') { u = S.unidad(id); return { tipo: 'casa', id: id, texto: 'Casa ' + (u ? u.clave : ''), unidadId: id }; }
    if (tipo === 'hist') {
      var k = String(id).split('-'), mv = S.movimientosCondoVive() || {};
      x = ((k[0] === 'ing' ? mv.ingresos : mv.egresos) || [])[Number(k[1])];
      if (!x) return null;
      u = x.casa ? S.unidades().filter(function (y) { return String(y.clave) === String(x.casa); })[0] : null;
      return { tipo: 'hist', id: k[0] + '|' + S.claveHistorico(x), unidadId: u ? u.id : '',
        texto: (k[0] === 'ing' ? 'Ingreso ' : 'Egreso ') + (x.folio || '') + (x.casa ? ' · casa ' + x.casa : '') + ' · ' + x.concepto + ' · ' + m2(x.monto) + ' · ' + CC.fmt.fechaCorta(x.fecha) };
    }
    x = tipo === 'egreso' ? S.gasto(id) : tipo === 'ingreso' ? S.ingreso(id) : tipo === 'pago' ? S.pago(id) : null;
    if (!x) return { tipo: 'condominio', id: '', texto: 'Condominio', unidadId: '' };
    u = x.unidadId ? S.unidad(x.unidadId) : null;
    return { tipo: tipo, id: id, unidadId: x.unidadId || '',
      texto: (tipo === 'egreso' ? 'Egreso ' + F('E-', x.folioE) : tipo === 'ingreso' ? 'Ingreso ' + F('I-', x.folio) : 'Pago ' + F('P-', x.folio)) +
        (u ? ' · casa ' + u.clave : '') + (x.concepto ? ' · ' + x.concepto : '') + ' · ' + m2(x.monto) + ' · ' + CC.fmt.fechaCorta(x.fecha) };
  }
  function delMismo(d) { return todos().filter(function (a) { return a.de.tipo === d.tipo && a.de.id === d.id; }); }

  /** El enlace de un renglón: «Adjuntar», o cuántos archivos tiene. */
  function enlace(tipo, id, clase) {
    var n = 0, d = todos().length ? de(tipo, id) : null;
    if (d) n = delMismo(d).length;
    return '<button type="button" class="' + (clase || 'enlace') + '" data-adjuntar="' + CC.ui.esc(tipo + '|' + id) + '">' + (n ? 'Archivos (' + n + ')' : 'Adjuntar') + '</button>';
  }

  /* ---------- Guardar, leer y copiar ---------- */
  function subir(archivos, d, nota) {
    var malos = [], buenos = [].slice.call(archivos).filter(function (f) {
      if (!SIRVEN.test(f.name)) { malos.push(f.name + ': ese tipo de archivo no se puede adjuntar'); return false; }
      if (!f.size || f.size > TOPE) { malos.push(f.name + (f.size ? ': pesa más de 25 MB' : ': está vacío')); return false; }
      return true;
    });
    if (malos.length) CC.ui.toast(malos.join('. '), 'crit');
    return buenos.reduce(function (p, f) {
      return p.then(function (l) {
        return poner(f).then(function (id) {
          if (id) l.push({ archivoId: id, nombre: f.name, bytes: f.size, de: d, nota: nota || '' });
          else CC.ui.toast(f.name + ': no se pudo guardar', 'crit');
          return l;
        });
      });
    }, Promise.resolve([])).then(function (l) { return l.length ? CC.Store.agregarAdjuntos(l) : []; })
      .catch(function (e) { CC.ui.toast((e && e.message) || 'No se pudo guardar el archivo', 'crit'); return []; });
  }
  function poner(f) {
    if (D) {
      var id = 'adj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      return f.arrayBuffer().then(function (b) { return D.guardar(id, f.name, new Uint8Array(b)); }).then(function (ok) { return ok ? id : null; }, function () { return null; });
    }
    return new Promise(function (listo) {
      var r = new FileReader();
      r.onerror = function () { listo(null); };
      r.onload = function () { CC.Archivos.guardar(r.result, 'adj').then(listo, function () { listo(null); }); };
      r.readAsDataURL(f);
    });
  }
  /** El archivo, o null si no está en esta computadora. */
  function leer(a) {
    var tipo = MIME[ext(a.nombre)] || 'application/octet-stream';
    if (D) return D.leer(a.archivoId).then(function (b) { return b ? new File([b], a.nombre, { type: tipo }) : null; }, function () { return null; });
    return CC.Archivos.leer(a.archivoId).then(function (u) {
      return u ? fetch(u).then(function (r) { return r.blob(); }).then(function (b) { return new File([b], a.nombre, { type: tipo }); }) : null;
    }).catch(function () { return null; });
  }
  function bajar(f) {
    var a = document.createElement('a'), url = URL.createObjectURL(f);
    a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  /** Deja los archivos copiados para pegarlos con Ctrl + V. En el navegador no se puede: los descarga (null). */
  function copiar(l) {
    if (D) return D.copiar(l.map(function (a) { return a.archivoId; })).catch(function () { return null; });
    return Promise.all(l.map(leer)).then(function (fs) { fs.filter(Boolean).forEach(bajar); return null; });
  }
  function noEsta() { CC.ui.toast('El archivo no está en esta computadora: se guarda en la que lo adjuntaron', 'crit'); }

  function abrir(a, volver) {
    leer(a).then(function (f) {
      if (!f) { noEsta(); return; }
      var x = ext(a.nombre);
      if (x === 'pdf') { CC.Vista.mostrar(f, a.nombre, { volver: volver }); return; }
      if (/^(jpe?g|png|webp)$/.test(x)) {
        var url = URL.createObjectURL(f);
        CC.ui.modal(a.nombre, '<img class="adj__foto" src="' + url + '" alt="' + CC.ui.esc(a.nombre) + '"><div class="formactions">' +
          '<button type="button" class="btn btn--ghost" id="aBajar">Descargar</button><button type="button" class="btn" id="aCerrar">' + (volver ? 'Regresar' : 'Cerrar') + '</button></div>', function (c) {
          c.querySelector('#aBajar').onclick = function () { bajar(f); };
          c.querySelector('#aCerrar').onclick = volver || CC.ui.cerrarModal;
        }, { ancho: true });
        return;
      }
      if (D) D.abrir(a.archivoId).then(function (ok) { if (!ok) CC.ui.toast('No se pudo abrir ' + a.nombre, 'crit'); }); else bajar(f);
    });
  }

  function quitar(a, despues) {
    CC.ui.confirmar('Quitar el archivo', 'Se quita «' + a.nombre + '» del programa. El original que tengas en otra carpeta no se toca.', 'Quitar', function () {
      try { CC.Store.borrarAdjunto(a.id); } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo quitar', 'crit'); return; }
      if (D) D.borrar(a.archivoId); else CC.Archivos.borrar(a.archivoId);
      CC.ui.toast('Archivo quitado');
      if (despues) despues();
    }, true);
  }

  /* ---------- Piezas de pantalla ---------- */
  function zona(id, texto) {
    return '<label class="dropfoto adj__zona" for="' + id + '" data-adjzona="' + id + '">' + CC.ui.icono('archivos') + '<span>' + (texto || 'Elegir archivos o arrastrarlos aquí') + '</span>' +
      '<small>PDF, fotos, Word, Excel · hasta 25 MB cada uno</small></label><input type="file" id="' + id + '" accept="' + ACEPTA + '" multiple hidden>';
  }
  function conectarZona(raiz, id, alElegir) {
    var i = raiz.querySelector('#' + id), z = raiz.querySelector('[data-adjzona="' + id + '"]');
    if (!i) return;
    i.onchange = function () { var l = [].slice.call(i.files || []); i.value = ''; if (l.length) alElegir(l); };
    ['dragover', 'dragleave', 'drop'].forEach(function (ev) {
      z.addEventListener(ev, function (e) {
        e.preventDefault(); z.classList.toggle('is-on', ev === 'dragover');
        if (ev === 'drop' && e.dataTransfer.files.length) alElegir([].slice.call(e.dataTransfer.files));
      });
    });
  }
  function tabla(l, conDe) {
    var esc = CC.ui.esc;
    return '<div class="tablewrap"><table class="ledger" id="tablaAdj"><thead><tr><th>Archivo</th>' + (conDe ? '<th>De</th>' : '') + '<th>Fecha</th><th class="noprint"></th></tr></thead><tbody>' + l.map(function (a) {
      return '<tr data-adjbusca="' + esc([a.nombre, a.nota, a.de.texto, CC.fmt.fechaCorta(a.fecha.slice(0, 10))].join(' ')) + '"><td><div class="cellstack"><span class="strong adj__nombre">' + esc(a.nombre) + '</span><small>' + esc([tam(a.bytes), a.nota].filter(Boolean).join(' · ')) + '</small></div></td>' +
        (conDe ? '<td>' + esc(a.de.texto) + '</td>' : '') + '<td class="mono" style="font-size:12.5px;white-space:nowrap">' + esc(CC.fmt.fechaCorta(a.fecha.slice(0, 10))) + '</td>' +
        '<td class="r noprint adj__botones"><button type="button" class="btn btn--sm btn--ghost" data-adjver="' + esc(a.id) + '">Abrir</button> ' +
        '<button type="button" class="btn btn--sm btn--soft" data-adjmandar="' + esc(a.id) + '">' + CC.ui.icono('wa', 'i--sm') + ' Enviar</button> ' +
        '<button type="button" class="enlace enlace--crit" data-adjquitar="' + esc(a.id) + '">Quitar</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function conectarTabla(raiz, volver) {
    [['data-adjver', function (a) { abrir(a, volver); }], ['data-adjmandar', function (a) { mandar([a], volver); }], ['data-adjquitar', function (a) { quitar(a, volver); }]].forEach(function (k) {
      raiz.querySelectorAll('[' + k[0] + ']').forEach(function (b) { b.onclick = function () { var a = uno(b.getAttribute(k[0])); if (a) k[1](a); }; });
    });
  }

  /** Los archivos de una casa o de un movimiento. */
  function ventana(tipo, id) {
    var d = de(tipo, id);
    if (!d) return;
    var l = delMismo(d), otra = function () { ventana(tipo, id); };
    CC.ui.modal('Archivos adjuntos', '<p class="adj__de">' + CC.ui.esc(d.texto) + '</p>' + zona('adjElegir') + (l.length ? '<div style="margin-top:14px">' + tabla(l) + '</div>' : '') +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="adjCerrar">Cerrar</button></div>', function (c) {
      c.querySelector('#adjCerrar').onclick = CC.ui.cerrarModal;
      conectarTabla(c, otra);
      conectarZona(c, 'adjElegir', function (fs) {
        subir(fs, d).then(function (r) { if (r.length) { CC.ui.toast(r.length === 1 ? 'Archivo guardado' : r.length + ' archivos guardados', 'good'); otra(); } });
      });
    }, { ancho: true });
  }
  function conectar(raiz) {
    raiz.querySelectorAll('[data-adjuntar]').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); var t = b.getAttribute('data-adjuntar'), i = t.indexOf('|'); ventana(t.slice(0, i), t.slice(i + 1)); };
    });
  }

  /* ---------- Mandarlos por WhatsApp o por correo ---------- */
  function mandar(l, volver) {
    var esc = CC.ui.esc, S = CC.Store, c = S.condominio(), varios = l.length > 1, casa = l[0].de.unidadId || '';
    var env = { unidadId: casa, varios: varios, que: varios ? 'los archivos' : 'el archivo', asunto: (varios ? 'Archivos' : l[0].nombre.replace(/\.[^.]+$/, '')) + (c.nombre ? ' · ' + c.nombre : ''), copiar: function () { return copiar(l); } };
    CC.ui.modal(varios ? 'Enviar ' + l.length + ' archivos' : 'Enviar ' + l[0].nombre,
      '<label class="field"><span class="field__lab">¿A quién?</span><select class="input" id="amCasa"><option value="">Otra persona: la escojo en WhatsApp o en el correo</option>' +
      S.unidades().map(function (u) { return '<option value="' + esc(u.id) + '"' + (u.id === casa ? ' selected' : '') + '>Casa ' + esc(u.clave + (u.propietario ? ' · ' + u.propietario : '')) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field" style="margin-top:12px"><span class="field__lab">Mensaje</span><textarea class="input" id="amTexto" rows="4">' +
      esc('Hola, le compartimos ' + (varios ? 'estos archivos' : 'este archivo') + '.\n\nGracias. ' + (c.administrador || 'La administración') + (c.nombre ? ', ' + c.nombre : '') + '.') + '</textarea></label>' +
      '<div class="vistaenv" id="vAviso" aria-live="polite"></div><div class="formactions"><button type="button" class="btn btn--ghost" id="amNo">' + (volver ? 'Regresar' : 'Cerrar') + '</button>' +
      '<button type="button" class="btn btn--soft" id="amCorreo">' + CC.ui.icono('difusion', 'i--sm') + ' Correo</button><button type="button" class="btn" id="amWa">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); }, quien = function () { q('vAviso').innerHTML = env.unidadId ? CC.Vista.quienRecibe(env) : ''; };
        env.texto = function () { return q('amTexto').value; };
        q('amCasa').onchange = function () { env.unidadId = q('amCasa').value; quien(); };
        quien();
        q('amNo').onclick = volver || CC.ui.cerrarModal;
        [['amWa', 'wa'], ['amCorreo', 'correo']].forEach(function (b) {
          q(b[0]).onclick = function () {
            Promise.all(l.map(leer)).then(function (fs) {
              if (!fs.every(Boolean)) { noEsta(); return; }
              env.archivos = fs;
              if (!env.unidadId) { CC.Vista.aOtro(b[1], env); return; }
              CC.Vista.mandar(b[1], env, fs[0], function () { fs.forEach(bajar); }, q);
            });
          };
        });
      });
  }

  return { subir: subir, copiar: copiar, abrir: abrir, quitar: quitar, mandar: mandar, uno: uno, todos: todos, de: de, enlace: enlace, conectar: conectar, ventana: ventana,
    leer: leer, zona: zona, conectarZona: conectarZona, tabla: tabla, conectarTabla: conectarTabla, tam: tam,
    cuantosDe: function (tipo, id) { return delMismo(de(tipo, id)).length; } };
})();
