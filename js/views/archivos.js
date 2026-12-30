/* views/archivos.js — el apartado de archivos adjuntos: todos juntos, para buscarlos, abrirlos o mandarlos (js/adjuntos.js). */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

CC.vistas.archivos = (function () {
  'use strict';
  var filtro = 'todos', busca = '';
  function grupoDe(a) { return a.de.tipo === 'casa' ? 'casas' : /^(condominio|difusion)$/.test(a.de.tipo) ? 'condominio' : 'movimientos'; }

  /** Ya escogidos los archivos: de qué son. */
  function guardar(fs) {
    var esc = CC.ui.esc;
    CC.ui.modal(fs.length === 1 ? 'Guardar archivo' : 'Guardar ' + fs.length + ' archivos',
      '<ul class="adj__lista">' + fs.map(function (f) { return '<li>' + esc(f.name) + ' <span class="muted">· ' + CC.Adjuntos.tam(f.size) + '</span></li>'; }).join('') + '</ul>' +
      '<label class="field"><span class="field__lab">¿De qué es?</span><select class="input" id="avDe"><option value="">Del condominio en general</option>' +
      CC.Store.unidades().map(function (u) { return '<option value="' + esc(u.id) + '">Casa ' + esc(u.clave + (u.propietario ? ' · ' + u.propietario : '')) + '</option>'; }).join('') + '</select>' +
      '<span class="field__hint">Para ponerlo en un ingreso o un egreso, toca «Adjuntar» en su renglón de «Ingresos y egresos».</span></label>' +
      '<label class="field" style="margin-top:12px"><span class="field__lab">Nota (opcional)</span><input class="input" id="avNota" autocomplete="off" placeholder="Contrato, acta, identificación…"></label>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="avNo">Cancelar</button><button type="button" class="btn" id="avOk">Guardar</button></div>', function (c) {
        c.querySelector('#avNo').onclick = CC.ui.cerrarModal;
        c.querySelector('#avOk').onclick = function () {
          var id = c.querySelector('#avDe').value;
          c.querySelector('#avOk').disabled = true;
          CC.Adjuntos.subir(fs, id ? CC.Adjuntos.de('casa', id) : CC.Adjuntos.de('condominio', ''), c.querySelector('#avNota').value.trim()).then(function (r) {
            CC.ui.cerrarModal();
            if (r.length) { filtro = 'todos'; busca = ''; CC.ui.toast(r.length === 1 ? 'Archivo guardado' : r.length + ' archivos guardados', 'good'); CC.redibujar(); }
          });
        };
      });
  }

  return {
    titulo: 'Archivos adjuntos', sinPeriodo: true,
    sub: function () { var n = CC.Adjuntos.todos().length; return n + (n === 1 ? ' archivo guardado' : ' archivos guardados'); },
    acciones: function () { return []; },
    render: function () {
      var todos = CC.Adjuntos.todos(), l = todos.filter(function (a) { return filtro === 'todos' || grupoDe(a) === filtro; });
      return CC.Adjuntos.zona('avElegir') +
        '<div class="section__head noprint" style="align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px"><div class="chips">' +
        [['todos', 'Todos'], ['casas', 'De casas'], ['movimientos', 'De ingresos y egresos'], ['condominio', 'Del condominio']].map(function (f) {
          return '<button type="button" class="chip' + (filtro === f[0] ? ' is-on' : '') + '" data-avfil="' + f[0] + '">' + f[1] + ' (' + (f[0] === 'todos' ? todos.length : todos.filter(function (a) { return grupoDe(a) === f[0]; }).length) + ')</button>';
        }).join('') + '</div>' + CC.ui.cajaBuscar('qAdj', busca, 'Buscar nombre, casa o nota…', 'search--sm') + '</div>' +
        '<div class="panelbox">' + (l.length ? CC.Adjuntos.tabla(l, true) : '<div class="empty"><strong>' + (todos.length ? 'No hay archivos de este tipo' : 'Todavía no hay archivos') + '</strong>' +
          '<p>Guarda contratos, actas, facturas, identificaciones o fotos, y mándalos por WhatsApp o correo desde aquí.</p></div>') + '</div>' +
        (window.escritorio ? '<p class="field__hint">Se guardan en esta computadora, en la carpeta «Archivos» de Cuota Clara. Si pasan los datos a otra computadora, copien también esa carpeta.</p>' : '');
    },
    montar: function (raiz) {
      CC.Adjuntos.conectarZona(raiz, 'avElegir', guardar);
      CC.Adjuntos.conectarTabla(raiz);
      raiz.querySelectorAll('[data-avfil]').forEach(function (b) { b.onclick = function () { filtro = b.getAttribute('data-avfil'); CC.redibujar(); }; });
      var filtrar = function (t) { busca = t; raiz.querySelectorAll('[data-adjbusca]').forEach(function (tr) { tr.hidden = !CC.ui.coincide(tr.getAttribute('data-adjbusca'), t); }); };
      CC.ui.conectarBuscar(raiz, 'qAdj', filtrar);
      if (busca) filtrar(busca);
    }
  };
})();
