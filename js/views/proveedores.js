/* views/proveedores.js — el catálogo de proveedores: verlos, darlos de alta y ver qué se les ha pagado.
 *
 * Mallorca, 22-dic-2026: "falta ver los proveedores y si quiero dar de alta, ver el catálogo". Los nombres ya
 * se juntaban solos al capturar egresos y del sistema anterior vinieron con su RFC, pero no había dónde verlos.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

(function () {
  'use strict';
  var verBaja = false, busca = '';

  function igual(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  /** Todo lo que se le ha pagado a cada proveedor, aquí y en el sistema anterior: { nombre en minúsculas: [movimientos] }. */
  function pagosPorProveedor() {
    var m = {}, pon = function (nombre, x) { var k = String(nombre || '').trim().toLowerCase(); if (k) (m[k] = m[k] || []).push(x); };
    var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
    ((mv && mv.egresos) || []).forEach(function (x, i) {
      pon(x.proveedor, { fecha: x.fecha, folio: x.folio || '', concepto: x.concepto || '', categoria: x.categoria || '', forma: x.forma || '', monto: Number(x.monto) || 0, tipo: 'hist', id: 'egr-' + i });
    });
    CC.Model.gastosVigentes().forEach(function (g) {
      pon(g.proveedor, { fecha: g.fecha, folio: CC.Comprobantes.folio('E-', g.folioE), concepto: g.concepto, categoria: g.categoria, forma: g.metodo || '',
        monto: Number(g.monto) || 0, tipo: 'egreso', id: g.id, pendiente: g.estado === 'pendiente' });
    });
    Object.keys(m).forEach(function (k) { m[k].sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; }); });
    return m;
  }
  var suma = function (l) { return Math.round(l.reduce(function (a, x) { return a + x.monto; }, 0) * 100) / 100; };

  function lista() {
    var pagos = pagosPorProveedor();
    return CC.Store.proveedores().map(function (n) {
      return { nombre: n, datos: CC.Store.proveedor(n), pagos: pagos[n.trim().toLowerCase()] || [] };
    }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
  }

  var CAMPOS = [['razon', 'Razón social'], ['rfc', 'RFC'], ['telefono', 'Teléfono'], ['email', 'Correo'], ['responsable', 'Persona de contacto'],
    ['banco', 'Banco'], ['clabe', 'CLABE o cuenta'], ['domicilio', 'Domicilio']];

  function formulario(nombre) {
    var esc = CC.ui.esc, d = nombre ? CC.Store.proveedor(nombre) : {}, conPagos = nombre && (pagosPorProveedor()[nombre.trim().toLowerCase()] || []).length;
    CC.ui.modal(nombre ? 'Editar proveedor' : 'Dar de alta un proveedor',
      '<div class="formgrid"><label class="field" style="grid-column:1/-1"><span class="field__lab">Nombre del proveedor</span>' +
      '<input class="input" id="prNombre" autocomplete="off" value="' + esc(nombre || '') + '"' + (conPagos ? ' readonly' : '') + ' placeholder="Empresa o persona a quien se le paga">' +
      (conPagos ? '<span class="field__hint">El nombre no se cambia porque ya tiene pagos registrados con él</span>' : '') + '</label>' +
      CAMPOS.map(function (c) {
        return '<label class="field"' + (c[0] === 'domicilio' ? ' style="grid-column:1/-1"' : '') + '><span class="field__lab">' + c[1] + '</span><input class="input' + (/rfc|clabe/.test(c[0]) ? ' mono' : '') +
          '" id="pr_' + c[0] + '" autocomplete="off" value="' + esc(d[c[0]] || '') + '"></label>';
      }).join('') +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Categoría de sus egresos</span><select class="input" id="prCat"><option value="">Sin elegir</option>' +
      CC.Store.categorias().map(function (c) { return '<option' + (igual(c.nombre, d.categoria) ? ' selected' : '') + '>' + esc(c.nombre) + '</option>'; }).join('') +
      '</select><span class="field__hint">Se pone sola al registrarle un egreso</span></label></div>' +
      '<p class="field__hint" style="margin:10px 0">Solo el nombre es obligatorio; lo demás se puede llenar después.</p>' +
      '<div class="formactions"><button type="button" class="btn btn--ghost" id="prNo">' + (nombre ? 'Regresar' : 'Cancelar') + '</button><button type="button" class="btn" id="prOk">' + (nombre ? 'Guardar cambios' : 'Dar de alta') + '</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('prNo').onclick = function () { if (nombre) ficha(nombre); else CC.ui.cerrarModal(); };
        q('prOk').onclick = function () {
          var n = q('prNombre').value.trim(), x = { categoria: q('prCat').value };
          CAMPOS.forEach(function (c) { x[c[0]] = q('pr_' + c[0]).value.trim(); });
          x.rfc = x.rfc.toUpperCase().replace(/[\s-]/g, '');
          x.clabe = x.clabe.replace(/\s/g, '');
          if (!n) { CC.ui.toast('Falta el nombre del proveedor', 'crit'); q('prNombre').focus(); return; }
          if (!igual(n, nombre) && CC.Store.proveedores().some(function (p) { return igual(p, n); })) { CC.ui.toast('Ese proveedor ya está en el catálogo', 'crit'); return; }
          if (x.rfc && x.rfc !== (d.rfc || '') && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(x.rfc)) { CC.ui.toast('Revisa el RFC: son 12 letras y números para una empresa o 13 para una persona', 'crit'); q('pr_rfc').focus(); return; }
          try { CC.Store.guardarProveedor(nombre || null, n, x); } catch (e) { CC.ui.toast((e && e.message) || 'No se pudo guardar', 'crit'); return; }
          CC.ui.toast(nombre ? 'Datos de ' + n + ' guardados' : n + ' quedó dado de alta', 'good');
          CC.redibujar();
          ficha(n);
        };
      });
  }

  function ficha(nombre) {
    var esc = CC.ui.esc, m2 = CC.fmt.money2, d = CC.Store.proveedor(nombre), l = pagosPorProveedor()[nombre.trim().toLowerCase()] || [];
    var anios = {};
    l.forEach(function (x) { var a = String(x.fecha).slice(0, 4); (anios[a] = anios[a] || []).push(x); });
    var datos = CAMPOS.concat([['categoria', 'Categoría']]).filter(function (c) { return d[c[0]]; });
    CC.ui.modal(nombre + (d.baja ? ' · dado de baja' : ''),
      (datos.length ? '<dl class="casa__datos" style="margin-bottom:14px">' + datos.map(function (c) { return '<dt>' + c[1] + '</dt><dd' + (/rfc|clabe/.test(c[0]) ? ' class="mono"' : '') + '>' + esc(d[c[0]]) + '</dd>'; }).join('') + '</dl>'
        : '<p class="field__hint" style="margin-bottom:12px">Todavía no tiene RFC ni datos capturados. Agrégalos con «Editar datos».</p>') +
      (l.length ? '<p style="margin-bottom:8px;font-size:13.5px">' + Object.keys(anios).sort().reverse().map(function (a) { return esc(a) + ': <strong>' + esc(m2(suma(anios[a]))) + '</strong>'; }).join(' &nbsp;·&nbsp; ') + '</p>' +
        '<div class="tablewrap provpagos"><table class="ledger ledger--chico"><thead><tr><th>Fecha</th><th>Folio</th><th>Concepto</th><th>Forma</th><th class="r">Monto</th><th></th></tr></thead><tbody>' +
        l.map(function (x) {
          return '<tr><td class="mono">' + esc(CC.fmt.fechaCorta(x.fecha)) + '</td><td class="mono">' + esc(x.folio) + '</td><td>' + esc(x.concepto) + '<br><small class="muted">' + esc(x.categoria) + (x.pendiente ? ' · por pagar' : '') + '</small></td>' +
            '<td>' + esc(x.forma) + '</td><td class="r">' + esc(m2(x.monto)) + '</td><td class="r"><button type="button" class="enlace" data-prrec="' + esc(x.tipo + '|' + x.id) + '">Recibo</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty"><strong>Sin egresos registrados con este proveedor</strong></div>') +
      '<div class="formactions" style="margin-top:12px"><button type="button" class="btn btn--ghost" id="prBaja" style="margin-right:auto">' + (d.baja ? 'Volver a activar' : 'Dar de baja') + '</button>' +
      '<button type="button" class="btn btn--ghost" id="prCerrar">Cerrar</button><button type="button" class="btn btn--ghost" id="prEditar">Editar datos</button>' +
      (d.baja ? '' : '<button type="button" class="btn" id="prEgreso">Registrar egreso</button>') + '</div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        CC.Ordenar.tablas(cuerpo);
        q('prCerrar').onclick = CC.ui.cerrarModal;
        q('prEditar').onclick = function () { formulario(nombre); };
        if (q('prEgreso')) q('prEgreso').onclick = function () { CC.vistas.gastos.gastoDe(nombre, d.categoria || (l[0] && l[0].categoria) || ''); };
        q('prBaja').onclick = function () {
          var poner = function () { CC.Store.bajaProveedor(nombre, !d.baja); CC.ui.cerrarModal(); CC.ui.toast(nombre + (d.baja ? ' está activo otra vez' : ' quedó dado de baja'), 'good'); CC.redibujar(); };
          if (d.baja) poner();
          else CC.ui.confirmar('Dar de baja a ' + nombre, 'Ya no sale en la lista al registrar egresos. Sus pagos anteriores no cambian y se puede volver a activar.', 'Dar de baja', poner);
        };
        cuerpo.querySelectorAll('[data-prrec]').forEach(function (b) {
          b.onclick = function () { var p = b.getAttribute('data-prrec').split('|'); CC.Vista.recibo(p[0], p[1], { volver: function () { ficha(nombre); } }); };
        });
      }, { ancho: true });
  }

  CC.vistas.proveedores = {
    titulo: 'Proveedores',
    sub: function () {
      var n = CC.Store.proveedores().filter(function (p) { return !CC.Store.proveedor(p).baja; }).length;
      return n + (n === 1 ? ' proveedor' : ' proveedores') + ' en el catálogo';
    },
    acciones: function () {
      return [{ texto: 'Dar de alta proveedor', icono: 'mas', clase: 'btn', accion: 'alta' },
        { texto: 'Bajar a Excel', icono: 'reportes', clase: 'btn btn--ghost', accion: 'exportar' }];
    },
    render: function (ctx) {
      var esc = CC.ui.esc, m2 = CC.fmt.money2, anio = ctx.periodo.slice(0, 4), todos = lista();
      var bajas = todos.filter(function (p) { return p.datos.baja; });
      if (!bajas.length) verBaja = false;
      var l = todos.filter(function (p) { return !!p.datos.baja === verBaja; });
      if (!todos.length) {
        return '<div class="panelbox"><div class="empty"><strong>Todavía no hay proveedores</strong><p>Se agregan solos al registrar un egreso, o puedes darlos de alta aquí con su RFC y sus datos.</p>' +
          '<button class="btn" data-accion="alta" style="margin-top:8px">Dar de alta el primero</button></div></div>';
      }
      return '<div class="section__head noprint" style="align-items:center;gap:10px;flex-wrap:wrap">' +
        (bajas.length ? '<div class="chips"><button type="button" class="chip' + (verBaja ? '' : ' is-on') + '" data-prbaja="">Activos (' + (todos.length - bajas.length) + ')</button>' +
          '<button type="button" class="chip' + (verBaja ? ' is-on' : '') + '" data-prbaja="1">Dados de baja (' + bajas.length + ')</button></div>' : '') +
        CC.ui.cajaBuscar('qProv', busca, 'Buscar nombre, razón social, RFC o categoría…', 'search--sm') + '</div>' +
        '<div class="panelbox"><div class="tablewrap"><table class="ledger" id="tablaProv"><thead><tr><th>Proveedor</th><th>RFC</th><th>Teléfono</th><th>Último egreso</th><th class="r">Pagado en ' + anio + '</th><th class="r">Pagado en total</th><th class="noprint"></th></tr></thead><tbody>' +
        l.map(function (p) {
          var d = p.datos, delAnio = p.pagos.filter(function (x) { return String(x.fecha).slice(0, 4) === anio; });
          return '<tr class="fila-clic" data-prov="' + esc(p.nombre) + '" data-prbusca="' + esc([p.nombre, d.razon, d.rfc, d.telefono, d.email, d.categoria, d.responsable, p.pagos[0] && p.pagos[0].categoria].filter(Boolean).join(' ')) + '">' +
            '<td><div class="cellstack"><span class="strong">' + esc(p.nombre) + '</span>' + (d.razon && !igual(d.razon, p.nombre) ? '<small>' + esc(d.razon) + '</small>' : '') + '</div></td>' +
            '<td class="mono" style="font-size:12.5px">' + esc(d.rfc || '—') + '</td><td class="mono" style="font-size:12.5px">' + esc(d.telefono || '—') + '</td>' +
            '<td class="mono" style="font-size:12.5px">' + (p.pagos.length ? esc(CC.fmt.fechaCorta(p.pagos[0].fecha)) : '—') + '</td>' +
            '<td class="r">' + esc(m2(suma(delAnio))) + '</td><td class="r strong">' + esc(m2(suma(p.pagos))) + '</td>' +
            '<td class="r noprint"><button type="button" class="btn btn--sm btn--soft">Ver</button></td></tr>';
        }).join('') + '<tr id="prVacio" hidden><td colspan="7" class="muted">Ningún proveedor coincide</td></tr></tbody>' +
        '<tfoot><tr><td colspan="4" id="prCuenta">' + l.length + (l.length === 1 ? ' proveedor' : ' proveedores') + '</td><td class="r">' +
        esc(m2(l.reduce(function (a, p) { return a + suma(p.pagos.filter(function (x) { return String(x.fecha).slice(0, 4) === anio; })); }, 0))) + '</td><td class="r">' +
        esc(m2(l.reduce(function (a, p) { return a + suma(p.pagos); }, 0))) + '</td><td class="noprint"></td></tr></tfoot></table></div></div>';
    },
    montar: function (raiz) {
      raiz.querySelectorAll('[data-prov]').forEach(function (tr) { tr.onclick = function () { ficha(tr.getAttribute('data-prov')); }; });
      raiz.querySelectorAll('[data-prbaja]').forEach(function (b) { b.onclick = function () { verBaja = !!b.getAttribute('data-prbaja'); CC.redibujar(); }; });
      if (!raiz.querySelector('#tablaProv')) return;
      var filtrar = function (txt) {
        busca = txt;
        var n = 0;
        raiz.querySelectorAll('[data-prov]').forEach(function (tr) { tr.hidden = !CC.ui.coincide(tr.getAttribute('data-prbusca'), txt); if (!tr.hidden) n++; });
        raiz.querySelector('#prVacio').hidden = n > 0;
        raiz.querySelector('#prCuenta').textContent = txt.trim() ? n + ' de ' + raiz.querySelectorAll('[data-prov]').length + ' (el total es de todos)' : n + (n === 1 ? ' proveedor' : ' proveedores');
      };
      CC.ui.conectarBuscar(raiz, 'qProv', filtrar);
      if (busca) filtrar(busca);
    },
    alta: function () { formulario(null); },
    exportar: function (ctx) {
      var anio = ctx.periodo.slice(0, 4), t = function (v, e) { return { v: v || '', t: 's', e: e || 'normal-txt' }; }, d = function (v, e) { return { v: v, t: 'n', e: (e || 'normal') + '-din' }; };
      var l = lista().filter(function (p) { return !!p.datos.baja === verBaja; }), cond = (CC.Store.condominio().nombre || 'Condominio').trim();
      var filas = [[t(cond.toUpperCase(), 'cond')], [t('Catálogo de proveedores', 'titulo')], []];
      filas.push(['Proveedor'].concat(CAMPOS.map(function (c) { return c[1]; }), ['Pagado en ' + anio, 'Pagado en total']).map(function (x) { return t(x, 'hdr-txt'); }));
      l.forEach(function (p) {
        filas.push([t(p.nombre)].concat(CAMPOS.map(function (c) { return t(p.datos[c[0]]); }), [d(suma(p.pagos.filter(function (x) { return String(x.fecha).slice(0, 4) === anio; }))), d(suma(p.pagos))]));
      });
      CC.Xlsx.descargar(cond + ' - Proveedores', { filas: filas, anchos: [36, 40, 17, 16, 28, 24, 16, 22, 36, 18, 18], unir: ['A1:K1', 'A2:K2'], hoja: 'Proveedores', horizontal: true });
    }
  };
})();
