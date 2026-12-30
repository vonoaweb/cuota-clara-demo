/* views/inicio.js — Primeros pasos: dar de alta el condominio.
 *
 * El programa del condominio empieza en blanco (sin ejemplo, sin nombres
 * inventados). Aquí, paso por paso, capturan lo suyo: los datos del condominio,
 * la cuota y los recargos, las casas con su dueño, lo que debía cada casa al
 * empezar (lo que traen de CondoVive), el saldo del banco y la caja, los usuarios
 * con contraseña y, al final, la hoja de arranque para que el comité dé el visto
 * bueno (lo pidió la administradora en la reunión: "que lo revisen").
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

function arranque() { return CC.Store.estado().meta.arranque || {}; }

/** El mes en que empiezan a cobrar con el sistema (por omisión, el actual). */
function mesInicio() { return CC.Store.condominio().inicio || CC.per.hoy(); }

/** De "Casa 12", "12", " 12 " o 12 a la clave con que se guardó la casa. */
function claveDe(texto) {
  var t = String(texto === null || texto === undefined ? '' : texto).replace(/^\s*(casa|no\.?|n[uú]m(ero)?\.?)\s*/i, '').trim();
  // CondoVive escribe la unidad como "12 - Casa": se queda el 12
  return t.replace(/^(.+?)\s*-\s*(casa|depto|departamento|local|lote|unidad|terreno|privada)\b[^-]*$/i, '$1').trim();
}

var PASOS = [
  {
    id: 'datos', titulo: 'Datos del condominio',
    texto: 'Nombre, dirección, quién administra, la cuenta del banco para que les paguen y el logo.',
    hecho: function () { var c = CC.Store.condominio(); return !!(c.nombre && c.administrador); },
    estado: function () { var c = CC.Store.condominio(); return c.nombre ? c.nombre + (c.logo ? ' · con logo' : ' · sin logo todavía') : ''; },
    boton: 'Llenar los datos', accion: function () { pasoDatos(); }
  },
  {
    id: 'reglas', titulo: 'Cuota y recargos',
    texto: 'Cuánto paga cada casa al mes, hasta qué día, los recargos y desde qué mes empiezan a cobrar con el sistema.',
    hecho: function () { return !!arranque().reglas; },
    estado: function () {
      var c = CC.Store.condominio();
      return arranque().reglas ? CC.fmt.money2(c.cuotaCasa || 0) + ' por casa · vence el día ' + c.diaVencimiento +
        ' · empiezan en ' + CC.fmt.periodo(mesInicio()).toLowerCase() : '';
    },
    boton: 'Poner la cuota', accion: function () { pasoReglas(); }
  },
  {
    id: 'casas', titulo: 'Las casas y sus dueños',
    texto: 'Crear las casas por su número y ponerle a cada una su dueño, teléfono y correo. Se puede subir desde Excel.',
    hecho: function () {
      var u = CC.Store.unidades();
      return u.length > 0 && u.every(function (x) { return x.propietario; });
    },
    estado: function () {
      var u = CC.Store.unidades();
      if (!u.length) return '';
      var falta = u.filter(function (x) { return !x.propietario; }).length;
      return u.length + ' casas' + (falta ? ' · faltan ' + falta + (falta === 1 ? ' nombre' : ' nombres') : ' · todas con dueño');
    },
    boton: 'Dar de alta las casas', accion: function () { pasoCasas(); }
  },
  {
    id: 'adeudos', titulo: 'Lo que debía cada casa al empezar',
    texto: 'El adeudo que traen del sistema anterior, casa por casa. Si nadie debía, también se marca.',
    hecho: function () { return !!arranque().adeudos; },
    estado: function () {
      var cs = CC.Store.cargos().filter(function (c) { return c.tipo === 'inicial'; });
      if (!arranque().adeudos) return '';
      var casas = {}; cs.forEach(function (c) { casas[c.unidadId] = 1; });
      var t = cs.reduce(function (a, c) { return a + (Number(c.monto) || 0); }, 0);
      return cs.length ? Object.keys(casas).length + ' casas debían ' + CC.fmt.money2(t) : 'Ninguna casa debía';
    },
    boton: 'Poner los adeudos', accion: function () { pasoAdeudos(); }
  },
  {
    id: 'saldos', titulo: 'Banco y caja chica',
    texto: 'Con cuánto empiezan: el saldo del banco y el efectivo que hay en la caja chica ese día.',
    hecho: function () { return !!arranque().saldos; },
    estado: function () {
      if (!arranque().saldos) return '';
      return CC.Store.cuentas().map(function (c) { return c.nombre + ' ' + CC.fmt.money2(c.saldoInicial || 0); }).join(' · ');
    },
    boton: 'Poner los saldos', accion: function () { pasoSaldos(); }
  },
  {
    id: 'usuarios', titulo: 'Usuarios y contraseñas',
    texto: 'Cada quien entra con su nombre y su contraseña, y el sistema anota quién hizo cada cosa. Uno de la administración y uno del comité, cuando menos.',
    hecho: function () {
      var u = CC.Store.usuarios().filter(function (x) { return x.activo; });
      return u.some(function (x) { return x.rol === 'comite'; }) && u.some(function (x) { return x.rol === 'admin'; });
    },
    estado: function () {
      var u = CC.Store.usuarios().filter(function (x) { return x.activo; });
      return u.length ? u.map(function (x) { return x.nombre + ' (' + CC.Sesion.nombreRol(x.rol).toLowerCase() + ')'; }).join(' · ') : '';
    },
    boton: 'Crear los usuarios', accion: function () { pasoUsuarios(); }
  },
  {
    id: 'hoja', titulo: 'Hoja de arranque para el comité',
    texto: 'Un PDF con todo lo que se capturó para arrancar: las reglas, los saldos y lo que debe cada casa. Se imprime y lo firman la administración y el comité.',
    hecho: function () { return !!arranque().hoja; },
    estado: function () { var h = arranque().hoja; return h ? 'Bajada el ' + CC.fmt.fechaCorta(h) : ''; },
    boton: 'Bajar la hoja de arranque', accion: function () {
      CC.Comprobantes.descargar(CC.Comprobantes.hojaArranque()).then(function (r) { if (r) CC.Store.marcarArranque('hoja'); });
    }
  }
];

/* ---------- 1. Datos del condominio ---------- */
function pasoDatos() {
  var esc = CC.ui.esc, c = CC.Store.condominio();
  var logo = c.logo || null;
  function campo(id, lab, val, ph, hint) {
    return '<label class="field"><span class="field__lab">' + lab + '</span><input class="input" id="' + id + '" value="' + esc(val || '') +
      '" placeholder="' + esc(ph || '') + '">' + (hint ? '<span class="field__hint">' + hint + '</span>' : '') + '</label>';
  }
  CC.ui.modal('Datos del condominio',
    '<div class="formgrid">' +
    campo('dNombre', 'Nombre del condominio', c.nombre, 'Condominio …') +
    campo('dAdmin', 'Quién administra', c.administrador, 'Nombre de la administradora o del comité', 'Sale en los recibos') +
    campo('dDir', 'Dirección', c.direccion, 'Calle y número') +
    campo('dCiudad', 'Ciudad', c.ciudad, 'Guadalajara, Jalisco') +
    campo('dTel', 'Teléfono de la administración', c.telefono, '33 1234 5678') +
    campo('dMail', 'Correo de la administración', c.email, 'administracion@…') +
    '</div>' +
    '<label class="field" style="margin-top:14px"><span class="field__lab">Cuenta para que les paguen</span>' +
    '<input class="input mono" id="dCuenta" value="' + esc(c.cuenta || '') + '" placeholder="Banco, número de cuenta y CLABE">' +
    '<span class="field__hint">Sale en los avisos de adeudo y en los estados de cuenta</span></label>' +
    '<div class="field" style="margin-top:14px"><span class="field__lab">Logo</span><div class="logocond" id="dLogoCaja"></div>' +
    '<input type="file" id="dLogo" accept="image/*" hidden><span class="field__hint">Sale arriba en los recibos y estados de cuenta</span></div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="dCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="dOk">Guardar</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      function pintarLogo() {
        q('dLogoCaja').innerHTML = (logo ? '<img src="' + esc(logo) + '" alt="Logo">' : '<span class="muted">Sin logo</span>') +
          '<label class="btn btn--sm btn--ghost" for="dLogo">' + (logo ? 'Cambiar logo' : 'Subir logo') + '</label>' +
          (logo ? '<button type="button" class="btn btn--sm btn--ghost" id="dLogoQuitar">Quitar</button>' : '');
        if (q('dLogoQuitar')) q('dLogoQuitar').onclick = function () { logo = null; pintarLogo(); };
      }
      pintarLogo();
      q('dLogo').onchange = function () {
        var f = q('dLogo').files && q('dLogo').files[0];
        if (f) CC.ui.imagenEnBlanco(f, 500).then(function (d) { logo = d; pintarLogo(); }, function (e) { CC.ui.toast(e.message, 'crit'); });
      };
      q('dCerrar').onclick = CC.ui.cerrarModal;
      q('dOk').onclick = function () {
        if (!q('dNombre').value.trim()) { CC.ui.toast('Falta el nombre del condominio', 'crit'); q('dNombre').focus(); return; }
        if (!q('dAdmin').value.trim()) { CC.ui.toast('Falta quién administra', 'crit'); q('dAdmin').focus(); return; }
        CC.Store.actualizarCondominio({
          nombre: q('dNombre').value.trim(), administrador: q('dAdmin').value.trim(), direccion: q('dDir').value.trim(),
          ciudad: q('dCiudad').value.trim(), telefono: q('dTel').value.trim(), email: q('dMail').value.trim(),
          cuenta: q('dCuenta').value.trim(), logo: logo
        });
        CC.ui.cerrarModal();
        CC.ui.toast('Datos del condominio guardados', 'good');
      };
    });
}

/* ---------- 2. Cuota y recargos ---------- */
function pasoReglas() {
  var esc = CC.ui.esc, c = CC.Store.condominio();
  var tr = (c.recargoTramos || []).concat([{ dia: '', monto: '' }, { dia: '', monto: '' }]).slice(0, 2);
  var hoy = CC.per.hoy(), inicio = mesInicio();
  var meses = [-2, -1, 0, 1, 2, 3].map(function (k) { return CC.per.suma(hoy, k); });
  if (meses.indexOf(inicio) < 0) meses.push(inicio);
  CC.ui.modal('Cuota y recargos',
    '<div class="formgrid">' +
    '<label class="field"><span class="field__lab">Cuota de cada casa al mes</span>' +
    '<input class="input num" id="rCuota" type="text" inputmode="decimal" data-monto value="' + esc(c.cuotaCasa || '') + '" placeholder="1500">' +
    '<span class="field__hint">Si alguna casa paga distinto, se cambia en esa casa</span></label>' +
    '<label class="field"><span class="field__lab">Se paga a más tardar el día</span>' +
    '<input class="input num" id="rDia" type="number" min="1" max="28" value="' + esc(c.diaVencimiento || 5) + '"></label>' +
    '<label class="field"><span class="field__lab">Empiezan a cobrar con el sistema en</span><select class="input" id="rInicio">' +
    meses.sort().map(function (p) { return '<option value="' + p + '"' + (p === inicio ? ' selected' : '') + '>' + esc(CC.fmt.periodo(p)) + '</option>'; }).join('') +
    '</select><span class="field__hint">Lo de antes se pone como "lo que debía cada casa"</span></label>' +
    '</div>' +
    '<div class="recargos"><span class="field__lab">Recargo si pagan tarde</span>' +
    '<label class="check check--suave" style="margin:8px 0 10px"><input type="checkbox" id="rSin"' + (c.recargoModo === 'tramos' ? '' : ' checked') + '> No cobramos recargos</label>' +
    '<div id="rTramos">' + tr.map(function (t, i) {
      return '<div class="tramo">Si pagan desde el día <input class="input input--sm num" type="number" min="1" max="31" id="rDia' + i + '" value="' + esc(t.dia) +
        '"> el recargo es de $<input class="input input--sm num" type="number" min="0" id="rMonto' + i + '" value="' + esc(t.monto) + '"></div>';
    }).join('') +
    '<p class="field__hint">Por ejemplo: desde el día 6, $50; desde el día 18, $100. El sistema pone el recargo solo, uno por mes.</p></div></div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="rCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="rOk">Guardar</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      q('rSin').onchange = function () { q('rTramos').hidden = q('rSin').checked; };
      q('rSin').onchange();
      q('rCerrar').onclick = CC.ui.cerrarModal;
      q('rOk').onclick = function () {
        var cuota = Number(q('rCuota').value);
        if (!(cuota > 0)) { CC.ui.toast('Pon la cuota de cada casa', 'crit'); q('rCuota').focus(); return; }
        var tramos = [0, 1].map(function (i) { return { dia: Number(q('rDia' + i).value), monto: Number(q('rMonto' + i).value) }; })
          .filter(function (t) { return t.dia >= 1 && t.monto > 0; }).sort(function (a, b) { return a.dia - b.dia; });
        var sin = q('rSin').checked || !tramos.length;
        var anterior = Number(c.cuotaCasa) || 0;
        var casas = CC.Store.unidades();
        CC.Store.actualizarCondominio({
          cuotaCasa: cuota, diaVencimiento: Math.min(28, Math.max(1, Number(q('rDia').value) || 5)),
          recargoModo: sin ? 'ninguno' : 'tramos', recargoTramos: sin ? [] : tramos,
          inicio: q('rInicio').value, presupuestoMensual: cuota * casas.length
        });
        // Las casas que tenían la cuota de antes (o ninguna) se quedan con la nueva
        var cambiar = casas.filter(function (u) { return u.cuotaOverride === null || u.cuotaOverride === undefined || Number(u.cuotaOverride) === anterior; })
          .map(function (u) { return { id: u.id, cambios: { cuotaOverride: cuota } }; });
        if (cambiar.length) CC.Store.actualizarUnidades(cambiar);
        CC.Store.marcarArranque('reglas');
        CC.Model.aplicarRecargos();
        CC.ui.cerrarModal();
        CC.ui.toast('Cuota y recargos guardados', 'good');
      };
    });
}

/* ---------- 3. Las casas ---------- */
function pasoCasas() {
  if (CC.Store.unidades().length) { padron(); return; }
  var esc = CC.ui.esc, c = CC.Store.condominio();
  CC.ui.modal('Dar de alta las casas',
    '<p style="font-size:13.5px;color:var(--ink-2);margin-bottom:14px">Se crean de un jalón, con su número. Después llenas el dueño, ' +
    'el teléfono y el correo de cada una (o los subes desde Excel).</p>' +
    '<div class="formgrid">' +
    '<label class="field"><span class="field__lab">¿Cuántas casas son?</span>' +
    '<input class="input num" id="cN" type="number" min="1" max="2000" value="' + esc(c.casasPrevistas || '') + '" placeholder="105"></label>' +
    '<label class="field"><span class="field__lab">Empiezan en el número</span>' +
    '<input class="input num" id="cDesde" type="number" min="0" value="1"></label>' +
    '<label class="field"><span class="field__lab">Cuota de cada una</span>' +
    '<input class="input num" id="cCuota" type="text" inputmode="decimal" data-monto value="' + esc(c.cuotaCasa || '') + '" placeholder="1500"></label>' +
    '</div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="cCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="cOk">Crear las casas</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      q('cCerrar').onclick = CC.ui.cerrarModal;
      q('cOk').onclick = function () {
        var n = Math.round(Number(q('cN').value)), desde = Math.round(Number(q('cDesde').value) || 0);
        var cuota = Number(q('cCuota').value) || Number(c.cuotaCasa) || null;
        if (!(n > 0)) { CC.ui.toast('¿Cuántas casas son?', 'crit'); q('cN').focus(); return; }
        var lista = [];
        for (var i = 0; i < n; i++) {
          var num = String(desde + i);
          lista.push({ clave: num, calle: '', numero: num, prototipo: '', m2: '', propietario: '', inquilino: null,
            telefono: '', email: '', ocupacion: 'Propietario', cuotaOverride: cuota });
        }
        CC.Store.agregarUnidades(lista);
        if (cuota) CC.Store.actualizarCondominio({ cuotaCasa: cuota, presupuestoMensual: cuota * CC.Store.unidades().length });
        CC.ui.toast(n + ' casas creadas: ahora pon el dueño de cada una', 'good');
        padron();
      };
    });
}

/**
 * Busca los encabezados que se reconocen en los primeros renglones (a veces
 * arriba va un título); si no hay, usa el orden casa, dueño, teléfono, correo.
 */
function columnasPadron(filas) {
  // El orden importa: «Meses que debe» es la columna de meses, no la del monto
  var pistas = {
    // "No.", "Núm", "Número de casa"… pero no "Nombre"
    casa: /^(casa\b|no\.|no$|n[uú]m(\.|ero)?(\s|$)|n[uú]mero|unidad|lote|depto|#)/,
    // primero lo del arrendatario (residente), para que "Celular del residente" no se tome como el del dueño
    telInquilino: /(tel|cel|whats|m[oó]vil).*(inquilin|arrend|resident|habita)|(inquilin|arrend|resident|habita).*(tel|cel|whats|m[oó]vil)/,
    emailInquilino: /(correo|mail).*(inquilin|arrend|resident|habita)|(inquilin|arrend|resident|habita).*(correo|mail)/,
    inquilino: /inquilin|arrendatari|resident|habita|renta/,
    propietario: /propietari|due[ñn]o|nombre|cond[oó]mino/,
    telefono: /tel|cel|whats|m[oó]vil/, email: /correo|mail/,
    meses: /mes/, debe: /debe|adeudo|saldo|importe|monto|total/
  };
  function leer(fila) {
    var f0 = (fila || []).map(function (x) { return String(x).toLowerCase().trim(); });
    var cols = {};
    Object.keys(pistas).forEach(function (k) {
      for (var j = 0; j < f0.length; j++) {
        var usada = Object.keys(cols).some(function (q) { return cols[q] === j; });
        if (!usada && pistas[k].test(f0[j])) { cols[k] = j; break; }
      }
    });
    return cols;
  }
  for (var i = 0; i < Math.min(5, filas.length); i++) {
    var cols = leer(filas[i]);
    if (cols.casa !== undefined && Object.keys(cols).length > 1) return { inicio: i + 1, cols: cols };
  }
  return { inicio: 0, cols: { casa: 0, propietario: 1, telefono: 2, email: 3, debe: 1, meses: 2 } };
}

/** Lee un Excel o CSV y regresa sus renglones con la clave de la casa ya limpia. */
function leerPadron(archivo) {
  return CC.Importar.leer(archivo).then(function (filas) {
    var d = columnasPadron(filas);
    return filas.slice(d.inicio).map(function (f) {
      var o = {};
      Object.keys(d.cols).forEach(function (k) { o[k] = f[d.cols[k]] === undefined ? '' : String(f[d.cols[k]]).trim(); });
      o.casa = claveDe(o.casa);
      return o;
    }).filter(function (o) { return o.casa; });
  });
}

/** El padrón en una tabla: todas las casas para llenar de corrido. */
function padron() {
  var esc = CC.ui.esc;
  var casas = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
  CC.ui.modal('El padrón: dueño, teléfono y correo de cada casa',
    '<p style="font-size:13px;color:var(--ink-2);margin-bottom:10px">Escribe de corrido (con Tab pasas al siguiente) o sube el Excel que tengan: ' +
    'una columna con el número de casa y las demás con dueño, teléfono y correo (y, si la rentan, arrendatario, su celular y su correo).</p>' +
    '<div class="formrow" style="gap:8px;margin-bottom:10px">' +
    '<label class="btn btn--sm btn--soft" for="pArchivo">' + CC.ui.icono('reportes', 'i--sm') + ' Subir desde Excel o CSV</label>' +
    '<input type="file" id="pArchivo" accept=".xlsx,.csv,.txt" hidden>' +
    '<button type="button" class="btn btn--sm btn--ghost" id="pMas">' + CC.ui.icono('mas', 'i--sm') + ' Agregar más casas</button>' +
    '<span class="muted" id="pCuenta" style="font-size:12px;align-self:center"></span></div>' +
    '<div class="tablewrap padron"><table class="ledger"><thead><tr><th>Casa</th><th>Dueño (sale en los recibos)</th><th>Teléfono (WhatsApp)</th>' +
    '<th>Correo</th><th>Arrendatario (si la rentan)</th><th>Su celular</th><th>Su correo</th></tr></thead><tbody>' +
    casas.map(function (u) {
      return '<tr data-id="' + esc(u.id) + '"><td class="strong mono">' + esc(u.clave) + '</td>' +
        '<td><input class="input input--sm" data-c="propietario" value="' + esc(u.propietario || '') + '"></td>' +
        '<td><input class="input input--sm mono" data-c="telefono" inputmode="tel" value="' + esc(u.telefono || '') + '"></td>' +
        '<td><input class="input input--sm" data-c="email" type="email" value="' + esc(u.email || '') + '"></td>' +
        '<td><input class="input input--sm" data-c="inquilino" value="' + esc(u.inquilino || '') + '"></td>' +
        '<td><input class="input input--sm mono" data-c="telInquilino" inputmode="tel" value="' + esc(u.telInquilino || '') + '"></td>' +
        '<td><input class="input input--sm" data-c="emailInquilino" type="email" value="' + esc(u.emailInquilino || '') + '"></td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="formactions" style="margin-top:12px"><button type="button" class="btn btn--ghost" id="pCerrar">Cerrar sin guardar</button>' +
    '<button type="button" class="btn" id="pOk">Guardar el padrón</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      function contar() {
        var vacios = Array.prototype.filter.call(cuerpo.querySelectorAll('[data-c="propietario"]'), function (i) { return !i.value.trim(); }).length;
        q('pCuenta').textContent = casas.length + ' casas · ' + (vacios ? 'faltan ' + vacios + (vacios === 1 ? ' dueño' : ' dueños') : 'todas con dueño');
      }
      contar();
      cuerpo.querySelector('.padron').addEventListener('input', contar);
      q('pCerrar').onclick = CC.ui.cerrarModal;
      q('pMas').onclick = function () { CC.ui.cerrarModal(); masCasas(); };
      q('pArchivo').onchange = function () {
        var f = q('pArchivo').files && q('pArchivo').files[0];
        if (!f) return;
        leerPadron(f).then(function (filas) {
          var puestas = 0, noHay = [];
          filas.forEach(function (o) {
            var u = casas.filter(function (x) { return String(x.clave) === o.casa; })[0];
            if (!u) { noHay.push(o.casa); return; }
            var tr = cuerpo.querySelector('tr[data-id="' + u.id + '"]');
            ['propietario', 'telefono', 'email', 'inquilino', 'telInquilino', 'emailInquilino'].forEach(function (k) {
              if (o[k]) tr.querySelector('[data-c="' + k + '"]').value = o[k];
            });
            puestas++;
          });
          contar();
          CC.ui.toast(puestas + ' casas llenadas desde el archivo' + (noHay.length ? '; no existen: ' + noHay.slice(0, 5).join(', ') : '') +
            '. Revisa y guarda.', puestas ? 'good' : 'crit');
        }, function (err) { CC.ui.toast(err.message || 'No se pudo leer el archivo', 'crit'); });
      };
      q('pOk').onclick = function () {
        var lista = [];
        cuerpo.querySelectorAll('tr[data-id]').forEach(function (tr) {
          var u = CC.Store.unidad(tr.getAttribute('data-id'));
          var c = {};
          ['propietario', 'telefono', 'email', 'inquilino', 'telInquilino', 'emailInquilino'].forEach(function (k) {
            var v = tr.querySelector('[data-c="' + k + '"]').value.trim();
            if (k === 'inquilino') v = v || null;
            if ((u[k] || null) !== (v || null)) c[k] = v;
          });
          if (c.inquilino !== undefined) c.ocupacion = c.inquilino ? 'Rentada' : 'Propietario';
          if (Object.keys(c).length) lista.push({ id: u.id, cambios: c });
        });
        if (lista.length) CC.Store.actualizarUnidades(lista);
        CC.ui.cerrarModal();
        CC.ui.toast(lista.length ? 'Padrón guardado (' + lista.length + (lista.length === 1 ? ' casa' : ' casas') + ')' : 'No había cambios', 'good');
      };
    }, { ancho: true });
}

function masCasas() {
  var casas = CC.Store.unidades();
  var ultimo = casas.reduce(function (a, u) { return Math.max(a, Number(u.clave) || 0); }, 0);
  CC.ui.modal('Agregar más casas',
    '<div class="formgrid"><label class="field"><span class="field__lab">¿Cuántas más?</span>' +
    '<input class="input num" id="mN" type="number" min="1" value="1"></label>' +
    '<label class="field"><span class="field__lab">Desde el número</span><input class="input num" id="mDesde" type="number" value="' + (ultimo + 1) + '"></label></div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="mCerrar">Cerrar</button><button type="button" class="btn" id="mOk">Agregar</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      q('mCerrar').onclick = CC.ui.cerrarModal;
      q('mOk').onclick = function () {
        var n = Math.round(Number(q('mN').value)), desde = Math.round(Number(q('mDesde').value));
        var cuota = Number(CC.Store.condominio().cuotaCasa) || null;
        var existen = {}; casas.forEach(function (u) { existen[String(u.clave)] = 1; });
        var lista = [];
        for (var i = 0; i < n; i++) {
          var num = String(desde + i);
          if (existen[num]) { CC.ui.toast('La casa ' + num + ' ya existe', 'crit'); return; }
          lista.push({ clave: num, calle: '', numero: num, prototipo: '', m2: '', propietario: '', inquilino: null,
            telefono: '', email: '', ocupacion: 'Propietario', cuotaOverride: cuota });
        }
        if (!lista.length) return;
        CC.Store.agregarUnidades(lista);
        padron();
      };
    });
}

/* ---------- 4. Lo que debía cada casa ---------- */
function pasoAdeudos() {
  var esc = CC.ui.esc;
  var casas = CC.Store.unidades().slice().sort(CC.Model.ordenCasas);
  if (!casas.length) { CC.ui.toast('Primero da de alta las casas (paso 3)', 'crit'); return; }
  var inicio = mesInicio();
  var antes = {};
  CC.Store.cargos().filter(function (c) { return c.tipo === 'inicial'; }).forEach(function (c) {
    var a = antes[c.unidadId] = antes[c.unidadId] || { debe: 0, meses: 0 };
    a.debe += Number(c.monto) || 0; a.meses++;
  });
  CC.ui.modal('Lo que debía cada casa al empezar',
    '<p style="font-size:13px;color:var(--ink-2);margin-bottom:10px">El adeudo de cada casa hasta ' +
    esc(CC.fmt.periodo(CC.per.suma(inicio, -1)).toLowerCase()) + ', como lo traen del sistema anterior (cuotas y recargos juntos). ' +
    'Deja en blanco las que no deben. Si debe varios meses, pon cuántos: así el sistema sabe desde cuándo debe.</p>' +
    '<p class="field__hint" style="margin-bottom:10px">De CondoVive: en Administración → Unidades → <b>Saldos</b>, bájalo a Excel y súbelo aquí ' +
    '(toma la unidad y los "Adeudos vigentes"). Ojo: si ya registraste en este programa pagos o cuotas de esos mismos meses, se contarían dos veces.</p>' +
    '<div class="formrow" style="gap:8px;margin-bottom:10px">' +
    '<label class="btn btn--sm btn--soft" for="aArchivo">' + CC.ui.icono('reportes', 'i--sm') + ' Subir desde Excel o CSV</label>' +
    '<input type="file" id="aArchivo" accept=".xlsx,.csv,.txt" hidden>' +
    '<span class="muted" id="aTotal" style="font-size:12px;align-self:center"></span></div>' +
    '<div class="tablewrap padron"><table class="ledger"><thead><tr><th>Casa</th><th>Dueño</th><th class="r">Debe ($)</th><th class="r">Meses que debe</th></tr></thead><tbody>' +
    casas.map(function (u) {
      var a = antes[u.id];
      return '<tr data-id="' + esc(u.id) + '"><td class="strong mono">' + esc(u.clave) + '</td><td>' + esc(u.propietario || '—') + '</td>' +
        '<td class="r"><input class="input input--sm num" style="width:120px;text-align:right" type="text" inputmode="decimal" data-monto data-c="debe" value="' + (a ? a.debe.toFixed(2) : '') + '"></td>' +
        '<td class="r"><input class="input input--sm num" style="width:80px;text-align:right" type="number" min="1" max="36" data-c="meses" value="' + (a ? a.meses : '') + '" placeholder="1"></td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="formactions" style="margin-top:12px"><button type="button" class="btn btn--ghost" id="aCerrar">Cerrar sin guardar</button>' +
    '<button type="button" class="btn btn--ghost" id="aNadie">Nadie debía</button>' +
    '<button type="button" class="btn" id="aOk">Guardar los adeudos</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      function total() {
        var t = 0, n = 0;
        cuerpo.querySelectorAll('[data-c="debe"]').forEach(function (i) { var v = Number(i.value); if (v > 0) { t += v; n++; } });
        q('aTotal').textContent = n ? n + (n === 1 ? ' casa debe ' : ' casas deben ') + CC.fmt.money2(t) : 'Ninguna casa con adeudo';
      }
      total();
      cuerpo.querySelector('.padron').addEventListener('input', total);
      q('aCerrar').onclick = CC.ui.cerrarModal;
      q('aArchivo').onchange = function () {
        var f = q('aArchivo').files && q('aArchivo').files[0];
        if (!f) return;
        leerPadron(f).then(function (filas) {
          var puestas = 0;
          filas.forEach(function (o) {
            var u = casas.filter(function (x) { return String(x.clave) === o.casa; })[0];
            // en CondoVive el adeudo viene en negativo (-$1,500.00): cuenta igual
            var monto = Math.abs(CC.Importar.numero(o.debe) || 0);
            if (!u || !(monto > 0)) return;
            var tr = cuerpo.querySelector('tr[data-id="' + u.id + '"]');
            tr.querySelector('[data-c="debe"]').value = monto.toFixed(2);
            if (Number(o.meses) > 0) tr.querySelector('[data-c="meses"]').value = Math.round(Number(o.meses));
            puestas++;
          });
          total();
          CC.ui.toast(puestas + ' adeudos llenados desde el archivo. Revisa y guarda.', puestas ? 'good' : 'crit');
        }, function (err) { CC.ui.toast(err.message || 'No se pudo leer el archivo', 'crit'); });
      };
      function guardar(cargos) {
        CC.Store.ponerSaldosAnteriores(cargos);
        CC.Store.marcarArranque('adeudos');
        CC.ui.cerrarModal();
        CC.ui.toast(cargos.length ? 'Adeudos guardados' : 'Listo: ninguna casa debía', 'good');
      }
      q('aNadie').onclick = function () { guardar([]); };
      q('aOk').onclick = function () {
        var dia = CC.Store.condominio().diaVencimiento || 5;
        var cargos = [];
        cuerpo.querySelectorAll('tr[data-id]').forEach(function (tr) {
          var debe = Math.round((Number(tr.querySelector('[data-c="debe"]').value) || 0) * 100) / 100;
          if (!(debe > 0)) return;
          var m = Math.max(1, Math.min(36, Math.round(Number(tr.querySelector('[data-c="meses"]').value) || 1)));
          var parte = Math.floor(debe / m * 100) / 100;
          // del mes más viejo al más reciente; el último se queda con los centavos
          for (var k = m; k >= 1; k--) {
            var per = CC.per.suma(inicio, -k);
            cargos.push({
              unidadId: tr.getAttribute('data-id'), periodo: per, fechaVence: CC.per.vence(per, dia),
              concepto: 'Saldo anterior al sistema — ' + CC.fmt.periodo(per),
              monto: k === 1 ? Math.round((debe - parte * (m - 1)) * 100) / 100 : parte
            });
          }
        });
        guardar(cargos);
      };
    }, { ancho: true });
}

/* ---------- 5. Banco y caja chica ---------- */
function pasoSaldos() {
  var esc = CC.ui.esc;
  CC.ui.modal('Banco y caja chica: con cuánto empiezan',
    '<p style="font-size:13px;color:var(--ink-2);margin-bottom:12px">Lo que había el día que empezaron con el sistema: el saldo del ' +
    'estado de cuenta del banco y el efectivo contado de la caja chica. De ahí en adelante, el sistema suma y resta solo.</p>' +
    '<div class="formgrid">' + CC.Store.cuentas().map(function (c) {
      return '<label class="field"><span class="field__lab">' + esc(c.nombre) + '</span>' +
        '<input class="input num" type="text" inputmode="decimal" data-monto data-cuenta="' + esc(c.id) + '" value="' + esc(CC.Store.saldoBase(c.id) || '') + '" placeholder="0.00"></label>';
    }).join('') + '</div>' +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="sCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="sOk">Guardar</button></div>',
    function (cuerpo) {
      cuerpo.querySelector('#sCerrar').onclick = CC.ui.cerrarModal;
      cuerpo.querySelector('#sOk').onclick = function () {
        cuerpo.querySelectorAll('[data-cuenta]').forEach(function (inp) {
          CC.Store.actualizarCuenta(inp.getAttribute('data-cuenta'), { saldoInicial: Number(inp.value) || 0 });
        });
        CC.Store.marcarArranque('saldos');
        CC.ui.cerrarModal();
        CC.ui.toast('Saldos guardados', 'good');
      };
    });
}

/* ---------- 6. Usuarios ---------- */
function pasoUsuarios() {
  if (CC.Store.usuarios().length) { location.hash = '#/ajustes/usuarios'; return; }
  function bloque(pre, titulo, texto) {
    return '<fieldset class="bloque"><legend>' + titulo + '</legend><p class="field__hint" style="margin-bottom:10px">' + texto + '</p>' +
      '<div class="formgrid"><label class="field"><span class="field__lab">Nombre</span><input class="input" id="' + pre + 'Nom" autocomplete="off"></label>' +
      '<label class="field"><span class="field__lab">Contraseña</span><input class="input" id="' + pre + 'Cla" type="password" autocomplete="new-password"></label>' +
      '<label class="field"><span class="field__lab">Repite la contraseña</span><input class="input" id="' + pre + 'Cla2" type="password" autocomplete="new-password"></label></div></fieldset>';
  }
  CC.ui.modal('Usuarios y contraseñas',
    '<p style="font-size:13px;color:var(--ink-2);margin-bottom:12px">Que cada quien escriba su propia contraseña (mínimo 4 letras o números) y no la comparta. ' +
    'Después se pueden agregar más en Ajustes → Usuarios.</p>' +
    bloque('uA', 'Quien administra', 'Captura el día a día: pagos, egresos, avisos, casas.') +
    bloque('uC', 'Alguien del comité', 'Además revisa los egresos, cierra cada mes y da de alta a los usuarios. Nadie revisa lo que capturó él mismo.') +
    '<div class="formactions"><button type="button" class="btn btn--ghost" id="uCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="uOk">Crear los dos usuarios</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      q('uCerrar').onclick = CC.ui.cerrarModal;
      q('uOk').onclick = function () {
        var datos = [['uC', 'comite'], ['uA', 'admin']].map(function (x) {
          return { pre: x[0], rol: x[1], nombre: q(x[0] + 'Nom').value.trim(), clave: q(x[0] + 'Cla').value, clave2: q(x[0] + 'Cla2').value };
        });
        for (var i = 0; i < datos.length; i++) {
          var d = datos[i];
          if (!d.nombre) { CC.ui.toast('Falta un nombre', 'crit'); q(d.pre + 'Nom').focus(); return; }
          if (d.clave.length < 4) { CC.ui.toast('La contraseña de ' + d.nombre + ' necesita 4 letras o números cuando menos', 'crit'); q(d.pre + 'Cla').focus(); return; }
          if (d.clave !== d.clave2) { CC.ui.toast('Las contraseñas de ' + d.nombre + ' no coinciden', 'crit'); q(d.pre + 'Cla2').focus(); return; }
        }
        if (datos[0].nombre.toLowerCase() === datos[1].nombre.toLowerCase()) { CC.ui.toast('Tienen que ser dos personas distintas', 'crit'); return; }
        q('uOk').disabled = true;
        // Primero el del comité (que puede dar de alta a los demás); entra y da de alta al de administración
        var com = datos[0], adm = datos[1];
        var idC = CC.Store.nuevoId('usr'), idA = CC.Store.nuevoId('usr');
        Promise.all([CC.Sesion.cifrar(com.clave, idC), CC.Sesion.cifrar(adm.clave, idA)]).then(function (h) {
          CC.Store.agregarUsuario({ id: idC, nombre: com.nombre, rol: 'comite', clave: h[0] });
          return CC.Sesion.entrar(idC, com.clave).then(function () {
            CC.Store.agregarUsuario({ id: idA, nombre: adm.nombre, rol: 'admin', clave: h[1] });
          });
        }).then(function () {
          CC.ui.cerrarModal();
          CC.ui.toast('Usuarios creados. Desde ahora cada quien entra con su nombre y contraseña.', 'good');
          CC.Sesion.salir();
        }, function (err) { q('uOk').disabled = false; CC.ui.toast(err.message || 'No se pudieron crear', 'crit'); });
      };
    });
}

/* ---------- Subir todo: el archivo con todo el condominio (Mallorca, 21-dic) ----------
 * Fernando: "pásame el archivo, lo mando por WhatsApp, y que haya un botón Subir todo en azul".
 * Es la base de datos completa que se armó con los Excel de CondoVive (la misma de "Guardar base de
 * datos"): casas, pagos, egresos, saldos, cobranza. Llega por WhatsApp a Descargas, se escoge y listo.
 * Si ya había casas capturadas, pregunta antes, porque lo reemplaza todo.
 */
function subirTodo(archivo) {
  if (!archivo) return;
  var lector = new FileReader();
  lector.onerror = function () { CC.ui.toast('No se pudo leer el archivo', 'crit'); };
  lector.onload = function () {
    var texto = String(lector.result), datos;
    try { datos = JSON.parse(texto); } catch (e) { datos = null; }
    if (!datos || datos.version !== 1 || !Array.isArray(datos.unidades)) {
      CC.ui.toast('Ese no es el archivo de Cuota Clara: escoge el que termina en .json', 'crit');
      return;
    }
    var casas = datos.unidades.length;
    var pagos = datos.movsCV && Array.isArray(datos.movsCV.ingresos) ? datos.movsCV.ingresos.length : (datos.pagos || []).length;
    var nFac = Array.isArray(datos.facturas) ? datos.facturas.length : 0;
    var cargar = function () {
      try {
        CC.Store.importar(texto);
      } catch (err) {
        CC.ui.toast(err.message || 'No se pudo cargar el archivo', 'crit');
        return;
      }
      CC.ui.toast('Listo: se subió todo · ' + casas + ' casas, ' + pagos.toLocaleString('es-MX') + ' pagos' +
        (nFac ? ' y ' + nFac.toLocaleString('es-MX') + ' facturas' : ''), 'good');
      location.hash = '#/panel';
    };
    var hay = CC.Store.unidades().length > 0 && !CC.Store.estado().meta.semilla;
    if (!hay) { cargar(); return; }
    CC.ui.confirmar('Subir todo',
      'Ya hay ' + CC.Store.unidades().length + ' casas capturadas aquí. El archivo "' + archivo.name + '" trae ' + casas +
      ' casas y lo reemplaza todo. Si quieres conservar lo de ahora, primero usa "Guardar base de datos" en Ajustes.',
      'Reemplazar y subir todo', cargar, true);
  };
  lector.readAsText(archivo);
}

/* ---------- Traer todo de CondoVive de una vez (Mallorca, 20-dic: "me gustaría todo automático") ----------
 * Se escogen juntos todos los Excel que bajaron de CondoVive (unidades y usuarios, saldos…). Cada archivo
 * se reconoce por sus encabezados: el que trae nombres llena el padrón (dueño y arrendatario, aunque vengan
 * en renglones distintos con una columna "Tipo"); el que trae adeudos o saldo llena lo que debía cada casa.
 * Las casas que no existan se crean. Se ve el resumen antes de guardar y todo queda en la bitácora.
 */
var RE_INQ = /inquilin|arrendatari|resident|habitante|renta/;

function normalizarPerfilCV(txt) {
  var x = String(txt || '').trim().toLowerCase();
  if (!x) return '';
  if (/propietari|due[ñn]o/.test(x)) return 'Dueño';
  if (/arrendatari|inquilin/.test(x)) return 'Arrendatario';
  if (/residen/.test(x)) return 'Residente';
  return String(txt || '').trim();
}

function separarTelNombreCV(nombre, tel) {
  var nom = String(nombre || '').trim(), t = String(tel || '').trim();
  var tm = /[\s,;-]*(\+?52)?[\s-]*(\d{2,3}[\s-]?\d{3,4}[\s-]?\d{4})\s*$/.exec(nom);
  if (tm && tm[2].replace(/\D/g, '').length === 10) {
    if (!t) t = tm[2].replace(/\D/g, '');
    nom = nom.slice(0, tm.index).trim();
  }
  if (/^[\d.,\s-]*$/.test(nom)) nom = '';
  return { nombre: nom, telefono: t };
}

function analizarArchivoCV(filas) {
  var n = function (x) { return String(x === null || x === undefined ? '' : x).toLowerCase().trim(); };
  var hdr = -1, cab = [];
  for (var i = 0; i < Math.min(10, filas.length); i++) {
    var f = (filas[i] || []).map(n);
    if (f.some(function (x) { return /^(casa\b|no\.|no$|n[uú]m|unidad|lote|depto|departamento|#)/.test(x); }) && f.filter(Boolean).length > 1) { hdr = i; cab = f; break; }
  }
  if (hdr < 0) return null;
  var usadas = {};
  function col(re, no) {
    for (var j = 0; j < cab.length; j++) {
      if (usadas[j] || !cab[j]) continue;
      if (re.test(cab[j]) && !(no && no.test(cab[j]))) { usadas[j] = 1; return j; }
    }
    return -1;
  }
  var c = {};
  c.casa = col(/^(casa\b|no\.|no$|n[uú]m|unidad|lote|depto|departamento|#)/);
  c.tipo = col(/^(tipo|rol|relaci|perfil|calidad|car[aá]cter)/);
  // usuarios de CondoVive: cada casa tiene un usuario "Principal" (su contacto) y otros "Estándar".
  // Se guarda el perfil (Dueño / Residente) y también los usuarios Estándar para no perder ninguno.
  c.nivel = col(/tipo de usuario|nivel/);
  c.telInquilino = col(/(tel|cel|whats|m[oó]vil).*(inquilin|arrend|resident|habita)|(inquilin|arrend|resident|habita).*(tel|cel|whats|m[oó]vil)/);
  c.emailInquilino = col(/(correo|mail).*(inquilin|arrend|resident|habita)|(inquilin|arrend|resident|habita).*(correo|mail)/);
  // "Renta de terraza" es un concepto de cobro, no el arrendatario (padrón de saldos de CondoVive, 21-dic)
  c.inquilino = col(RE_INQ, /terraza|club|asador|sal[oó]n|alberca/);
  c.nombre = col(/propietari|due[ñn]o|nombre|cond[oó]mino|usuario|titular/);
  c.telefono = col(/tel|cel|whats|m[oó]vil/);
  c.email = col(/correo|mail/);
  c.referencia = col(/referencia/);
  c.meses = col(/meses|mes(es)? (que )?debe/);
  // el adeudo: primero la columna que dice adeudo o debe; si no, la de saldo (negativo = debe). Nunca "a favor".
  c.debe = col(/adeudo|deuda|debe|vencid|por pagar/, /favor/);
  c.saldo = c.debe < 0 ? col(/saldo|total|importe|monto/, /favor/) : -1;
  var v = function (fila, k) { return c[k] >= 0 && fila[c[k]] !== undefined ? String(fila[c[k]]).trim() : ''; };
  var regs = [];
  filas.slice(hdr + 1).forEach(function (fila) {
    var casa = claveDe(v(fila, 'casa'));
    if (!casa || /^total/i.test(casa)) return;
    var r = { casa: casa };
    var perfil = c.tipo >= 0 ? normalizarPerfilCV(v(fila, 'tipo')) : '';
    var nivel = c.nivel >= 0 ? v(fila, 'nivel') : '';
    if (c.nivel >= 0 && nivel && !/principal/i.test(nivel)) {
      var extra = separarTelNombreCV(v(fila, 'nombre'), v(fila, 'telefono'));
      var mailEx = v(fila, 'email');
      if (extra.nombre || mailEx || extra.telefono) {
        r.otrosUsuarios = [{ nombre: extra.nombre, perfil: perfil || 'Residente', tipo: nivel, email: mailEx, telefono: extra.telefono }];
        regs.push(r);
      }
      return;
    }
    var esInq = c.tipo >= 0 && (c.nivel >= 0 ? /inquilin|arrendatari/ : RE_INQ).test(v(fila, 'tipo').toLowerCase());
    if (esInq) {
      r.inquilino = v(fila, 'nombre') || v(fila, 'inquilino');
      r.telInquilino = v(fila, 'telefono') || v(fila, 'telInquilino');
      r.emailInquilino = v(fila, 'email') || v(fila, 'emailInquilino');
      if (perfil) r.perfil = perfil;
    } else {
      var sep = separarTelNombreCV(v(fila, 'nombre'), v(fila, 'telefono'));
      r.propietario = sep.nombre;
      r.telefono = sep.telefono;
      r.email = v(fila, 'email');
      if (perfil) r.perfil = perfil;
      if (v(fila, 'referencia')) r.referencia = v(fila, 'referencia');
      r.inquilino = v(fila, 'inquilino'); r.telInquilino = v(fila, 'telInquilino'); r.emailInquilino = v(fila, 'emailInquilino');
    }
    if (c.debe >= 0) {
      var d = CC.Importar.numero(v(fila, 'debe'));
      if (d) r.debe = Math.abs(d);
    } else if (c.saldo >= 0) {
      var s = CC.Importar.numero(v(fila, 'saldo'));
      if (s && s < 0) r.debe = -s;          // en CondoVive el adeudo sale en negativo
    }
    var m = Number(v(fila, 'meses'));
    if (m > 0) r.meses = Math.round(m);
    regs.push(r);
  });
  var trae = {
    nombres: c.nombre >= 0 || c.inquilino >= 0,
    adeudos: c.debe >= 0 || c.saldo >= 0
  };
  return { regs: regs, trae: trae };
}

/* ---------- El estado de resultados anual de CondoVive (Mallorca, 21-dic: "que esté todo cuadrado") ----------
 * Renglón "CONCEPTO | ENERO … DICIEMBRE | ACUMULADO"; secciones INGRESOS, GASTOS FIJOS, GASTOS VARIABLES, OTROS
 * y RESUMEN (saldo inicial y final de cada mes). Se guarda tal cual, mes por mes, y se revisa que cuadre:
 * cada concepto contra su acumulado, cada total contra la suma de sus conceptos y cada saldo final contra
 * saldo inicial + ingresos − egresos. Los nombres se emparejan con los conceptos del programa para que
 * en el reporte anual salgan en el mismo renglón que lo capturado después.
 */
function nombreDeCondoVive(nombre, conocidos) {
  var crudo = String(nombre || '').replace(/\s+/g, ' ').trim();
  var letras = function (t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\uFFFD]/g, ''); };
  // CondoVive manda las letras con acento descompuestas (�): ahí puede ir cualquier letra
  var patron = new RegExp('^' + letras(crudo).replace(/\uFFFD/g, '.?') + '$');
  for (var i = 0; i < conocidos.length; i++) if (patron.test(letras(conocidos[i]))) return conocidos[i];
  // una sola letra distinta en un nombre largo ("Karsher" / "Karcher") también es el mismo concepto
  var mio = letras(crudo);
  if (mio.length >= 12) {
    for (var j = 0; j < conocidos.length; j++) {
      var otro = letras(conocidos[j]);
      if (otro.length !== mio.length) continue;
      var dif = 0;
      for (var k = 0; k < mio.length && dif < 2; k++) if (mio[k] !== otro[k] && mio[k] !== '\uFFFD') dif++;
      if (dif < 2) return conocidos[j];
    }
  }
  var t = crudo.replace(/I\uFFFDN\b/g, 'IÓN').replace(/ER\uFFFDA\b/g, 'ERÍA').replace(/EL\uFFFDC/g, 'ELÉC').replace(/\uFFFDREA/g, 'ÁREA')
    .replace(/\uFFFD/g, '');
  t = t.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function analizarAnualCV(filas) {
  var n = function (x) { return String(x === null || x === undefined ? '' : x).trim(); };
  var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var h = -1, cols = {};
  for (var i = 0; i < Math.min(15, filas.length); i++) {
    var f = (filas[i] || []).map(function (x) { return n(x).toLowerCase(); });
    var c = {};
    f.forEach(function (x, j) { var k = MES.indexOf(x); if (k >= 0) c[k] = j; });
    if (Object.keys(c).length >= 1 && /concepto/.test(f[0] || '')) { h = i; cols = c; break; }
  }
  if (h < 0) return null;
  var anio = null;
  filas.slice(0, h).forEach(function (f) { var m = (f || []).join(' ').match(/\b(20\d\d)\b/); if (m && !anio) anio = m[1]; });
  anio = anio || CC.per.hoy().slice(0, 4);
  var conocidos = CC.Store.categorias().map(function (c) { return c.nombre; })
    .concat(['Mantenimiento', 'Recargos', 'TAG', 'Renta de terraza', 'Renta de casa club', 'Multas', 'Otros ingresos', 'Cuota extraordinaria'])
    .concat(CC.Store.ingresos().map(function (x) { return x.concepto; }).filter(Boolean));
  var SECC = { 'ingresos': 'ingresos', 'gastos fijos': 'fijos', 'gastos variables': 'variables', 'otros': 'otros', 'resumen': 'resumen' };
  var meses = {}, totales = {}, seccion = null, errores = [];
  Object.keys(cols).forEach(function (k) {
    var per = anio + '-' + String(Number(k) + 1).padStart(2, '0');
    meses[per] = { ingresos: {}, fijos: {}, variables: {}, otros: {}, inicial: null, final: null };
  });
  var val = function (f, k) { var v = CC.Importar.numero(f[cols[k]]); return v === null ? 0 : v; };
  var acum = (filas[h] || []).map(function (x) { return n(x).toLowerCase(); }).indexOf('acumulado');
  filas.slice(h + 1).forEach(function (f) {
    var nom = n(f[0]);
    if (!nom) return;
    var vacio = Object.keys(cols).every(function (k) { return n(f[cols[k]]) === ''; });
    var low = nom.toLowerCase();
    if (vacio) { if (SECC[low.replace(/\s+/g, ' ')]) seccion = SECC[low.replace(/\s+/g, ' ')]; return; }
    if (!seccion) return;
    if (seccion === 'resumen') {
      var campo = /saldo inicial/.test(low) ? 'inicial' : /saldo final/.test(low) ? 'final' : null;
      if (campo) Object.keys(cols).forEach(function (k) { meses[anio + '-' + String(Number(k) + 1).padStart(2, '0')][campo] = val(f, k); });
      return;
    }
    if (/^total/.test(low)) {
      totales[seccion] = {};
      Object.keys(cols).forEach(function (k) { totales[seccion][k] = val(f, k); });
      return;
    }
    var nombre = nombreDeCondoVive(nom, conocidos), suma = 0;
    Object.keys(cols).forEach(function (k) {
      var v = val(f, k), per = anio + '-' + String(Number(k) + 1).padStart(2, '0');
      suma += v;
      if (Math.abs(v) > 0.005) meses[per][seccion][nombre] = Math.round(((meses[per][seccion][nombre] || 0) + v) * 100) / 100;
    });
    if (acum >= 0 && n(f[acum]) !== '' && Math.abs(suma - (CC.Importar.numero(f[acum]) || 0)) > 0.02) errores.push(nombre + ': la suma de los meses no da el acumulado');
  });
  // ¿cuadra?
  var sumaDe = function (o) { return Object.keys(o).reduce(function (a, k) { return a + o[k]; }, 0); };
  var totIng = 0, totEgr = 0;
  Object.keys(cols).forEach(function (k) {
    var per = anio + '-' + String(Number(k) + 1).padStart(2, '0'), m = meses[per];
    ['ingresos', 'fijos', 'variables', 'otros'].forEach(function (sc) {
      if (totales[sc] && Math.abs(sumaDe(m[sc]) - totales[sc][k]) > 0.02) errores.push('Total de ' + sc + ' de ' + CC.fmt.periodo(per).toLowerCase() + ' no es la suma de sus conceptos');
    });
    var ti = sumaDe(m.ingresos), te = sumaDe(m.fijos) + sumaDe(m.variables) + sumaDe(m.otros);
    totIng += ti; totEgr += te;
    if (m.inicial !== null && m.final !== null && Math.abs(m.inicial + ti - te - m.final) > 0.02) errores.push('El saldo de ' + CC.fmt.periodo(per).toLowerCase() + ' no da: inicial + ingresos − egresos ≠ final');
    var sig = CC.per.suma(per, 1);
    if (meses[sig] && m.final !== null && meses[sig].inicial !== null && Math.abs(m.final - meses[sig].inicial) > 0.02) errores.push('El saldo final de ' + CC.fmt.periodo(per).toLowerCase() + ' no es el inicial del mes siguiente');
  });
  // Los meses sin nada al final del año (los que todavía no pasan) no se guardan. Los de antes sí, aunque
  // estén en ceros (Mallorca, 21-dic: "el histórico desde enero del 2025 aunque esté en ceros").
  var conAlgo = function (m) { return Object.keys(m.ingresos).length || Object.keys(m.fijos).length || Object.keys(m.variables).length || Object.keys(m.otros).length; };
  var llenos = Object.keys(meses).filter(function (per) { return conAlgo(meses[per]); }).sort();
  var ultimo = llenos.length ? llenos[llenos.length - 1] : '';
  Object.keys(meses).forEach(function (per) { if (per > ultimo || (!conAlgo(meses[per]) && meses[per].final === null)) delete meses[per]; });
  return { anio: anio, meses: meses, totalIngresos: totIng, totalEgresos: totEgr, errores: errores, fuente: 'CondoVive', traido: new Date().toISOString() };
}

/* ---------- Los demás reportes de CondoVive (Mallorca, 21-dic: "todos los archivos, para hoy") ----------
 * Morosos histórico: lo que debe cada casa, concepto por concepto → cargos (con su tipo, sin recargos nuevos).
 * Detalle de ingresos y de egresos: cada pago y cada egreso desde que usan CondoVive → para consultar en la
 * casa y en Reportes; los meses pagados por adelantado (de cuando ya usan este programa) → cargo y pago reales.
 * Ingresos por vigencia: se junta con el detalle de ingresos (vencido, vigente y adelantado de cada recibo).
 */
var MESES_CV = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function fechaCV(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  var t = String(v || '').trim().toLowerCase();
  var m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = t.match(/^(\d{1,2})[\s\/-]+([a-zé]+)\.?[\s\/-]+(\d{4})/);
  if (m && MESES_CV[m[2]]) return m[3] + '-' + String(MESES_CV[m[2]]).padStart(2, '0') + '-' + m[1].padStart(2, '0');
  m = t.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return '';
}
function limpiarCategoriaFacturaCV(raw) {
  var s = String(raw || '').replace(/\uFFFD/g, '').trim();
  if (!s) return '';
  var TOKENS = [
    ['Mantenimiento', /mantenimiento/gi],
    ['Renta de terraza', /renta\s+de\s+terraza/gi],
    ['Limpieza de terraza', /limpieza\s+de\s+terraza/gi],
    ['Corte de pasto', /corte\s+de\s+pasto/gi],
    ['Otros ingresos', /otros\s+ingresos/gi],
    ['Cuota extraordinaria', /cuota\s+extraordinaria|extraordinarias?/gi],
    ['Áreas comunes', /[aá]reas\s+comunes/gi],
    ['Casa club', /casa\s+club/gi],
    ['Recargos', /recargos?/gi],
    ['Multas', /multas?/gi],
    ['TAG', /(?:^|[^a-zA-Z])tag(?:$|[^a-zA-Z])|TAG/g]
  ];
  var hallados = [], resto = s;
  TOKENS.forEach(function (t) {
    var m;
    t[1].lastIndex = 0;
    while ((m = t[1].exec(s))) {
      hallados.push({ pos: m.index, texto: t[0] });
    }
    resto = resto.replace(t[1], ' ');
  });
  if (hallados.length) {
    hallados.sort(function (a, b) { return a.pos - b.pos; });
    var unicos = [], vistos = {};
    hallados.forEach(function (h) { if (!vistos[h.texto]) { vistos[h.texto] = 1; unicos.push(h.texto); } });
    var sobrante = resto.replace(/[\s,·/-]+/g, ' ').trim();
    if (sobrante) unicos.push(sobrante);
    return unicos.join(', ');
  }
  return s.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1, $2');
}
function limpiarEstatusFacturaCV(raw) {
  var s = String(raw || '').replace(/\uFFFD/g, '').trim();
  if (!s) return 'En espera';
  s = s.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 · $2').replace(/\s+/g, ' ').trim();
  if (/^timbrado manual\s*·\s*en espera$/i.test(s)) return 'Timbrado manual · En espera';
  return s;
}
function cuentaCV(t) { return /caja|efectivo/i.test(String(t || '')) ? 'caja' : 'banco'; }
function formaCV(t) {
  var x = String(t || '').toLowerCase();
  return /efectivo/.test(x) ? 'Efectivo' : /transfer|spei/.test(x) ? 'Transferencia' : /dep[oó]sito/.test(x) ? 'Depósito' :
    /cheque/.test(x) ? 'Cheque' : /tarjeta|card/.test(x) ? 'Tarjeta' : (t ? String(t) : '');
}
var TIPO_CV = [[/^mantenimiento$/i, 'cuota'], [/recargo/i, 'recargo'], [/^tag/i, 'tag'], [/multa/i, 'multa'],
  [/limpieza de terraza/i, 'limpiezaterraza'], [/terraza/i, 'terraza'], [/pasto/i, 'pasto'], [/extraordinari/i, 'extraordinaria'],
  [/casa club/i, 'casaclub'], [/[aá]reas comunes/i, 'areas']];
function tipoCV(categoria) {
  var c = String(categoria || '').replace(/\uFFFD/g, 'a').trim();
  for (var i = 0; i < TIPO_CV.length; i++) if (TIPO_CV[i][0].test(c)) return TIPO_CV[i][1];
  return 'otro';
}

/** Reconoce los reportes de CondoVive por su renglón de encabezados. */
function analizarReporteCV(filas) {
  var n = function (x) { return String(x === null || x === undefined ? '' : x).toLowerCase().replace(/\uFFFD/g, '').replace(/\s+/g, ' ').trim(); };
  var h = -1, cab = [];
  for (var i = 0; i < Math.min(6, filas.length); i++) {
    var f = (filas[i] || []).map(n);
    if (f.filter(Boolean).length >= 4) { h = i; cab = f; break; }
  }
  // Estado de resultados de un mes o periodo (EJERCICIO DEL …): lo mismo ya viene, mes por mes, en el anual
  var arriba = filas.slice(0, 6).map(function (f) { return (f || []).map(n).join(' '); }).join(' ');
  if (/estado de resultados/.test(arriba) && /ejercicio del/.test(arriba)) {
    return { tipo: 'resultadosMes', texto: (arriba.match(/ejercicio del[^a-z]*(al [^a-z]*)?/) || [''])[0].trim() };
  }
  if (h < 0) return null;
  var col = function (re) { for (var j = 0; j < cab.length; j++) if (re.test(cab[j])) return j; return -1; };
  var v = function (fila, j) { return j >= 0 && fila[j] !== undefined && fila[j] !== null ? String(fila[j]).trim() : ''; };
  var num = function (fila, j) { return CC.Importar.numero(v(fila, j)) || 0; };
  var cuerpo = filas.slice(h + 1);

  // Tickets (buzón): ID | Fecha | Perfil | Usuario | Unidad | Categoría | Status | Comentarios | Adjunto
  if (col(/^perfil$/) >= 0 && col(/^status$/) >= 0 && col(/^categor/) >= 0 && col(/coment/) >= 0) {
    var tId = col(/^id$/), tFe = col(/^fecha$/), tPe = col(/^perfil$/), tUs = col(/^usuario$/), tUn = col(/^unidad$/),
      tCa = col(/^categor/), tSt = col(/^status$/), tCo = col(/coment/);
    var EST = function (x) { x = x.toLowerCase(); return /resuel|cerrad|termin/.test(x) ? 'resuelto' : /pendien|proceso/.test(x) ? 'pendiente' : /cancel/.test(x) ? 'cancelado' : 'activo'; };
    var tickets = cuerpo.filter(function (f) { return v(f, tCo) || v(f, tCa); }).map(function (f) {
      return { cvId: v(f, tId), fecha: fechaCV(v(f, tFe)) || CC.per.hoyISO(), perfil: v(f, tPe), quien: v(f, tUs).replace(/\uFFFD/g, ''),
        casa: claveDe(v(f, tUn)), categoria: v(f, tCa).replace(/\uFFFD/g, ''), estado: EST(v(f, tSt)), comentario: v(f, tCo).replace(/\uFFFD/g, '') };
    });
    return { tipo: 'tickets', tickets: tickets };
  }
  // Detalle de una cuenta: FECHA | FOLIO | CONCEPTO | CATEGORÍA | TIPO DE MOVIMIENTO | INGRESO | EGRESO | SALDO | CONCILIADO
  if (cab[0] === 'fecha' && col(/^saldo$/) >= 0 && col(/conciliado/) >= 0) {
    var nomCta = String((filas[h - 1] || [])[0] || '').replace(/\uFFFD/g, '').trim() || 'Cuenta';
    var cs = col(/^saldo$/), ini = null, fin = null, movs = 0, ultima = '';
    var ctm = col(/tipo de movimiento/), cin = col(/^ingreso$/), ceg = col(/^egreso$/), traspasos = [];
    cuerpo.forEach(function (f) {
      var a = v(f, 0);
      if (/^saldo inicial/i.test(a)) { if (ini === null) ini = num(f, cs); return; }
      if (/^total/i.test(a)) { fin = num(f, cs); return; }
      if (fechaCV(a)) {
        movs++; ultima = fechaCV(a);
        // "Caja Chica > Banco": pasó dinero de una cuenta a otra (sale en los dos archivos)
        var par = ctm >= 0 ? String(v(f, ctm)).split('>') : [];
        if (par.length === 2) {
          traspasos.push({ fecha: ultima, folio: v(f, 1), concepto: v(f, 2), de: par[0].trim(), a: par[1].trim(),
            monto: Math.abs(num(f, cin) || num(f, ceg) || 0) });
        }
      }
    });
    return { tipo: 'cuenta', nombre: nomCta, inicial: ini || 0, final: fin === null ? (ini || 0) : fin, movs: movs, ultima: ultima, traspasos: traspasos };
  }
  // Cheques girados en tránsito
  if (cab[0] === 'fecha' && col(/^status$/) >= 0 && col(/proveedor/) >= 0 && col(/^monto$/) >= 0) {
    var cm = col(/^monto$/), cst = col(/^status$/);
    var cheques = cuerpo.filter(function (f) { return fechaCV(v(f, 0)) && /tr.?nsito/i.test(v(f, cst)); })
      .map(function (f) { return { fecha: fechaCV(v(f, 0)), folio: v(f, col(/^folio$/)), concepto: v(f, col(/^concepto$/)), beneficiario: v(f, col(/proveedor/)), categoria: col(/sub.?categor/) >= 0 ? v(f, col(/sub.?categor/)) : '', monto: num(f, cm) }; });
    // el reporte a veces sale repetido: un cheque por folio
    var vistos = {};
    cheques = cheques.filter(function (c) { var k = c.folio + '|' + c.monto; if (vistos[k]) return false; vistos[k] = 1; return true; });
    return { tipo: 'cheques', cheques: cheques, total: cheques.reduce(function (a, c) { return a + c.monto; }, 0) };
  }
  // Catálogo de proveedores: Empresa | Razón social | RFC | Teléfono | E-mail | Domicilio | Banco | Cuenta CLABE | Responsable
  if (cab[0] === 'empresa' && col(/rfc/) >= 0) {
    var provs = {}, campos = { razon: col(/raz/), rfc: col(/rfc/), telefono: col(/tel/), email: col(/mail/), domicilio: col(/domicilio/), banco: col(/^banco$/), clabe: col(/clabe/), responsable: col(/responsable/) };
    cuerpo.forEach(function (f) {
      var nom = v(f, 0);
      if (!nom || provs[nom]) return;
      var p = { nombre: nom };
      Object.keys(campos).forEach(function (k) { var x = v(f, campos[k]).replace(/\uFFFD/g, ''); if (x) p[k] = x; });
      provs[nom] = p;
    });
    return { tipo: 'proveedores', proveedores: Object.keys(provs).map(function (k) { return provs[k]; }) };
  }
  // Resumen de cobranza: Unidades | Enero 2026 … Diciembre 2026, una casa por renglón ("SIN CUOTA" si no hubo cargo)
  if (cab[0] === 'unidades' && /enero/.test(cab[1] || '')) {
    var anioRC = ((cab[1] || '').match(/(\d{4})/) || [])[1] || CC.per.hoy().slice(0, 4);
    var colMes = {};
    cab.forEach(function (x, j) { var k = Object.keys(MESES_CV).filter(function (m) { return m.length > 3 && x.indexOf(m) === 0; })[0]; if (k) colMes[MESES_CV[k] - 1] = j; });
    var celda = function (f, i) { var x = v(f, colMes[i]); return /sin cuota/i.test(x) || x === '' ? null : (CC.Importar.numero(x) || 0); };
    var doce = function (f) { var r = []; for (var i = 0; i < 12; i++) r.push(colMes[i] === undefined ? null : celda(f, i)); return r; };
    var casasRC = {}, cargosRC = null, morososRC = null, ingresosRC = null, numericas = 0, todas = 0;
    cuerpo.forEach(function (f) {
      var a = v(f, 0), low = a.toLowerCase();
      if (!a) return;
      if (/^cargos total/.test(low)) { cargosRC = doce(f); return; }
      if (/^cargos moros/.test(low)) { morososRC = doce(f); return; }
      if (/^ingresos total/.test(low)) { ingresosRC = doce(f); return; }
      var cl = claveDe(a);
      if (!cl) return;
      casasRC[cl] = doce(f);
      casasRC[cl].forEach(function (x) { todas++; if (x !== null) numericas++; });
    });
    var sumaIng = (ingresosRC || []).reduce(function (a, x) { return a + (x || 0); }, 0);
    return { tipo: 'cobranza', anio: anioRC, casas: casasRC, cargos: cargosRC, morosos: morososRC, ingresos: ingresosRC,
      totalIngresos: sumaIng, casiTodas: todas && numericas / todas > 0.5 };
  }
  // Facturas: Casa | Recibo | Fecha | Concepto / Identificador | Categoría | Tipo | Status de Facturación | Cantidad | DescuentoAplicado | Adminsitrador
  if (col(/status de factura/) >= 0) {
    var fCa = col(/^(casa|unidad)/), fRe = col(/recibo|folio/), fFe = col(/^fecha$/), fId = col(/concepto|identificador|uuid|^id$/),
      fCt = col(/categor/), fTi = col(/^(tipo|forma)/), fSt = col(/status de factura/), fMo = col(/cantidad|monto|total|importe/),
      fDe = col(/descuento/), fAd = col(/admin/);
    var facturas = cuerpo.filter(function (f) { return v(f, fRe) || v(f, fId) || num(f, fMo) > 0; }).map(function (f) {
      var rawCasa = v(f, fCa);
      var rawId = v(f, fId);
      var fe = fechaCV(v(f, fFe));
      var mo = num(f, fMo);
      return {
        cvId: rawId || ('fac_' + v(f, fRe) + '_' + fe + '_' + mo),
        casa: /^(n\/?a|-+)?$/i.test(rawCasa) ? '' : claveDe(rawCasa),
        recibo: v(f, fRe),
        fecha: fe,
        categoria: limpiarCategoriaFacturaCV(v(f, fCt)),
        forma: formaCV(v(f, fTi)),
        estatus: limpiarEstatusFacturaCV(v(f, fSt)),
        monto: mo,
        descuento: num(f, fDe),
        emisor: v(f, fAd).replace(/\uFFFD/g, '')
      };
    });
    return {
      tipo: 'facturas',
      facturas: facturas,
      n: facturas.length,
      total: facturas.reduce(function (a, x) { return a + x.monto; }, 0)
    };
  }
  // Morosos histórico: Fecha | Concepto | Categoría | Cargo | Recargo | Total, con un renglón "12  NOMBRE" por casa
  if (cab[0] === 'fecha' && /categor/.test(cab[2] || '') && cab[3] === 'cargo' && cab[4] === 'recargo') {
    var deudas = [], casa = null, nombre = '', total = 0;
    cuerpo.forEach(function (f) {
      var a = v(f, 0);
      if (!a) return;
      var fe = fechaCV(a);
      if (!fe) {
        if (/^total/i.test(a)) return;
        var m = a.match(/^(\S+)\s+(.*)$/);
        casa = claveDe(m ? m[1] : a); nombre = m ? m[2].trim() : '';
        return;
      }
      if (!casa) return;
      var cargo = num(f, 3), rec = num(f, 4);
      if (cargo) deudas.push({ casa: casa, nombre: nombre, fecha: fe, concepto: v(f, 1), categoria: v(f, 2).replace(/\uFFFD/g, ''), monto: cargo });
      if (rec) deudas.push({ casa: casa, nombre: nombre, fecha: fe, concepto: 'Recargo ' + v(f, 1), categoria: 'RECARGOS', monto: rec });
      total += cargo + rec;
    });
    return { tipo: 'morosos', deudas: deudas, total: Math.round(total * 100) / 100 };
  }
  // Morosos vigentes: Unidad privativa | Contacto | Cargo | Recargo | Total
  if (col(/unidad privativa/) >= 0 && col(/contacto/) >= 0) {
    var cu = col(/unidad privativa/), cc = col(/contacto/), ct = col(/^total/);
    var casas = cuerpo.filter(function (f) { return claveDe(v(f, cu)); }).map(function (f) {
      return { casa: claveDe(v(f, cu)), nombre: v(f, cc), total: num(f, ct) };
    });
    return { tipo: 'vigentes', casas: casas, total: casas.reduce(function (a, x) { return a + x.total; }, 0) };
  }
  // Detalle de ingresos: Fecha | ID | Unidad | Folio | Cuenta | Forma de pago | Concepto | Total
  if (cab[0] === 'fecha' && col(/^id$/) >= 0 && col(/^unidad$/) >= 0 && col(/^concepto$/) >= 0 && col(/^total$/) >= 0) {
    var ci = col(/^id$/), cun = col(/^unidad$/), cfo = col(/^folio$/), ccu = col(/^cuenta$/), cfp = col(/forma/), cco = col(/^concepto$/), cto = col(/^total$/), cme = col(/coment/);
    var ingresos = cuerpo.filter(function (f) { return fechaCV(v(f, 0)); }).map(function (f) {
      return { id: v(f, ci), fecha: fechaCV(v(f, 0)), casa: /^(n\/?a|-+)$/i.test(v(f, cun)) ? '' : claveDe(v(f, cun)), folio: v(f, cfo), cuenta: cuentaCV(v(f, ccu)),
        forma: formaCV(v(f, cfp)), concepto: v(f, cco), monto: num(f, cto), nota: v(f, cme) };
    });
    return { tipo: 'ingresos', ingresos: ingresos, total: ingresos.reduce(function (a, x) { return a + x.monto; }, 0) };
  }
  // Ingresos por vigencia: Fecha | ID | Recibo | Unidad | Cuenta | Vencidas | Vigentes | Anticipadas | Total
  if (cab[0] === 'fecha' && col(/vencidas/) >= 0 && col(/anticipadas/) >= 0) {
    var porId = {};
    cuerpo.forEach(function (f) {
      var id = v(f, col(/^id$/));
      if (id) porId[id] = { vencidas: num(f, col(/vencidas/)), vigentes: num(f, col(/vigentes/)), anticipadas: num(f, col(/anticipadas/)) };
    });
    return { tipo: 'vigencia', porId: porId, n: Object.keys(porId).length };
  }
  // Ingresos por concepto (lo que se generó cada mes): ya viene en el estado de resultados
  if (/fecha cuota/.test(cab[0]) && col(/unidades/) >= 0) return { tipo: 'cuotas', n: cuerpo.filter(function (f) { return fechaCV(v(f, 0)); }).length };
  // Egresos: Fecha | Fecha conversión | Folio | Concepto | Sub-categoría | Proveedor | Forma de pago | Cuenta | CLABE | Monto
  if (cab[0] === 'fecha' && col(/sub-?categor/) >= 0 && col(/proveedor/) >= 0 && col(/^monto$/) >= 0) {
    var cats = CC.Store.categorias().map(function (c) { return c.nombre; });
    var cf = col(/^folio$/), ccp = col(/^concepto$/), csc = col(/sub-?categor/), cpr = col(/proveedor/), cfm = col(/forma/), ccn = col(/^cuenta$/), cmo = col(/^monto$/);
    var egresos = cuerpo.filter(function (f) { return fechaCV(v(f, 0)); }).map(function (f) {
      return { fecha: fechaCV(v(f, 0)), folio: v(f, cf), concepto: v(f, ccp), categoria: nombreDeCondoVive(v(f, csc), cats),
        proveedor: v(f, cpr), forma: formaCV(v(f, cfm)), cuenta: cuentaCV(v(f, ccn)), monto: num(f, cmo) };
    });
    return { tipo: 'egresos', egresos: egresos, total: egresos.reduce(function (a, x) { return a + x.monto; }, 0) };
  }
  return null;
}

/** Junta dos listas de renglones de CondoVive: los que ya estaban (contando repetidos legítimos) no se vuelven a poner. */
function juntarSinRepetir(a, b) {
  var cuenta = {}, llave = function (x) { return JSON.stringify(x); };
  a.forEach(function (x) { var k = llave(x); cuenta[k] = (cuenta[k] || 0) + 1; });
  var nuevos = b.filter(function (x) { var k = llave(x); if (cuenta[k]) { cuenta[k]--; return false; } return true; });
  return a.concat(nuevos).sort(function (x, y) { return x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0; });
}

/** Un traspaso con sus llaves siempre en el mismo orden, para compararlo. */
function sinFolioT(t) { return { fecha: t.fecha, folio: String(t.folio || ''), concepto: t.concepto, de: t.de, a: t.a, monto: t.monto }; }

/** El resumen de cobranza no dice de qué concepto es: se compara lo cobrado en el año con los conceptos del estado de resultados. */
function adivinarConceptoCobranza(x, anualesLote) {
  var meses = {};
  var previo = CC.Store.historial && CC.Store.historial();
  if (previo) Object.keys(previo.meses || {}).forEach(function (per) { meses[per] = previo.meses[per]; });
  (anualesLote || []).forEach(function (h) { Object.keys(h.meses).forEach(function (per) { meses[per] = h.meses[per]; }); });
  var porConcepto = {};
  Object.keys(meses).forEach(function (per) {
    if (per.slice(0, 4) !== String(x.anio)) return;
    Object.keys(meses[per].ingresos || {}).forEach(function (k) { porConcepto[k] = (porConcepto[k] || 0) + meses[per].ingresos[k]; });
  });
  var mejor = '', dif = Infinity;
  Object.keys(porConcepto).forEach(function (k) {
    var d = Math.abs(porConcepto[k] - x.totalIngresos) / Math.max(porConcepto[k], x.totalIngresos, 1);
    if (d < dif) { dif = d; mejor = k; }
  });
  if (mejor && dif < 0.15) return mejor;
  return x.casiTodas ? 'Mantenimiento' : '';
}

/** "Mantenimiento Enero 2027 1,500 RECARGOS …" → [{ periodo: '2027-01', monto: 1500 }] (solo el mantenimiento). */
function mesesPagadosCV(concepto) {
  var re = /mantenimiento\s+([a-záéíóú]+)\s+(\d{4})\s+\$?([\d,]+(?:\.\d+)?)/gi, m, out = [];
  while ((m = re.exec(String(concepto || '')))) {
    var mes = MESES_CV[m[1].toLowerCase()];
    if (mes) out.push({ periodo: m[2] + '-' + String(mes).padStart(2, '0'), monto: CC.Importar.numero(m[3]) || 0 });
  }
  return out;
}

function traerTodoCondoVive() {
  var esc = CC.ui.esc;
  var inicio = mesInicio();
  var yaHay = CC.Store.todosLosPagos().length + CC.Store.cargos().filter(function (x) { return x.tipo !== 'inicial'; }).length;
  CC.ui.modal('Traer todo de CondoVive',
    '<p style="font-size:13.5px;color:var(--ink-2);margin-bottom:8px">En CondoVive bajen en Excel <b>Unidades y usuarios</b>, <b>Saldos</b> ' +
    'y el <b>Estado de resultados anual</b>. Aquí escojan <b>todos los archivos juntos</b>: el programa reconoce cada uno, crea las casas que falten, ' +
    'pone dueños, arrendatarios, teléfonos, correos y lo que debía cada casa hasta ' + esc(CC.fmt.periodo(CC.per.suma(inicio, -1)).toLowerCase()) +
    ', y guarda los meses del año que llevaron en CondoVive para que el reporte anual salga completo.</p>' +
    (yaHay ? '<p class="field__hint" style="color:var(--crit);margin-bottom:8px">Ojo: ya hay ' + yaHay + ' pagos o cargos capturados. Si son de los mismos meses que traen los saldos de CondoVive, se contarían dos veces.</p>' : '') +
    '<div class="formrow" style="gap:8px;margin-bottom:10px">' +
    '<label class="btn" for="tvArchivos">' + CC.ui.icono('reportes', 'i--sm') + ' Escoger los archivos de CondoVive</label>' +
    '<input type="file" id="tvArchivos" accept=".xlsx,.xls,.csv,.txt,.htm,.html" multiple hidden>' +
    '<button type="button" class="btn btn--ghost" id="tvQuitar" hidden>Quitar todos y empezar de nuevo</button>' +
    '<span class="field__hint" style="align-self:center">Se pueden agregar más en varias veces.</span></div>' +
    '<div id="tvResumen"></div>' +
    '<fieldset class="bloque" style="margin-top:12px"><legend>Banco y caja al empezar</legend>' +
    '<p class="field__hint" style="margin-bottom:8px">Lo que había al cierre de ' + esc(CC.fmt.periodo(CC.per.suma(inicio, -1)).toLowerCase()) + ' (estado de cuenta del banco y efectivo contado). Déjalo en blanco si no lo tienes a la mano.</p>' +
    '<div class="formgrid">' + CC.Store.cuentas().map(function (c) {
      return '<label class="field"><span class="field__lab">' + esc(c.nombre) + '</span>' +
        '<input class="input num" type="text" inputmode="decimal" data-monto data-cuenta="' + esc(c.id) + '" value="' + esc(CC.Store.saldoBase(c.id) || '') + '" placeholder="0.00"></label>';
    }).join('') + '</div></fieldset>' +
    '<div class="formactions" style="margin-top:12px"><button type="button" class="btn btn--ghost" id="tvCerrar">Cerrar</button>' +
    '<button type="button" class="btn" id="tvOk" disabled>Cargar todo</button></div>',
    function (cuerpo) {
      var q = function (id) { return cuerpo.querySelector('#' + id); };
      var porCasa = {}, hayAdeudos = false, historial = [], reportes = {}, cuentasCV = [], cobranzasCV = [], elegidos = [];
      q('tvQuitar').onclick = function () {
        elegidos = []; porCasa = {}; hayAdeudos = false; historial = []; reportes = {}; cuentasCV = []; cobranzasCV = [];
        q('tvResumen').innerHTML = ''; q('tvOk').disabled = true; q('tvQuitar').hidden = true;
      };
      q('tvCerrar').onclick = CC.ui.cerrarModal;
      q('tvArchivos').onchange = function () {
        // se pueden ir agregando en varias tandas (de distintas carpetas): se juntan con los que ya estaban
        var nuevos = Array.prototype.slice.call(q('tvArchivos').files || []);
        if (!nuevos.length) return;
        nuevos.forEach(function (f) {
          elegidos = elegidos.filter(function (x) { return x.name !== f.name; });
          elegidos.push(f);
        });
        q('tvArchivos').value = '';
        var archivos = elegidos.slice();
        q('tvQuitar').hidden = false;
        porCasa = {}; hayAdeudos = false; historial = []; reportes = {}; cuentasCV = []; cobranzasCV = [];
        Promise.all(archivos.map(function (f) {
          return CC.Importar.leer(f).then(function (filas) {
            var an = analizarAnualCV(filas);
            if (an) return { f: f, anual: an };
            var rep = analizarReporteCV(filas);
            return rep ? { f: f, rep: rep } : { f: f, a: analizarArchivoCV(filas) };
          },
            function (e) { return { f: f, error: e.message || 'No se pudo leer' }; });
        })).then(function (res) {
          var anualesLote = res.filter(function (r) { return r.anual; }).map(function (r) { return r.anual; });
          var lineas = res.map(function (r) {
            if (r.error) return '<li><b>' + esc(r.f.name) + '</b>: <span style="color:var(--crit)">' + esc(r.error) + '</span></li>';
            if (r.rep) {
              var x = r.rep, d = '';
              if (x.tipo === 'cuenta') {
                cuentasCV.push(x);
              } else if (x.tipo === 'cobranza') {
                x.archivo = r.f.name;
                x.concepto = adivinarConceptoCobranza(x, anualesLote);
                cobranzasCV.push(x);
              } else {
                var ya = reportes[x.tipo];
                if (ya && (x.tipo === 'ingresos' || x.tipo === 'egresos' || x.tipo === 'facturas')) {
                  // dos detalles (p. ej. el del mes y el de todo): se juntan sin repetir renglones
                  var lista = juntarSinRepetir(ya[x.tipo], x[x.tipo]);
                  var antes = ya[x.tipo].length;
                  reportes[x.tipo] = Object.assign({}, x);
                  reportes[x.tipo][x.tipo] = lista;
                  reportes[x.tipo].n = lista.length;
                  reportes[x.tipo].total = lista.reduce(function (a, y) { return a + y.monto; }, 0);
                  d = ' <span class="muted">(se junta con el otro: ' + (lista.length - antes ? (lista.length - antes) + ' renglones nuevos' : 'ya venía todo') + ')</span>';
                } else if (ya && x.tipo === 'vigencia') {
                  reportes.vigencia = Object.assign({}, x, { porId: Object.assign({}, ya.porId, x.porId) });
                  reportes.vigencia.n = Object.keys(reportes.vigencia.porId).length;
                } else {
                  if (ya) d = ' <span class="muted">(otro igual; se usa este)</span>';
                  reportes[x.tipo] = x;
                }
              }
              var M = function (n) { return esc(CC.fmt.money2(n)); };
              var txt = x.tipo === 'tickets' ? 'quejas y reportes (tickets): ' + x.tickets.length + ' · ' + x.tickets.filter(function (y) { return y.estado !== 'resuelto'; }).length + ' sin resolver (se pasan al buzón)'
                : x.tipo === 'resultadosMes' ? 'estado de resultados ' + esc(x.texto) + ' (no hace falta: ya viene mes por mes en el anual)'
                : x.tipo === 'morosos' ? 'morosos histórico: ' + x.deudas.length + ' adeudos de ' + Object.keys(x.deudas.reduce(function (a, y) { a[y.casa] = 1; return a; }, {})).length + ' casas · <b>' + M(x.total) + '</b>'
                : x.tipo === 'vigentes' ? 'morosos vigentes: ' + x.casas.length + ' casas · ' + M(x.total) + ' (se usan los nombres; los adeudos salen del histórico)'
                : x.tipo === 'ingresos' ? 'detalle de ingresos: ' + x.ingresos.length + ' pagos · ' + M(x.total) +
                  (x.ingresos.length ? ' · del ' + esc(CC.fmt.fechaCorta(x.ingresos[0].fecha)) + ' al ' + esc(CC.fmt.fechaCorta(x.ingresos[x.ingresos.length - 1].fecha)) : '')
                : x.tipo === 'vigencia' ? 'ingresos por vigencia: ' + x.n + ' recibos (se juntan con el detalle de ingresos)'
                : x.tipo === 'cuotas' ? 'ingresos por concepto: ' + x.n + ' renglones (no hace falta: ya viene en el estado de resultados)'
                : x.tipo === 'cobranza' ? 'resumen de cobranza ' + esc(x.anio) + ': ' + Object.keys(x.casas).length + ' casas · cobrado ' + M(x.totalIngresos) +
                  ' · ¿de qué concepto? <select class="input input--sm" style="width:auto;display:inline-block" data-cobarchivo="' + esc(r.f.name) + '">' +
                  ['', 'Mantenimiento', 'Recargos', 'TAG', 'Multas', 'Renta de terraza', 'Limpieza de terraza', 'Corte de pasto', 'Cuota extraordinaria', 'Áreas comunes', 'Renta de casa club']
                    .concat(x.concepto && ['Mantenimiento', 'Recargos', 'TAG', 'Multas', 'Renta de terraza', 'Limpieza de terraza', 'Corte de pasto', 'Cuota extraordinaria', 'Áreas comunes', 'Renta de casa club'].indexOf(x.concepto) < 0 ? [x.concepto] : [])
                    .map(function (o) { return '<option value="' + esc(o) + '"' + (o === x.concepto ? ' selected' : '') + '>' + esc(o || 'Escoger…') + '</option>'; }).join('') + '</select>' +
                  (x.concepto ? '' : ' <span style="color:var(--crit)">el archivo no lo dice: escójanlo</span>')
                : x.tipo === 'cuenta' ? 'cuenta <b>' + esc(x.nombre) + '</b>: ' + x.movs + ' movimientos · saldo en CondoVive ' +
                  (x.final < 0 ? '<span style="color:var(--crit)">' + M(x.final) + '</span>' : M(x.final)) + (x.ultima ? ' al ' + esc(CC.fmt.fechaCorta(x.ultima)) : '')
                : x.tipo === 'cheques' ? 'cheques en tránsito: ' + x.cheques.length + ' por ' + M(x.total) + ' (girados y todavía no cobrados en el banco)'
                : x.tipo === 'proveedores' ? 'catálogo de proveedores: ' + x.proveedores.length + ' con su RFC'
                : x.tipo === 'facturas' ? 'facturas: ' + x.n + ' registros · ' + M(x.total) + ' (se ven en cada casa, pestaña Facturas)'
                : 'egresos: ' + x.egresos.length + ' egresos · ' + M(x.total) +
                  (x.egresos.length ? ' · del ' + esc(CC.fmt.fechaCorta(x.egresos[0].fecha)) + ' al ' + esc(CC.fmt.fechaCorta(x.egresos[x.egresos.length - 1].fecha)) : '');
              if (x.tipo === 'morosos') hayAdeudos = true;
              return '<li><b>' + esc(r.f.name) + '</b>: ' + txt + d + '</li>';
            }
            if (r.anual) {
              historial.push(r.anual);
              var nm = Object.keys(r.anual.meses).sort();
              return '<li><b>' + esc(r.f.name) + '</b>: estado de resultados ' + esc(r.anual.anio) + ', ' + nm.length + ' meses' +
                (nm.length ? ' (' + esc(CC.fmt.periodo(nm[0]).toLowerCase()) + ' a ' + esc(CC.fmt.periodo(nm[nm.length - 1]).toLowerCase()) + ')' : '') +
                ' · ingresos ' + esc(CC.fmt.money2(r.anual.totalIngresos)) + ' · egresos ' + esc(CC.fmt.money2(r.anual.totalEgresos)) + ' · ' +
                (r.anual.errores.length ? '<span style="color:var(--crit)">no cuadra: ' + esc(r.anual.errores.slice(0, 3).join('; ')) + '</span>'
                  : '<span style="color:var(--good)">cuadra al centavo</span>') + '</li>';
            }
            if (!r.a || !r.a.regs.length) return '<li><b>' + esc(r.f.name) + '</b>: <span style="color:var(--crit)">no se encontró la columna de la casa o unidad</span></li>';
            var que = [];
            if (r.a.trae.nombres) que.push('dueños y arrendatarios');
            if (r.a.trae.adeudos) { que.push('adeudos'); hayAdeudos = true; }
            r.a.regs.forEach(function (x) {
              var t = porCasa[x.casa] = porCasa[x.casa] || {};
              Object.keys(x).forEach(function (k) {
                if (k === 'debe') t.debe = Math.max(t.debe || 0, x.debe);
                else if (k === 'meses') t.meses = Math.max(t.meses || 0, x.meses);
                else if (k === 'otrosUsuarios' && Array.isArray(x.otrosUsuarios)) {
                  t.otrosUsuarios = t.otrosUsuarios || [];
                  x.otrosUsuarios.forEach(function (ou) {
                    var llave = (ou.nombre || '').toLowerCase() + '|' + (ou.email || '').toLowerCase() + '|' + (ou.perfil || '').toLowerCase();
                    if (!t.otrosUsuarios.some(function (y) { return ((y.nombre || '').toLowerCase() + '|' + (y.email || '').toLowerCase() + '|' + (y.perfil || '').toLowerCase()) === llave; })) {
                      t.otrosUsuarios.push(ou);
                    }
                  });
                }
                else if (x[k] && !t[k]) t[k] = x[k];
              });
            });
            return '<li><b>' + esc(r.f.name) + '</b>: ' + r.a.regs.length + ' renglones · ' + (que.join(' y ') || 'sin datos que se reconozcan') + '</li>';
          });
          // lo de los reportes de CondoVive: las casas que aparecen, sus nombres y lo que deben
          var casaDe = function (k) { return (porCasa[k] = porCasa[k] || {}); };
          if (reportes.ingresos) reportes.ingresos.ingresos.forEach(function (x) { if (x.casa) casaDe(x.casa); });
          if (reportes.facturas) reportes.facturas.facturas.forEach(function (x) { if (x.casa) casaDe(x.casa); });
          if (reportes.vigentes) reportes.vigentes.casas.forEach(function (x) { if (x.nombre && !casaDe(x.casa).propietario) porCasa[x.casa].propietario = x.nombre; });
          if (reportes.morosos) {
            Object.keys(porCasa).forEach(function (k) { delete porCasa[k].debe; });
            reportes.morosos.deudas.forEach(function (x) {
              var t = casaDe(x.casa);
              if (x.nombre && !t.propietario) t.propietario = x.nombre;
              t.debe = Math.round(((t.debe || 0) + x.monto) * 100) / 100;
            });
          }
          var claves = Object.keys(porCasa);
          var existen = {}; CC.Store.unidades().forEach(function (u) { existen[String(u.clave)] = 1; });
          var nuevas = claves.filter(function (k) { return !existen[k]; }).length;
          var conDueno = claves.filter(function (k) { return porCasa[k].propietario; }).length;
          var rentadas = claves.filter(function (k) { return porCasa[k].inquilino; }).length;
          var deben = claves.filter(function (k) { return porCasa[k].debe > 0; });
          var total = deben.reduce(function (a, k) { return a + porCasa[k].debe; }, 0);
          var orden = claves.slice().sort(function (a, b) { return (Number(a) - Number(b)) || (a < b ? -1 : a > b ? 1 : 0); });
          q('tvResumen').innerHTML = '<ul style="font-size:13px;margin:0 0 8px 18px">' + lineas.join('') + '</ul>' +
            (claves.length ? '<div class="stats" style="margin:8px 0"><p style="font-size:13.5px"><b>' + claves.length + ' casas</b>' +
              (nuevas ? ' (' + nuevas + ' nuevas)' : '') + ' · ' + conDueno + ' con dueño · ' + rentadas + ' rentadas' +
              (hayAdeudos ? ' · <b>' + deben.length + ' deben ' + esc(CC.fmt.money2(total)) + '</b>' : '') + '</p></div>' +
              '<div class="tablewrap padron" style="max-height:240px"><table class="ledger"><thead><tr><th>Casa</th><th>Usuario</th><th>Teléfono</th><th>Perfil</th><th class="r">Debe</th></tr></thead><tbody>' +
              orden.slice(0, 200).map(function (k) {
                var t = porCasa[k];
                var perf = t.perfil || (t.inquilino ? 'Arrendatario' : '');
                return '<tr><td class="mono strong">' + esc(k) + '</td><td>' + esc(t.propietario || '—') + '</td><td class="mono">' + esc(t.telefono || '') + '</td>' +
                  '<td>' + esc(perf || (t.inquilino || '')) + (t.otrosUsuarios && t.otrosUsuarios.length ? ' <small class="muted">+' + t.otrosUsuarios.length + '</small>' : '') + '</td><td class="r num">' + (t.debe ? esc(CC.fmt.money2(t.debe)) : '') + '</td></tr>';
              }).join('') + '</tbody></table></div>' : '');
          // ¿los años enlazan? El saldo final de diciembre de un año es el inicial de enero del siguiente
          var porMes = {};
          var previo = CC.Store.historial && CC.Store.historial();
          if (previo) Object.keys(previo.meses || {}).forEach(function (per) { porMes[per] = previo.meses[per]; });
          historial.forEach(function (h) { Object.keys(h.meses).forEach(function (per) { porMes[per] = h.meses[per]; }); });
          var enlaces = historial.map(function (h) {
            var dic = porMes[(Number(h.anio) - 1) + '-12'], ene = porMes[h.anio + '-01'];
            if (!dic || !ene || dic.final === null || ene.inicial === null) return '';
            var d = ene.inicial - dic.final;
            return Math.abs(d) < 0.02
              ? '<li><span style="color:var(--good)">' + (Number(h.anio) - 1) + ' y ' + h.anio + ' enlazan: diciembre cerró con ' + esc(CC.fmt.money2(dic.final)) + ' y enero empezó con lo mismo</span></li>'
              : '<li><span style="color:var(--crit)">' + (Number(h.anio) - 1) + ' y ' + h.anio + ' no enlazan: diciembre cerró con ' + esc(CC.fmt.money2(dic.final)) + ' y enero empezó con ' + esc(CC.fmt.money2(ene.inicial)) + '</span></li>';
          }).filter(Boolean);
          if (enlaces.length) q('tvResumen').insertAdjacentHTML('afterbegin', '<ul style="font-size:13px;margin:0 0 8px 18px">' + enlaces.join('') + '</ul>');
          if (reportes.ingresos || reportes.egresos) {
            var ad = reportes.ingresos ? reportes.ingresos.ingresos.reduce(function (a, x) {
              return a + mesesPagadosCV(x.concepto).filter(function (m) { return m.periodo >= inicio; }).length; }, 0) : 0;
            q('tvResumen').insertAdjacentHTML('beforeend', '<p class="field__hint" style="margin-top:6px">Los pagos y egresos de CondoVive quedan para consultar ' +
              '(en cada casa, pestaña Pagos, y en Reportes → Ingresos y Egresos); no mueven el saldo del banco, que empieza con lo de ' +
              esc(CC.fmt.periodo(CC.per.suma(inicio, -1)).toLowerCase()) + '.' + (ad ? ' ' + ad + ' meses de ' + esc(CC.fmt.periodo(inicio).toLowerCase()) +
              ' en adelante ya pagados por adelantado quedan como pagados.' : '') + '</p>');
          }
          if (cuentasCV.length) {
            var grid = cuerpo.querySelector('[data-cuenta]').closest('.formgrid');
            grid.querySelectorAll('[data-nueva]').forEach(function (x) { x.closest('label').remove(); });
            var sumaCV = 0;
            cuentasCV.forEach(function (c) {
              sumaCV += c.final;
              var id = /caja/i.test(c.nombre) ? 'caja' : /^banco/i.test(c.nombre) ? 'banco' : null;
              var inp = id ? grid.querySelector('[data-cuenta="' + id + '"]') : null;
              if (!inp) {
                var ya = CC.Store.cuentas().filter(function (k) { return k.nombre.toLowerCase() === c.nombre.toLowerCase(); })[0];
                inp = ya ? grid.querySelector('[data-cuenta="' + ya.id + '"]') : null;
              }
              if (!inp) {
                grid.insertAdjacentHTML('beforeend', '<label class="field"><span class="field__lab">' + esc(c.nombre) + ' <small class="muted">(cuenta nueva)</small></span>' +
                  '<input class="input num" type="text" inputmode="decimal" data-monto data-nueva="' + esc(c.nombre) + '"></label>');
                inp = grid.querySelector('[data-nueva="' + c.nombre.replace(/"/g, '') + '"]');
              }
              if (inp) inp.value = (Math.round(c.final * 100) / 100).toFixed(2);
            });
            var negativas = cuentasCV.filter(function (c) { return c.final < 0; });
            var cheq = reportes.cheques ? reportes.cheques.total : 0;
            q('tvResumen').insertAdjacentHTML('beforeend', '<p class="field__hint" style="margin-top:6px">Los saldos de abajo ya se llenaron con lo que dice CondoVive ' +
              '(entre todas: <b>' + esc(CC.fmt.money2(sumaCV)) + '</b>).' +
              (negativas.length ? ' <span style="color:var(--crit)">Ojo: en CondoVive ' + negativas.map(function (c) { return esc(c.nombre); }).join(' y ') +
                ' sale en negativo; el total sí está bien, pero el efectivo que se depositó al banco no se pasó de una cuenta a otra. ' +
                'Escriban en cada cuenta lo que dice su estado de cuenta y lo que contaron en la caja; el reporte anual les dice si el total cuadra.</span>' : '') +
              (cheq ? ' Hay ' + esc(CC.fmt.money2(cheq)) + ' en cheques sin cobrar: el estado de cuenta del banco va a traer ese dinero de más.' : '') + '</p>');
          }
          q('tvOk').disabled = !claves.length && !historial.length && !Object.keys(reportes).length && !cuentasCV.length && !cobranzasCV.length;
        });
      };
      q('tvOk').onclick = function () {
        var claves = Object.keys(porCasa);
        if (!claves.length && !historial.length && !Object.keys(reportes).length && !cuentasCV.length && !cobranzasCV.length) return;
        if (reportes.proveedores) CC.Store.ponerProveedores(reportes.proveedores.proveedores);
        if (cobranzasCV.length) {
          var conConcepto = cobranzasCV.map(function (x) {
            var sel = cuerpo.querySelector('[data-cobarchivo="' + x.archivo.replace(/"/g, '\\"') + '"]');
            return Object.assign({}, x, { concepto: sel ? sel.value : x.concepto });
          }).filter(function (x) { return x.concepto; });
          if (conConcepto.length) CC.Store.ponerCobranzaCondoVive(conConcepto);
        }
        historial.forEach(function (h) { CC.Store.ponerHistorial(h); });
        var cuota = Number(CC.Store.condominio().cuotaCasa) || null;
        var existen = {}; CC.Store.unidades().forEach(function (u) { existen[String(u.clave)] = u; });
        var nuevas = claves.filter(function (k) { return !existen[k]; }).map(function (k) {
          return { clave: k, calle: '', numero: /^\d+$/.test(k) ? Number(k) : null, prototipo: '', m2: '', propietario: '', inquilino: null,
            telefono: '', email: '', ocupacion: 'Propietario', cuotaOverride: cuota };
        });
        if (nuevas.length) CC.Store.agregarUnidades(nuevas);
        var porClave = {}; CC.Store.unidades().forEach(function (u) { porClave[String(u.clave)] = u; });
        var cambios = [];
        claves.forEach(function (k) {
          var u = porClave[k], t = porCasa[k], c = {};
          if (!u) return;
          ['propietario', 'telefono', 'email', 'inquilino', 'telInquilino', 'emailInquilino', 'perfil', 'referencia'].forEach(function (f) {
            if (t[f] && t[f] !== u[f]) c[f] = t[f];
          });
          if (t.otrosUsuarios && t.otrosUsuarios.length && JSON.stringify(t.otrosUsuarios) !== JSON.stringify(u.otrosUsuarios || [])) {
            c.otrosUsuarios = t.otrosUsuarios;
          }
          if (c.inquilino) c.ocupacion = 'Rentada';
          if (Object.keys(c).length) cambios.push({ id: u.id, cambios: c });
        });
        if (cambios.length) CC.Store.actualizarUnidades(cambios);
        if (reportes.facturas && reportes.facturas.facturas.length) {
          CC.Store.ponerFacturasCondoVive(reportes.facturas.facturas.map(function (fx) {
            var u = fx.casa ? porClave[fx.casa] : null;
            return Object.assign({}, fx, { unidadId: u ? u.id : null });
          }));
        }
        var dia = CC.Store.condominio().diaVencimiento || 5;
        if (reportes.morosos) {
          var deudas = reportes.morosos.deudas.map(function (x) {
            var u = porClave[x.casa], tipo = tipoCV(x.categoria);
            if (!u) return null;
            return { unidadId: u.id, periodo: x.fecha.slice(0, 7), tipo: tipo, fechaVence: x.fecha, monto: x.monto,
              concepto: tipo === 'cuota' ? 'Mantenimiento ' + x.concepto : x.concepto };
          }).filter(Boolean);
          CC.Store.ponerAdeudosCondoVive(deudas);
          CC.Store.marcarArranque('adeudos');
        }
        if (reportes.cheques) {
          CC.Store.ponerChequesCondoVive(reportes.cheques.cheques.map(function (c) {
            return { fecha: c.fecha, numero: String(c.folio || ''), concepto: c.concepto, beneficiario: c.beneficiario || '', categoria: c.categoria, monto: c.monto, cuenta: 'banco' };
          }));
        }
        if (reportes.ingresos || reportes.egresos) {
          var ings = reportes.ingresos ? reportes.ingresos.ingresos : [];
          if (reportes.vigencia) ings.forEach(function (x) { var vg = reportes.vigencia.porId[x.id]; if (vg) Object.assign(x, vg); });
          CC.Store.ponerMovimientosCondoVive({ ingresos: ings, egresos: reportes.egresos ? reportes.egresos.egresos : [] });
          // los meses de cuando ya usan este programa que pagaron por adelantado en CondoVive
          var tiene = {};
          CC.Store.cargos().forEach(function (c) { if (c.tipo === 'cuota') tiene[c.unidadId + '|' + c.periodo] = 1; });
          // un pago por recibo de CondoVive (con los meses que cubre) y el cargo de cada mes
          var adelantos = [];
          ings.forEach(function (x) {
            var u = porClave[x.casa];
            if (!u) return;
            var meses = mesesPagadosCV(x.concepto).filter(function (m) { return m.periodo >= inicio; });
            if (!meses.length) return;
            var cargos = [];
            meses.forEach(function (m) {
              var k = u.id + '|' + m.periodo;
              if (!tiene[k]) cargos.push({ unidadId: u.id, periodo: m.periodo, tipo: 'cuota', concepto: 'Cuota de mantenimiento ' + CC.fmt.periodo(m.periodo),
                monto: CC.Model.cuota(u), fechaVence: CC.per.vence(m.periodo, dia) });
              tiene[k] = 1;
            });
            adelantos.push({ cargos: cargos,
              pago: { unidadId: u.id, fecha: x.fecha, monto: meses.reduce(function (a, m) { return a + m.monto; }, 0), metodo: x.forma, cuenta: x.cuenta,
                periodo: meses[0].periodo, referencia: 'CondoVive ' + x.folio, folioCV: x.folio, enCondoVive: true,
                nota: 'Pagado por adelantado en CondoVive: ' + meses.map(function (m) { return CC.fmt.periodo(m.periodo).toLowerCase(); }).join(', ') } });
          });
          if (adelantos.length) CC.Store.ponerAdelantosCondoVive(adelantos);
        }
        if (hayAdeudos && !reportes.morosos) {
          var cargos = [];
          claves.forEach(function (k) {
            var t = porCasa[k], u = porClave[k];
            if (!u || !(t.debe > 0)) return;
            var debe = Math.round(t.debe * 100) / 100;
            var m = Math.max(1, Math.min(36, t.meses || 1));
            var parte = Math.floor(debe / m * 100) / 100;
            for (var j = m; j >= 1; j--) {
              var per = CC.per.suma(inicio, -j);
              cargos.push({ unidadId: u.id, periodo: per, fechaVence: CC.per.vence(per, dia),
                concepto: 'Saldo anterior (CondoVive) — ' + CC.fmt.periodo(per),
                monto: j === 1 ? Math.round((debe - parte * (m - 1)) * 100) / 100 : parte });
            }
          });
          CC.Store.ponerSaldosAnteriores(cargos);
          CC.Store.marcarArranque('adeudos');
        }
        // los tickets van ya con las casas dadas de alta
        if (reportes.tickets && reportes.tickets.tickets.length) {
          var porClave = {};
          CC.Store.unidades().forEach(function (u) { porClave[u.clave] = u.id; });
          CC.Store.ponerTicketsCondoVive(reportes.tickets.tickets.map(function (x) {
            var y = Object.assign({}, x, { unidadId: porClave[x.casa] || null, origen: 'condovive' });
            delete y.casa;
            return y;
          }));
        }
        var saldos = 0;
        cuerpo.querySelectorAll('[data-cuenta]').forEach(function (inp) {
          if (inp.value.trim() === '') return;
          CC.Store.actualizarCuenta(inp.getAttribute('data-cuenta'), { saldoInicial: CC.Importar.numero(inp.value) || 0 });
          saldos++;
        });
        cuerpo.querySelectorAll('[data-nueva]').forEach(function (inp) {
          if (inp.value.trim() === '') return;
          CC.Store.agregarCuenta(inp.getAttribute('data-nueva'), CC.Importar.numero(inp.value) || 0);
          saldos++;
        });
        if (cuentasCV.length) {
          var idCta = function (nom) {
            if (/caja/i.test(nom)) return 'caja';
            if (/^banco/i.test(nom)) return 'banco';
            var k = CC.Store.cuentas().filter(function (c) { return c.nombre.toLowerCase() === String(nom).toLowerCase(); })[0];
            return k ? k.id : null;
          };
          // los que ya estaban se conservan, por si suben un archivo a la vez
          var yaMV = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
          var apertura = {}, trasp = ((yaMV && yaMV.traspasos) || []).slice();
          cuentasCV.forEach(function (c) {
            var id = idCta(c.nombre);
            if (id) apertura[id] = { inicial: Number(c.inicial) || 0 };
            var delArchivo = c.traspasos.map(function (t) { return Object.assign({}, t, { de: idCta(t.de) || t.de, a: idCta(t.a) || t.a }); });
            // el mismo traspaso viene en el archivo de cada cuenta: se queda una vez
            trasp = trasp.concat(juntarSinRepetir(trasp.map(sinFolioT), delArchivo.map(sinFolioT)).slice(trasp.length));
          });
          CC.Store.ponerCuentasCondoVive({ traspasos: trasp.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), saldos: apertura });
        }
        if (saldos) CC.Store.marcarArranque('saldos');
        CC.ui.cerrarModal();
        CC.ui.toast('Listo: ' + [historial.length ? 'el estado de resultados ' + historial.map(function (h) { return h.anio; }).sort().join(' y ') + ' de CondoVive' : '', claves.length ? claves.length + ' casas' + (nuevas.length ? ' (' + nuevas.length + ' nuevas)' : '') : ''].filter(Boolean).join(', ') +
          (hayAdeudos ? ', adeudos puestos' : '') + (saldos ? ', banco y caja' : '') + '. Revisa que cuadre con CondoVive.', 'good');
        if (CC.redibujar) CC.redibujar();
      };
    }, { ancho: true });
}

CC.vistas.inicio = {
  titulo: 'Primeros pasos',
  sub: function () {
    var n = CC.vistas.inicio.pendientes();
    return n ? 'Dar de alta el condominio · ' + (n === 1 ? 'falta 1 paso' : 'faltan ' + n + ' pasos') : 'Todo listo para trabajar';
  },
  acciones: function () { return []; },
  /** Cuántos pasos faltan. Con los datos de ejemplo del demo no hay nada que dar de alta. */
  pendientes: function () {
    if (CC.Store.estado().meta.semilla) return 0;
    return PASOS.filter(function (p) { return !p.hecho(); }).length;
  },

  render: function () {
    var esc = CC.ui.esc;
    var hechos = PASOS.filter(function (p) { return p.hecho(); }).length;
    var siguiente = PASOS.filter(function (p) { return !p.hecho(); })[0];
    var out = [];
    out.push('<div class="arranque__head"><div><h2>' + (siguiente ? 'Vamos a dar de alta su condominio' : '¡Listo! Ya pueden trabajar') + '</h2>' +
      '<p class="muted">' + (siguiente
        ? 'Siete pasos, en orden. Cada uno se puede corregir después. Van ' + hechos + ' de ' + PASOS.length + '.'
        : 'Ya está todo para arrancar. Lo de todos los días: registrar los pagos y los egresos.') + '</p></div>' +
      '<div class="arranque__barra" role="progressbar" aria-valuemin="0" aria-valuemax="' + PASOS.length + '" aria-valuenow="' + hechos + '">' +
      '<i style="width:' + Math.round(hechos / PASOS.length * 100) + '%"></i></div></div>');
    if (!siguiente) {
      out.push('<div class="cta"><div class="cta__txt"><strong>¿Qué sigue?</strong><span>Cada que alguien pague, regístralo; cada que salga dinero, ' +
        'regístralo con su comprobante. A fin de mes, el comité revisa y cierra el mes en Reportes.</span></div>' +
        '<div class="formrow" style="gap:8px"><button class="btn" data-accion="pago">' + CC.ui.icono('mas', 'i--sm') + ' Registrar un pago</button>' +
        '<a class="btn btn--ghost" href="#/panel">Ir al Panel</a></div></div>');
    }
    out.push('<div class="cta cta--subir"><div class="cta__txt"><strong>¿Les mandaron el archivo con todo?</strong> ' +
      '<span>Si les llegó por WhatsApp el archivo de Cuota Clara (termina en .json, queda en Descargas), ' +
      'súbanlo aquí y queda todo: casas, pagos, egresos, saldos y cobranza.</span></div>' +
      '<button type="button" class="btn btn--azul btn--grande" id="bSubirTodo">' + CC.ui.icono('subir', 'i--sm') + ' Subir todo</button>' +
      '<input type="file" id="fSubirTodo" accept=".json,application/json" hidden></div>');
    out.push('<div class="cta" style="margin-bottom:14px"><div class="cta__txt"><strong>¿Vienen de CondoVive?</strong> <span>Bajen sus Excel de unidades y saldos, ' +
      'y súbanlos todos juntos: se crean las casas con dueños, arrendatarios y adeudos de una vez.</span></div>' +
      '<button type="button" class="btn" id="bTraerCV">Traer todo de CondoVive</button></div>');
    out.push('<ol class="pasos">' + PASOS.map(function (p, i) {
      var hecho = p.hecho(), est = p.estado();
      var actual = siguiente && siguiente.id === p.id;
      return '<li class="paso' + (hecho ? ' paso--hecho' : '') + (actual ? ' paso--actual' : '') + '">' +
        '<span class="paso__num" aria-hidden="true">' + (hecho ? '✓' : (i + 1)) + '</span>' +
        '<div class="paso__txt"><strong>' + esc(p.titulo) + (hecho ? ' <span class="pill pill--good">Listo</span>' : '') + '</strong>' +
        '<span>' + esc(p.texto) + '</span>' + (est ? '<small>' + esc(est) + '</small>' : '') + '</div>' +
        '<button type="button" class="btn ' + (actual ? '' : 'btn--ghost') + '" data-paso="' + p.id + '">' +
        esc(hecho ? 'Ver o corregir' : p.boton) + '</button></li>';
    }).join('') + '</ol>');
    out.push('<p class="muted" style="font-size:12.5px">¿Dudas? En <a class="enlace" href="#/ayuda">Ayuda</a> está cómo se usa cada pantalla, y se puede bajar el manual en PDF.</p>');
    return out.join('');
  },

  montar: function (raiz) {
    var tv = raiz.querySelector('#bTraerCV');
    if (tv) tv.onclick = traerTodoCondoVive;
    var bSubir = raiz.querySelector('#bSubirTodo'), fSubir = raiz.querySelector('#fSubirTodo');
    if (bSubir && fSubir) {
      bSubir.onclick = function () { fSubir.value = ''; fSubir.click(); };
      fSubir.onchange = function () { subirTodo(fSubir.files && fSubir.files[0]); };
    }
    raiz.querySelectorAll('[data-paso]').forEach(function (b) {
      b.onclick = function () {
        var p = PASOS.filter(function (x) { return x.id === b.getAttribute('data-paso'); })[0];
        if (p) p.accion();
      };
    });
  },

  padron: padron,
  pasoAdeudos: pasoAdeudos,
  traerTodo: traerTodoCondoVive,
  leerPadron: leerPadron
};
