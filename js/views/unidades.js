/* views/unidades.js — el padron de unidades y el estado de cuenta de cada una. */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

/* Filtro vivo de la lista (no se guarda: es estado de pantalla). */
var filtroUnidades = { texto: '', estado: 'todas', calle: 'todas', perfil: 'todos' };

function perfilDeCasa(u) {
  var p = String((u && u.perfil) || '').trim();
  if (!p) {
    if (u && u.inquilino) p = 'Arrendatario';
    else if (u && u.ocupacion === 'Desocupada') p = 'Desocupada';
    else p = 'Dueño';
  }
  var low = p.toLowerCase();
  if (/propietari|due[ñn]o/.test(low)) return { texto: 'Dueño', clave: 'dueno', clase: 'pill--accent' };
  if (/arrendatari|inquilin/.test(low)) return { texto: 'Arrendatario', clave: 'arrendatario', clase: 'pill--warn' };
  if (/desocupad/.test(low)) return { texto: 'Desocupada', clave: 'desocupada', clase: 'pill--mute' };
  return { texto: p, clave: 'residente', clase: 'pill--perfil-res' };
}

function pillEstatusFactura(est) {
  var s = String(est || 'En espera').trim();
  var low = s.toLowerCase();
  var cls = /cancelad/.test(low) ? 'pill--crit'
    : /espera|pendiente|manual/.test(low) ? 'pill--warn'
    : /timbrad|facturad|emitid/.test(low) ? 'pill--good'
    : 'pill--mute';
  return '<span class="pill pill--flat ' + cls + '">' + CC.ui.esc(s) + '</span>';
}

/* ---------- Formulario de alta y edicion ---------- */
function formularioUnidad(unidad) {
  // Con cuota igual para todas (la de Primeros pasos), una casa nueva nace con esa cuota
  var cuotaCasa = Number(CC.Store.condominio().cuotaCasa) || 0;
  var u = unidad || {
    clave: '', calle: '', numero: '', prototipo: '', m2: '', propietario: '',
    inquilino: '', telefono: '', email: '', perfil: 'Dueño', ocupacion: 'Propietario', cuotaOverride: cuotaCasa || null
  };
  var perfilActual = perfilDeCasa(u).texto;
  var esc = CC.ui.esc;
  var titulo = unidad ? 'Editar casa ' + u.clave : 'Nueva casa';

  /* Calles ya capturadas, para no escribirlas de nuevo en cada alta */
  var calles = {};
  CC.Store.unidades().forEach(function (x) { if (x.calle) calles[x.calle] = 1; });
  var listaCalles = Object.keys(calles).sort();

  CC.ui.modal(titulo,
    '<div class="formgrid">' +
    '<label class="field"><span class="field__lab">Identificador</span>' +
    '<input class="input" id="fClave" value="' + esc(u.clave) + '" placeholder="12" required>' +
    '<span class="field__hint">Como se le conoce a la casa en el condominio</span></label>' +
    '<label class="field"><span class="field__lab">Calle</span>' +
    '<input class="input" id="fCalle" value="' + esc(u.calle || '') + '" placeholder="Nombre de la calle" list="listaCalles">' +
    '<datalist id="listaCalles">' +
    listaCalles.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') +
    '</datalist></label>' +
    '<label class="field"><span class="field__lab">Número</span>' +
    '<input class="input num" id="fNumero" type="number" min="0" step="1" value="' + esc(u.numero || '') + '">' +
    '<span class="field__hint">Ordena el padrón dentro de la calle</span></label>' +
    '<label class="field"><span class="field__lab">Prototipo</span>' +
    '<input class="input" id="fProto" value="' + esc(u.prototipo || '') + '" placeholder="A, B, C…"></label>' +
    '<label class="field"><span class="field__lab">Metros cuadrados</span>' +
    '<input class="input num" id="fM2" type="number" min="0" step="0.01" value="' + esc(u.m2) + '">' +
    '<span class="field__hint">' + (cuotaCasa ? 'Opcional' : 'Define el indiviso y con él la cuota') + '</span></label>' +
    '<label class="field"><span class="field__lab">' + (cuotaCasa ? 'Cuota mensual' : 'Cuota fija (opcional)') + '</span>' +
    '<input class="input num" id="fCuota" type="text" inputmode="decimal" data-monto value="' + esc(u.cuotaOverride === null || u.cuotaOverride === undefined ? '' : u.cuotaOverride) + '" placeholder="' + (cuotaCasa ? esc(cuotaCasa) : 'Prorrateo por indiviso') + '">' +
    '<span class="field__hint">' + (cuotaCasa ? 'La de todas las casas es ' + esc(CC.fmt.money2(cuotaCasa)) : 'Si la capturas, ignora el indiviso') + '</span></label>' +
    '</div>' +
    // Mallorca, 14-dic: al dar de alta, el dueño y el arrendatario cada uno con lo suyo
    '<div class="altapersona"><p class="altapersona__tit">Dueño (propietario)</p><div class="formgrid">' +
    '<label class="field" style="grid-column:1/-1"><span class="field__lab">Nombre del dueño</span>' +
    '<input class="input" id="fProp" value="' + esc(u.propietario) + '"></label>' +
    '<label class="field"><span class="field__lab">Celular (WhatsApp)</span>' +
    '<input class="input" id="fTel" value="' + esc(u.telefono || '') + '" placeholder="33 1234 5678"></label>' +
    '<label class="field"><span class="field__lab">Correo</span>' +
    '<input class="input" id="fMail" type="email" value="' + esc(u.email || '') + '"></label>' +
    '</div></div>' +
    '<div class="altapersona"><p class="altapersona__tit">Arrendatario (residente) <span class="muted" style="font-weight:400;text-transform:none;letter-spacing:0">— solo si la rentan</span></p><div class="formgrid">' +
    '<label class="field" style="grid-column:1/-1"><span class="field__lab">Nombre del arrendatario</span>' +
    '<input class="input" id="fInq" value="' + esc(u.inquilino || '') + '" placeholder="Déjalo en blanco si vive el dueño"></label>' +
    '<label class="field"><span class="field__lab">Celular (WhatsApp)</span>' +
    '<input class="input" id="fTelInq" value="' + esc(u.telInquilino || '') + '" placeholder="33 1234 5678"></label>' +
    '<label class="field"><span class="field__lab">Correo</span>' +
    '<input class="input" id="fMailInq" type="email" value="' + esc(u.emailInquilino || '') + '"></label>' +
    '</div></div>' +
    '<div class="formgrid">' +
    '<label class="field"><span class="field__lab">Referencia bancaria</span>' +
    '<input class="input mono" id="fRef" value="' + esc(u.referencia || '') + '" placeholder="Con la que paga en el banco">' +
    '<span class="field__hint">Sirve para reconocer sus depósitos</span></label>' +
    '<label class="field"><span class="field__lab">Perfil</span>' +
    '<select class="input" id="fPerfil">' +
    ['Dueño', 'Residente', 'Arrendatario'].map(function (o) {
      return '<option' + (perfilActual === o ? ' selected' : '') + '>' + o + '</option>';
    }).join('') + '</select></label>' +
    '<label class="field"><span class="field__lab">Ocupación</span>' +
    '<select class="input" id="fOcup">' +
    ['Propietario', 'Rentada', 'Desocupada'].map(function (o) {
      return '<option' + (u.ocupacion === o ? ' selected' : '') + '>' + o + '</option>';
    }).join('') + '</select></label>' +
    '</div>' +
    '<div class="formactions">' +
    (unidad ? '<button type="button" class="btn btn--ghost" id="bBorrar" style="margin-right:auto">Eliminar casa</button>' : '') +
    '<button type="button" class="btn btn--ghost" id="bCancel">Cancelar</button>' +
    '<button type="button" class="btn" id="bGuardar">Guardar</button>' +
    '</div>',
    function (cuerpo) {
      cuerpo.querySelector('#bCancel').onclick = CC.ui.cerrarModal;

      var borrar = cuerpo.querySelector('#bBorrar');
      if (borrar) borrar.onclick = function () {
        if (CC.Store.casaConHistoria(u.id)) {
          CC.ui.toast('La casa ' + u.clave + ' es del condominio: tiene pagos de meses anteriores. Solo se eliminan casas de prueba.', 'crit');
          return;
        }
        var pgs = CC.Store.todosLosPagos().filter(function (p) { return p.unidadId === u.id; });
        var sumPgs = pgs.filter(function (p) { return !p.cancelado; }).reduce(function (a, p) { return a + (Number(p.monto) || 0); }, 0);
        var nCargos = CC.Store.cargos().filter(function (c) { return c.unidadId === u.id; }).length;
        var nConv = CC.Store.convenios().filter(function (c) { return c.unidadId === u.id; }).length;
        var nFac = CC.Store.facturasDe ? CC.Store.facturasDe(u.clave, u.id).length : 0;
        var nIng = CC.Store.ingresos().filter(function (i) { return i.unidadId === u.id; }).length;
        var nTk = CC.Store.tickets().filter(function (t) { return t.unidadId === u.id; }).length;
        var tieneMovs = pgs.length || nConv || nFac || nIng || nTk;

        if (!tieneMovs) {
          CC.ui.confirmar('Eliminar casa ' + u.clave,
            'Se borra la casa junto con sus cargos e historial. Esta acción no se puede deshacer.',
            'Eliminar', function () {
              CC.Store.borrarUnidad(u.id);
              CC.ui.toast('Casa eliminada');
              location.hash = '#/unidades';
            }, true);
          return;
        }

        var partes = [];
        if (pgs.length) partes.push('<strong>' + pgs.length + (pgs.length === 1 ? ' pago' : ' pagos') + '</strong> (' + esc(CC.fmt.money2(sumPgs)) + ')');
        if (nCargos) partes.push('<strong>' + nCargos + (nCargos === 1 ? ' cargo' : ' cargos') + '</strong>');
        if (nConv) partes.push('<strong>' + nConv + (nConv === 1 ? ' convenio' : ' convenios') + '</strong>');
        if (nFac) partes.push('<strong>' + nFac + (nFac === 1 ? ' factura' : ' facturas') + '</strong>');
        if (nIng) partes.push('<strong>' + nIng + (nIng === 1 ? ' ingreso' : ' ingresos') + '</strong>');
        if (nTk) partes.push('<strong>' + nTk + (nTk === 1 ? ' reporte' : ' reportes') + '</strong>');

        CC.ui.modal('Eliminar casa ' + u.clave + ' y todos sus movimientos',
          '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.6">Esta casa tiene ' + partes.join(', ') + '.</p>' +
          '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.6;margin-top:8px">Si es una <strong>casa de prueba</strong>, al eliminarla se borran por completo la casa y todos esos movimientos ' +
          'para que <strong>no alteren el banco, la caja, los saldos ni los reportes</strong>. Sus folios quedan a la vista en Folios como «casa de prueba eliminada» y no se vuelven a usar. Queda en la bitácora y no se puede deshacer.</p>' +
          '<label class="field" style="margin-top:14px"><span class="field__lab">Escribe ' + esc(u.clave) + ' para confirmar</span>' +
          '<input class="input mono" id="elConfClave" placeholder="' + esc(u.clave) + '" autocomplete="off"></label>' +
          '<div class="formactions">' +
          '<button type="button" class="btn btn--ghost" id="elCancelar">Cancelar</button>' +
          '<button type="button" class="btn btn--crit" id="elConfirmar">Eliminar casa y sus movimientos</button>' +
          '</div>',
          function (mCuerpo) {
            mCuerpo.querySelector('#elCancelar').onclick = CC.ui.cerrarModal;
            mCuerpo.querySelector('#elConfirmar').onclick = function () {
              var escrito = mCuerpo.querySelector('#elConfClave').value.trim();
              if (escrito.toLowerCase() !== String(u.clave).trim().toLowerCase()) {
                CC.ui.toast('Escribe ' + u.clave + ' para confirmar la eliminación', 'crit');
                mCuerpo.querySelector('#elConfClave').focus();
                return;
              }
              CC.Store.borrarUnidad(u.id, true);
              CC.ui.cerrarModal();
              CC.ui.toast('Casa ' + u.clave + ' y todos sus movimientos eliminados', 'good');
              location.hash = '#/unidades';
            };
          });
      };

      cuerpo.querySelector('#bGuardar').onclick = function () {
        var clave = cuerpo.querySelector('#fClave').value.trim();
        if (!clave) { CC.ui.toast('La casa necesita un identificador', 'crit'); return; }
        var cuotaTxt = cuerpo.querySelector('#fCuota').value.trim();
        if (cuotaTxt === '' && cuotaCasa) cuotaTxt = String(cuotaCasa);
        var numTxt = cuerpo.querySelector('#fNumero').value.trim();
        var datos = {
          clave: clave,
          calle: cuerpo.querySelector('#fCalle').value.trim(),
          numero: numTxt === '' ? null : Number(numTxt),
          prototipo: cuerpo.querySelector('#fProto').value.trim(),
          m2: Number(cuerpo.querySelector('#fM2').value) || 0,
          cuotaOverride: cuotaTxt === '' ? null : Number(cuotaTxt),
          propietario: cuerpo.querySelector('#fProp').value.trim(),
          inquilino: cuerpo.querySelector('#fInq').value.trim() || null,
          telefono: cuerpo.querySelector('#fTel').value.trim(),
          email: cuerpo.querySelector('#fMail').value.trim(),
          telInquilino: cuerpo.querySelector('#fTelInq').value.trim(),
          emailInquilino: cuerpo.querySelector('#fMailInq').value.trim(),
          referencia: cuerpo.querySelector('#fRef').value.trim(),
          perfil: cuerpo.querySelector('#fPerfil').value,
          ocupacion: cuerpo.querySelector('#fOcup').value
        };
        // si escribieron arrendatario, la casa está rentada (y al revés)
        if (datos.inquilino && datos.ocupacion === 'Propietario') datos.ocupacion = 'Rentada';
        if (!datos.inquilino && datos.ocupacion === 'Rentada') datos.ocupacion = 'Propietario';
        if (unidad) { CC.Store.actualizarUnidad(u.id, datos); CC.ui.toast('Casa actualizada', 'good'); }
        else { CC.Store.agregarUnidad(datos); CC.ui.toast('Casa agregada', 'good'); }
        CC.ui.cerrarModal();
      };
    });
}

/* Con metros capturados la cuota sale del indiviso; sin ellos (cuota igual para todas) no se menciona. */
function hayMetros() { return CC.Model.totalM2() > 0; }

/* ---------- Vista: padron ---------- */
CC.vistas.unidades = {
  titulo: 'Casas',
  sub: function () {
    var n = CC.Store.unidades().length;
    if (!n) return 'Sin casas capturadas';
    return n + (n === 1 ? ' casa' : ' casas') +
      (hayMetros() ? ' · ' + CC.fmt.num(CC.Model.totalM2()) + ' m² de construcción en total' : '');
  },
  acciones: function () {
    return [{ texto: 'Nueva casa', icono: 'mas', clase: 'btn', accion: 'nuevaUnidad' }];
  },

  render: function (ctx) {
    var esc = CC.ui.esc;
    var pad = CC.Model.padron(ctx.periodo);

    if (!pad.length) {
      return '<div class="panelbox"><div class="empty">' +
        '<strong>Todavía no hay casas</strong>' +
        '<p>Captura las casas del condominio, o créalas todas de un jalón en <a href="#/inicio">Primeros pasos</a>.</p>' +
        '<button class="btn" data-accion="nuevaUnidad" style="margin-top:8px">Agregar la primera casa</button>' +
        '</div></div>';
    }

    /* --- Calles, para filtrar --- */
    var conteoCalle = {};
    pad.forEach(function (x) {
      var c = x.unidad.calle || 'Sin calle';
      conteoCalle[c] = (conteoCalle[c] || 0) + 1;
    });
    var calles = Object.keys(conteoCalle).sort();

    var f = filtroUnidades;
    var chipsEstado = [
      ['todas', 'Todas', pad.length],
      ['corriente', 'Al corriente', pad.filter(function (x) { return x.situacion.estado === 'corriente'; }).length],
      ['vencido', 'Vencidas', pad.filter(function (x) { return x.situacion.estado === 'vencido'; }).length],
      ['moroso', 'Morosas', pad.filter(function (x) { return x.situacion.estado === 'moroso'; }).length],
      ['sindatos', 'Sin teléfono o correo', pad.filter(function (x) { return !x.unidad.telefono || !x.unidad.email; }).length]
    ].map(function (c) {
      return '<button class="chip' + (f.estado === c[0] ? ' is-on' : '') + '" data-festado="' + c[0] + '">' +
        esc(c[1]) + ' <em class="chip__n">' + c[2] + '</em></button>';
    }).join('');

    var chipsCalle = calles.length > 1
      ? '<button class="chip' + (f.calle === 'todas' ? ' is-on' : '') + '" data-fcalle="todas">Todas las calles</button>' +
        calles.map(function (c) {
          return '<button class="chip' + (f.calle === c ? ' is-on' : '') + '" data-fcalle="' + esc(c) + '">' +
            esc(c) + ' <em class="chip__n">' + conteoCalle[c] + '</em></button>';
        }).join('')
      : '';

    var conteoPerfil = {};
    pad.forEach(function (x) {
      var pf = perfilDeCasa(x.unidad);
      conteoPerfil[pf.clave] = (conteoPerfil[pf.clave] || 0) + 1;
    });
    var perfilesConDatos = [['dueno', 'Dueño'], ['residente', 'Residente'], ['arrendatario', 'Arrendatario']].filter(function (p) { return conteoPerfil[p[0]] > 0; });
    var chipsPerfil = perfilesConDatos.length > 1
      ? '<button class="chip' + (f.perfil === 'todos' ? ' is-on' : '') + '" data-fperfil="todos">Todos los perfiles</button>' +
        perfilesConDatos.map(function (p) {
          return '<button class="chip' + (f.perfil === p[0] ? ' is-on' : '') + '" data-fperfil="' + p[0] + '">' +
            esc(p[1]) + ' <em class="chip__n">' + conteoPerfil[p[0]] + '</em></button>';
        }).join('')
      : '';

    /* --- Filtrado por chips (el texto se filtra en vivo en el DOM sin perder el foco) --- */
    var visibles = pad.filter(function (x) {
      if (f.estado === 'sindatos') { if (x.unidad.telefono && x.unidad.email) return false; }
      else if (f.estado !== 'todas' && x.situacion.estado !== f.estado) return false;
      if (f.calle !== 'todas' && (x.unidad.calle || 'Sin calle') !== f.calle) return false;
      var pf = perfilDeCasa(x.unidad);
      if (f.perfil !== 'todos' && pf.clave !== f.perfil) return false;
      return true;
    });

    var totalCuota = visibles.reduce(function (a, x) { return a + x.cuota; }, 0);
    var totalSaldo = visibles.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo); }, 0);

    /* --- Resumen del padrón --- */
    var resumen = CC.ui.stats([
      { lab: 'Casas', val: String(pad.length), nota: '<span>' + calles.length + ' calles</span>' },
      {
        lab: 'Cuotas del mes', val: CC.fmt.money(pad.reduce(function (a, x) { return a + x.cuota; }, 0)),
        nota: '<span>promedio ' + esc(CC.fmt.money(pad.reduce(function (a, x) { return a + x.cuota; }, 0) / pad.length)) + ' por casa</span>'
      },
      {
        lab: 'Casas con saldo',
        val: String(pad.filter(function (x) { return x.situacion.saldo > 0.005; }).length),
        tono: 'warn',
        nota: '<span>' + esc(CC.fmt.pct(pad.filter(function (x) { return x.situacion.saldo > 0.005; }).length / pad.length)) + ' del padrón</span>'
      },
      {
        lab: 'Por cobrar acumulado',
        val: CC.fmt.money(pad.reduce(function (a, x) { return a + Math.max(0, x.situacion.saldo); }, 0)),
        tono: 'crit',
        nota: '<span>de todos los periodos</span>'
      }
    ]);

    /* --- Renglones, con encabezado cuando cambia de calle --- */
    var calleActual = null;
    var metros = hayMetros(), columnas = metros ? 8 : 7;
    var filas = visibles.map(function (x, idx) {
      var u = x.unidad, s = x.situacion;
      var calleKey = u.calle || 'Sin calle';
      var encabezado = '';
      if (f.calle === 'todas' && u.calle !== calleActual) {
        calleActual = u.calle;
        encabezado = '<tr class="ledger__grupo" data-grupocalle="' + esc(calleKey) + '"><td colspan="' + columnas + '">' + esc(calleKey) +
          ' <span class="muted" data-grupocuenta="' + esc(calleKey) + '">· ' + conteoCalle[calleKey] + ' casas</span></td></tr>';
      }

      var clase = s.estado === 'moroso' ? 'row--crit' : s.estado === 'vencido' ? 'row--warn' : '';
      var pf = perfilDeCasa(u);
      var nOtros = Array.isArray(u.otrosUsuarios) ? u.otrosUsuarios.length : 0;
      var otrosTxt = (u.otrosUsuarios || []).map(function (ou) {
        return [ou.nombre, ou.perfil, ou.email, ou.telefono].filter(Boolean).join(' ');
      }).join(' ');
      var btexto = [u.propietario, u.telefono, u.email, u.inquilino, u.telInquilino, u.emailInquilino, u.calle, pf.texto, otrosTxt].filter(Boolean).join(' ');
      return encabezado + '<tr class="' + clase + ' fila-clic" data-casa="' + esc(u.id) + '" data-clave="' + esc(u.clave) +
        '" data-btexto="' + esc(btexto) + '" data-cuota="' + x.cuota + '" data-saldo="' + Math.max(0, s.saldo) +
        '" data-calle="' + esc(calleKey) + '" data-orden="' + idx + '" title="Ver la casa">' +
        '<td><a href="#/unidad/' + esc(u.id) + '" class="strong">' + esc(u.clave) + '</a>' +
        (u.prototipo ? '<div class="muted" style="font-size:11px">Tipo ' + esc(u.prototipo) + (Number(u.m2) > 0 ? ' · ' + esc(u.m2) + ' m²' : '') + '</div>' : '') +
        '</td>' +
        '<td><div class="cellstack"><span>' + esc(u.propietario || '—') + '</span>' +
        (u.telefono ? '<small class="mono">' + esc(u.telefono) + '</small>' : '') + '</div></td>' +
        '<td><div class="cellstack"><span><span class="pill pill--flat ' + pf.clase + '">' + esc(pf.texto) + '</span></span>' +
        (u.inquilino ? '<small>' + esc(u.inquilino) + (u.telInquilino ? ' · <span class="mono">' + esc(u.telInquilino) + '</span>' : '') + '</small>'
          : nOtros ? '<small class="muted">+' + nOtros + (nOtros === 1 ? ' usuario' : ' usuarios') + '</small>' : '') +
        '</div></td>' +
        (metros ? '<td><div class="indiviso"><span class="indiviso__bar"><i style="width:' +
          Math.min(100, x.indiviso * 100 * 90).toFixed(1) + '%"></i></span>' +
          '<span class="indiviso__val">' + esc(CC.fmt.pct(x.indiviso)) + '</span></div></td>' : '') +
        '<td class="r">' + esc(CC.fmt.money2(x.cuota)) + '</td>' +
        '<td class="r ' + (s.saldo > 0.005 ? 'strong' : 'muted') + '">' +
        (s.aFavor > 0.005 && !(s.saldo > 0.005) ? '<span style="color:var(--good)">' + esc(CC.fmt.money2(s.aFavor)) + ' a favor</span>'
          : esc(CC.fmt.money2(Math.max(0, s.saldo)))) + CC.HistorialPagos.etiqueta(u.id, ctx.periodo, s.saldo) + '</td>' +
        '<td class="c">' + CC.ui.pill(s.estado) +
        (s.desde ? '<div class="muted" style="font-size:10.5px;margin-top:2px">desde ' + esc(CC.fmt.periodoCorto(s.desde)) + '</div>' : '') +
        '</td>' +
        '<td class="r noprint" style="white-space:nowrap">' +
        '<a class="btn btn--sm btn--soft" href="#/unidad/' + esc(u.id) + '">Ver historial</a></td>' +
        '</tr>';
    }).join('');

    var tipos = CC.Model.cuotasPorTipo();
    var cuotasTipo = tipos.length > 1 || (tipos[0] && tipos[0].tipo !== 'Sin tipo')
      ? '<div class="panelbox"><div class="panelbox__head"><h3>Cuota de mantenimiento por tipo de casa</h3>' +
        '<span class="eyebrow">' + esc(CC.fmt.periodo(ctx.periodo)) + '</span></div>' +
        '<div class="tipos">' + tipos.map(function (t) {
          return '<div class="tipo">' +
            '<span class="tipo__nom">Tipo ' + esc(t.tipo) + '</span>' +
            '<span class="tipo__m2">' + esc(t.m2) + ' m² · ' + t.casas + ' casas</span>' +
            '<strong class="num">' + esc(t.min === t.max ? CC.fmt.money2(t.min) : CC.fmt.money(t.min) + '–' + CC.fmt.money(t.max)) + '</strong>' +
            '<span class="tipo__m2">al mes · ' + esc(CC.fmt.money(t.total)) + ' entre todas</span>' +
            '</div>';
        }).join('') + '</div></div>'
      : '';

    return '<div class="section">' + resumen + cuotasTipo + '</div>' +

      '<div class="section">' +
      '<div class="section__head noprint" style="align-items:center">' +
      CC.ui.cajaBuscar('qUnidad', f.texto, 'Buscar casa (ej. 12), nombre, correo o perfil…') +
      '<div class="chips">' + chipsEstado + '</div>' +
      '</div>' +
      (chipsPerfil ? '<div class="chips noprint">' + chipsPerfil + '</div>' : '') +
      (chipsCalle ? '<div class="chips noprint">' + chipsCalle + '</div>' : '') +

      '<div class="panelbox"><div class="tablewrap"><table class="ledger ledger--padron" id="tablaPadron" data-totalcasas="' + pad.length + '">' +
      '<thead><tr>' +
      '<th>Casa</th><th>Usuario</th><th>Perfil</th>' + (metros ? '<th>Indiviso</th>' : '') +
      '<th class="r">Cuota mensual</th><th class="r">Saldo</th><th class="c">Estado</th><th class="noprint"></th>' +
      '</tr></thead>' +
      '<tbody>' + filas +
      '<tr id="uVacio"' + (visibles.length ? ' hidden' : '') + '><td colspan="' + columnas + '"><div class="empty"><strong>Sin coincidencias</strong>' +
      '<p>Ninguna casa coincide con esa búsqueda o filtro.</p></div></td></tr></tbody>' +
      '<tfoot id="uPie"' + (visibles.length ? '' : ' hidden') + '><tr>' +
      '<td colspan="' + (metros ? 4 : 3) + '" id="uPieCuenta">' + visibles.length + ' de ' + pad.length + ' casas</td>' +
      '<td class="r" id="uPieCuota">' + esc(CC.fmt.money2(totalCuota)) + '</td>' +
      '<td class="r" id="uPieSaldo">' + esc(CC.fmt.money2(totalSaldo)) + '</td>' +
      '<td colspan="2"></td></tr></tfoot>' +
      '</table></div></div>' +
      '</div>';
  },

  montar: function (raiz, ctx, redibujar) {
    var tabla = raiz.querySelector('#tablaPadron');
    function filtrarCasas(texto) {
      filtroUnidades.texto = texto;
      if (!tabla) return;
      var tbody = tabla.querySelector('tbody');
      var filas = Array.prototype.slice.call(tbody.querySelectorAll('tr[data-casa]'));
      var grupos = Array.prototype.slice.call(tbody.querySelectorAll('tr[data-grupocalle]'));
      var vacio = tbody.querySelector('#uVacio');
      var pie = tabla.querySelector('#uPie');
      var totalPad = Number(tabla.getAttribute('data-totalcasas')) || filas.length;
      var qTxt = String(texto || '').trim();
      var visibles = [], porCalle = {}, sumC = 0, sumS = 0;
      filas.forEach(function (tr) {
        var r = CC.ui.coincideCasa(tr.getAttribute('data-clave'), tr.getAttribute('data-btexto'), qTxt);
        var ok = r >= 0;
        tr.hidden = !ok;
        if (ok) {
          visibles.push({ tr: tr, rank: r, ord: Number(tr.getAttribute('data-orden')) || 0 });
          var ca = tr.getAttribute('data-calle') || 'Sin calle';
          porCalle[ca] = (porCalle[ca] || 0) + 1;
          sumC += Number(tr.getAttribute('data-cuota')) || 0;
          sumS += Number(tr.getAttribute('data-saldo')) || 0;
        }
      });
      // Al buscar por número ("5"), la coincidencia exacta (Casa 5) va primero; al limpiar se restaura el orden por calle
      if (qTxt && visibles.length > 1) {
        visibles.sort(function (a, b) { return (a.rank - b.rank) || (a.ord - b.ord); });
        grupos.forEach(function (g) { g.hidden = true; });
        visibles.forEach(function (v) { tbody.insertBefore(v.tr, vacio); });
      } else if (!qTxt && grupos.length) {
        var mapaGrupo = {};
        grupos.forEach(function (g) {
          var ca = g.getAttribute('data-grupocalle');
          g.hidden = !porCalle[ca];
          var sp = g.querySelector('[data-grupocuenta]');
          if (sp) sp.textContent = '· ' + (porCalle[ca] || 0) + (porCalle[ca] === 1 ? ' casa' : ' casas');
          mapaGrupo[ca] = g;
        });
        filas.sort(function (a, b) { return (Number(a.getAttribute('data-orden')) || 0) - (Number(b.getAttribute('data-orden')) || 0); });
        var vistaCalle = {};
        filas.forEach(function (tr) {
          var ca = tr.getAttribute('data-calle') || 'Sin calle';
          if (mapaGrupo[ca] && !vistaCalle[ca]) { tbody.insertBefore(mapaGrupo[ca], vacio); vistaCalle[ca] = 1; }
          tbody.insertBefore(tr, vacio);
        });
      } else {
        grupos.forEach(function (g) {
          var ca = g.getAttribute('data-grupocalle');
          g.hidden = !porCalle[ca];
          var sp = g.querySelector('[data-grupocuenta]');
          if (sp) sp.textContent = '· ' + (porCalle[ca] || 0) + (porCalle[ca] === 1 ? ' casa' : ' casas');
        });
      }
      if (vacio) vacio.hidden = visibles.length > 0;
      if (pie) pie.hidden = visibles.length === 0;
      var pc = tabla.querySelector('#uPieCuenta'), pq = tabla.querySelector('#uPieCuota'), ps = tabla.querySelector('#uPieSaldo');
      if (pc) pc.textContent = visibles.length + ' de ' + totalPad + ' casas';
      if (pq) pq.textContent = CC.fmt.money2(sumC);
      if (ps) ps.textContent = CC.fmt.money2(sumS);
    }

    CC.ui.conectarBuscar(raiz, 'qUnidad', filtrarCasas, {
      alEnter: function () {
        if (!tabla) return;
        var vis = Array.prototype.slice.call(tabla.querySelectorAll('tbody tr[data-casa]')).filter(function (tr) { return !tr.hidden; });
        if (vis.length === 1) location.hash = '#/unidad/' + vis[0].getAttribute('data-casa');
        else if (vis.length > 1) {
          var qNorm = CC.ui.normBusca(filtroUnidades.texto).replace(/^(?:casa\s+#?|#|no\.?\s*)/, '');
          var ex = vis.filter(function (tr) { return CC.ui.normBusca(tr.getAttribute('data-clave')) === qNorm; })[0];
          if (ex) location.hash = '#/unidad/' + ex.getAttribute('data-casa');
        }
      }
    });
    if (filtroUnidades.texto) filtrarCasas(filtroUnidades.texto);

    raiz.querySelectorAll('[data-festado]').forEach(function (b) {
      b.onclick = function () { filtroUnidades.estado = b.getAttribute('data-festado'); redibujar(); };
    });
    raiz.querySelectorAll('[data-fcalle]').forEach(function (b) {
      b.onclick = function () { filtroUnidades.calle = b.getAttribute('data-fcalle'); redibujar(); };
    });
    raiz.querySelectorAll('[data-fperfil]').forEach(function (b) {
      b.onclick = function () { filtroUnidades.perfil = b.getAttribute('data-fperfil'); redibujar(); };
    });
  },

  nuevaUnidad: function () { formularioUnidad(null); }
};

/* ---------- Vista: estado de cuenta de una unidad ---------- */
CC.vistas.unidad = {
  titulo: function (ctx) {
    var u = CC.Store.unidad(ctx.param);
    return u ? 'Casa ' + u.clave : 'Casa';
  },
  sub: function (ctx) {
    var u = CC.Store.unidad(ctx.param);
    if (!u) return '';
    var pf = perfilDeCasa(u);
    return (u.inquilino ? u.inquilino + ' (arrendatario) · ' + (u.propietario || '') : (u.propietario ? u.propietario + ' (' + pf.texto + ')' : 'Sin usuario capturado')) +
      (Number(u.m2) > 0 ? ' · ' + CC.fmt.num(u.m2) + ' m²' : '');
  },
  acciones: function (ctx) {
    if (!CC.Store.unidad(ctx.param)) return [];
    var s = CC.Model.situacion(ctx.param, ctx.periodo);
    var lista = [
      { texto: 'Registrar pago', icono: 'mas', clase: 'btn', accion: 'pagoUnidad' },
      { texto: 'Cargo individual', icono: 'mas', clase: 'btn btn--ghost', accion: 'cargoExtra' }
    ];
    if (s.saldo > 0.005) {
      lista.push({ texto: 'Avisar adeudo', icono: 'wa', clase: 'btn btn--ghost', accion: 'recordatorio' });
      lista.push({ texto: CC.Model.convenioDe(ctx.param) ? 'Convenio' : 'Hacer convenio', icono: 'recibos', clase: 'btn btn--ghost', accion: 'convenio' });
    }
    lista.push({ texto: 'Aviso personal', icono: 'wa', clase: 'btn btn--ghost', accion: 'avisoPersonal' });
    lista.push({ texto: 'Anotar', icono: 'avisos', clase: 'btn btn--ghost', accion: 'nota' });
    lista.push({ texto: 'Estado de cuenta PDF', icono: 'imprimir', clase: 'btn btn--ghost', accion: 'estadoCuenta' });
    var nAdj = CC.Adjuntos.cuantosDe('casa', ctx.param);
    lista.push({ texto: nAdj ? 'Archivos (' + nAdj + ')' : 'Adjuntar archivo', icono: 'archivos', clase: 'btn btn--ghost', accion: 'archivos' });
    lista.push({ texto: 'Editar', icono: 'ajustes', clase: 'btn btn--ghost', accion: 'editar' });
    return lista;
  },

  render: function (ctx) {
    var esc = CC.ui.esc;
    var u = CC.Store.unidad(ctx.param);
    if (!u) {
      return '<div class="panelbox"><div class="empty"><strong>Casa no encontrada</strong>' +
        '<p>Puede que se haya eliminado.</p>' +
        '<a class="btn btn--ghost" href="#/unidades" style="margin-top:8px">Volver al padrón</a></div></div>';
    }

    var s = CC.Model.situacion(u.id, ctx.periodo);
    var cuota = CC.Model.cuota(u);
    var cond = CC.Store.condominio();

    /* Movimientos en orden cronológico, con saldo corriente */
    var movs = [];
    CC.Store.cargos().filter(function (c) { return c.unidadId === u.id && c.periodo <= ctx.periodo; })
      .forEach(function (c) {
        movs.push({
          fecha: c.fechaVence || (c.periodo + '-01'), cargo: c.monto, abono: 0, cargoId: c.id,
          concepto: c.concepto + (c.condonado ? ' (condonado)' : c.manual ? ' (corregido)' : '')
        });
      });
    var repPagosCasa = CC.Model.repartoPagos(u.id);
    var detPago = function (p) {
      var rp = repPagosCasa[p.id];
      if (!rp || !rp.lineas.length) return '';
      var t = rp.lineas.slice(0, 2).map(function (l) { return l.concepto + (l.completo ? '' : ' (abono)'); }).join(' + ');
      return rp.lineas.length > 2 ? t + ' (+' + (rp.lineas.length - 2) + ')' : t;
    };
    CC.Store.pagos().filter(function (p) { return p.unidadId === u.id && (CC.per.de(p.fecha) <= ctx.periodo || p.periodo <= ctx.periodo); })
      .forEach(function (p) {
        var dp = detPago(p);
        var fol = p.folioCV ? String(p.folioCV) : 'P-' + String(p.folio || 0).padStart(4, '0');
        var det = dp || p.nota || 'Saldo a favor';
        movs.push({
          fecha: p.fecha,
          concepto: 'Pago ' + fol + ' · ' + det + ' — ' + (p.metodo || 'sin método') + (!p.folioCV && p.referencia ? ' · ref. ' + p.referencia : ''),
          cargo: 0, abono: p.monto, id: p.id
        });
      });
    movs.sort(function (a, b) { return (a.fecha || '') < (b.fecha || '') ? -1 : (a.fecha === b.fecha ? 0 : 1); });

    var corriente = 0;
    var filas = movs.map(function (m) {
      corriente += m.cargo - m.abono;
      return '<tr>' +
        '<td class="mono" style="font-size:12px;white-space:nowrap">' + esc(CC.fmt.fechaCorta(m.fecha)) + '</td>' +
        '<td>' + esc(m.concepto) + (m.cargoId ? ' <button class="linkbtn noprint" data-corcargo="' + esc(m.cargoId) + '">corregir</button>' +
          ' <button class="linkbtn noprint" data-quitacargo="' + esc(m.cargoId) + '" style="color:var(--crit)">quitar</button>' : '') +
        // Mallorca, 14-dic: un pago puesto por error se corrige o se quita desde la misma casa
        (m.id ? ' <button class="linkbtn noprint" data-corpago="' + esc(m.id) + '">corregir</button>' +
          ' <button class="linkbtn noprint" data-quitapago="' + esc(m.id) + '" style="color:var(--crit)">quitar</button>' : '') + '</td>' +
        '<td class="r">' + (m.cargo || m.cargoId ? esc(CC.fmt.money2(m.cargo)) : '') + '</td>' +
        '<td class="r" style="color:var(--good)">' + (m.abono ? esc(CC.fmt.money2(m.abono)) : '') + '</td>' +
        '<td class="r strong">' + esc(CC.fmt.money2(corriente)) + '</td>' +
        '</tr>';
    }).join('');

    if (s.saldo > 0.005 && s.apartado > 0.005) {
      corriente += s.apartado;
      filas += '<tr><td></td><td>Apartado para los meses que pagó por adelantado</td><td class="r">' + esc(CC.fmt.money2(s.apartado)) +
        '</td><td class="r"></td><td class="r strong">' + esc(CC.fmt.money2(corriente)) + '</td></tr>';
    }

    var totalPagar = s.saldo + s.recargo;

    var cabecera =
      '<div class="recibo">' +
      '<div class="recibo__head">' +
      '<div><p class="eyebrow">Estado de cuenta</p>' +
      '<h3>' + esc(cond.nombre || 'Condominio') + ' — Casa ' + esc(u.clave) + '</h3>' +
      '<p class="muted" style="font-size:12px;margin-top:4px">' +
      esc(u.inquilino || u.propietario) + (u.telefono ? ' · ' + esc(u.telefono) : '') + '</p></div>' +
      '<div class="recibo__folio">' +
      'Corte: ' + esc(CC.fmt.periodo(ctx.periodo)) + '<br>' +
      'Emitido: ' + esc(CC.fmt.fechaCorta(CC.per.hoyISO())) +
      (hayMetros() ? '<br>Indiviso: ' + esc(CC.fmt.pct(CC.Model.indiviso(u))) : '') + '</div>' +
      '</div>' +
      '<div class="tablewrap"><table class="ledger">' +
      '<thead><tr><th>Fecha</th><th>Concepto</th><th class="r">Cargo</th><th class="r">Abono</th><th class="r">Saldo</th></tr></thead>' +
      '<tbody>' + (filas || '<tr><td colspan="5"><div class="empty"><strong>Sin movimientos</strong>' +
        '<p>Esta casa no tiene cargos ni pagos hasta este periodo.</p></div></td></tr>') + '</tbody>' +
      '</table></div>' +
      '<div class="recibo__tot">' +
      '<span>' + (s.saldo < -0.005 ? 'Saldo a favor' : 'Saldo al corte') + '</span>' +
      '<strong style="color:' + (s.saldo > 0.005 ? 'var(--crit)' : 'var(--good)') + '">' +
      esc(CC.fmt.money2(Math.abs(s.saldo))) + '</strong>' +
      '</div>' +
      (s.recargo > 0
        ? '<div class="recibo__tot" style="border-top:1px solid var(--rule)">' +
          '<span>Recargo por mora (' + esc(cond.tasaMoraMensual) + '% mensual) &rarr; total a pagar</span>' +
          '<strong style="color:var(--crit)">' + esc(CC.fmt.money2(totalPagar)) + '</strong></div>'
        : '') +
      '</div>';

    var adel = CC.HistorialPagos.adelanto(u.id, ctx.periodo);
    // el último pago también puede estar en el histórico
    var ultimoPago = s.ultimoPago || CC.HistorialPagos.registros(u).filter(function (r) { return !r.cancelado && CC.per.de(r.fecha) <= ctx.periodo; })[0];
    var cifras = CC.ui.stats([
      { lab: 'Cuota mensual', val: CC.fmt.money2(cuota), nota: '<span>' + (hayMetros() ? esc(CC.fmt.pct(CC.Model.indiviso(u))) + ' de indiviso' : 'cuota fija') + '</span>' },
      {
        lab: 'Saldo', val: CC.fmt.money2(Math.abs(s.saldo)),
        tono: s.saldo > 0.005 ? 'crit' : 'good',
        nota: '<span>' + (s.saldo > 0.005 ? 'por cobrar'
          : s.saldo < -0.005 ? 'a favor' + (CC.Model.pagadoHasta(u.id) ? ' · pagado hasta ' + esc(CC.fmt.periodoCorto(CC.Model.pagadoHasta(u.id))) : '')
          : 'sin adeudo') + '</span>'
      }].concat(adel && Math.abs(adel.monto - (s.aFavor || 0)) > 0.005 ? [{ lab: 'Pagado por adelantado', val: CC.fmt.money2(adel.monto), tono: 'good',
        nota: '<span>' + adel.meses.length + (adel.meses.length === 1 ? ' mes' : ' meses') + ' · hasta ' + esc(CC.fmt.periodoCorto(adel.hasta)) + '</span>' }] : [], [
      {
        lab: 'Meses vencidos', val: String(s.mesesVencidos),
        tono: s.mesesVencidos >= 2 ? 'crit' : s.mesesVencidos === 1 ? 'warn' : 'good',
        nota: s.desde ? '<span>desde ' + esc(CC.fmt.periodo(s.desde)) + '</span>' : '<span>al corriente</span>'
      },
      {
        lab: 'Último pago',
        val: ultimoPago ? CC.fmt.fecha(ultimoPago.fecha) : 'Sin pagos',
        tono: ultimoPago && CC.per.diasEntre(ultimoPago.fecha, CC.per.hoyISO()) > 45 ? 'warn' : null,
        nota: ultimoPago ? '<span>' + esc(CC.fmt.money2(ultimoPago.monto)) + ' · ' +
          esc(CC.per.diasEntre(ultimoPago.fecha, CC.per.hoyISO())) + ' días</span>' : '<span>no hay pagos registrados</span>'
      }
    ]));

    /* Convenio vigente, si lo hay */
    var cv = CC.Model.convenioDe(u.id);
    var bloqueConvenio = cv
      ? '<div class="panelbox"><div class="panelbox__head"><h3>Convenio de pago ' +
        esc(CC.Comprobantes.folio('CV-', cv.convenio.folio)) + '</h3>' +
        '<button class="btn btn--sm btn--ghost" data-pdfcv="' + esc(cv.convenio.id) + '">' +
        CC.ui.icono('imprimir', 'i--sm') + ' PDF para firmar</button></div>' +
        '<div class="panelbox__body">' + CC.vistas.adeudos.convenioHTML(cv) + '</div></div>'
      : '';

    /* --- Bitácora: todo lo que ha pasado con esta casa, en un solo hilo --- */
    var eventos = [];

    // Mallorca, 14-dic: que se lea qué fue (rentó la casa club, corte de pasto, recargo…), no solo "Cargo"
    var NOMBRE_CARGO = { cuota: 'Cuota', recargo: 'Recargo', extraordinaria: 'Cuota extraordinaria', casaclub: 'Casa club',
      terraza: 'Terraza', limpiezaterraza: 'Limpieza de terraza', pasto: 'Corte de pasto', tag: 'TAG', multa: 'Multa',
      areas: 'Áreas comunes', inicial: 'Saldo anterior' };
    CC.Store.cargos().filter(function (c) { return c.unidadId === u.id; })
      .forEach(function (c) {
        eventos.push({
          fecha: c.fechaVence || (c.periodo + '-01'),
          grupo: 'cargos',
          etiqueta: NOMBRE_CARGO[c.tipo] || 'Cargo',
          tono: c.tipo === 'recargo' || c.tipo === 'multa' ? 'warn' : 'mute',
          titulo: (c.tipo === 'casaclub' ? 'Rentó la casa club: ' : c.tipo === 'terraza' ? 'Rentó la terraza: ' : '') + c.concepto +
            (c.condonado ? ' (condonado)' : ''),
          detalle: 'Se generó por ' + CC.fmt.money2(c.monto) +
            ', con vencimiento el ' + CC.fmt.fecha(c.fechaVence)
        });
      });

    CC.Store.pagos().filter(function (p) { return p.unidadId === u.id; })
      .forEach(function (p) {
        var dp = detPago(p);
        eventos.push({
          fecha: p.fecha,
          etiqueta: 'Pago',
          grupo: 'pagos',
          tono: 'good',
          pagoId: p.id,
          titulo: 'Pagó ' + CC.fmt.money2(p.monto) + ' · folio ' + CC.Comprobantes.folio('P-', p.folio) +
            (p.convenioId ? ' · abono al convenio' : ''),
          detalle: [
            p.metodo,
            p.referencia ? 'referencia ' + p.referencia : '',
            'aplicado a ' + (dp || CC.fmt.periodo(p.periodo)),
            p.nota
          ].filter(Boolean).join(' · ')
        });
      });
    // Los cancelados también se ven, con su motivo: el folio no desaparece
    CC.Store.todosLosPagos().filter(function (p) { return p.unidadId === u.id && p.cancelado; })
      .forEach(function (p) {
        eventos.push({
          fecha: p.fecha,
          etiqueta: 'Pago cancelado',
          grupo: 'pagos',
          tono: 'mute',
          titulo: CC.fmt.money2(p.monto) + ' · folio ' + CC.Comprobantes.folio('P-', p.folio) + ' (no cuenta)',
          detalle: 'Se canceló el ' + CC.fmt.fecha(p.canceladoEl || '') +
            (p.motivoCancelacion ? ': ' + p.motivoCancelacion : '')
        });
      });

    CC.Store.notas().filter(function (n) { return n.unidadId === u.id; })
      .forEach(function (n) {
        eventos.push({
          fecha: n.fecha,
          grupo: 'avisos',
          etiqueta: n.tipo === 'incidencia' ? 'Incidencia' : n.tipo === 'aviso' ? 'Aviso' : 'Gestión',
          tono: n.tipo === 'incidencia' ? 'warn' : 'accent',
          titulo: n.tipo === 'incidencia' ? 'Incidencia reportada' : n.tipo === 'aviso' ? (/^Mensaje por/.test(n.texto || '') ? 'Mensaje enviado' : 'Aviso personal (pendientes de la casa)') : 'Gestión de cobranza',
          detalle: n.texto,
          notaId: n.id
        });
      });

    CC.Model.avisosDe(u.id).forEach(function (a) {
      eventos.push({
        fecha: a.fecha.slice(0, 10),
        etiqueta: 'Aviso',
        grupo: 'avisos',
        tono: 'warn',
        titulo: 'Aviso de adeudo por ' + (a.canal === 'correo' ? 'correo' : 'WhatsApp'),
        detalle: 'Se le avisó que debía ' + CC.fmt.money2(a.saldo) +
          (a.meses > 1 ? ' (' + a.meses + ' meses)' : '') + '.'
      });
    });

    // lo que le falta arreglar ahora mismo (Difusión → Aviso personal)
    (Array.isArray(u.pendientes) ? u.pendientes : []).forEach(function (pe) {
      eventos.push({
        fecha: pe.desde || CC.per.hoyISO(), grupo: 'avisos', etiqueta: 'Le falta', tono: 'warn',
        titulo: pe.texto, detalle: pe.avisado ? 'Se le avisó el ' + CC.fmt.fecha(pe.avisado) : 'Todavía no se le avisa'
      });
    });

    eventos.sort(function (a, b) { return (a.fecha || '') < (b.fecha || '') ? 1 : -1; });
    var filtroH = CC.vistas.unidad._filtroHist || '';
    var cuenta = { '': eventos.length, pagos: 0, cargos: 0, avisos: 0 };
    eventos.forEach(function (e) { cuenta[e.grupo] = (cuenta[e.grupo] || 0) + 1; });
    var todosEventos = eventos;
    if (filtroH) eventos = eventos.filter(function (e) { return e.grupo === filtroH; });

    var bitacora =
      '<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Historial de la casa</h3>' +
      '<span class="eyebrow">' + todosEventos.length + ' movimientos desde ' +
      esc(todosEventos.length ? CC.fmt.periodo(CC.per.de(todosEventos[todosEventos.length - 1].fecha)) : '—') +
      '</span></div>' +
      '<div class="chips noprint" style="padding:0 18px 12px">' +
      [['', 'Todo'], ['avisos', 'Avisos, notas y pendientes'], ['cargos', 'Cargos'], ['pagos', 'Pagos']].map(function (f) {
        return '<button type="button" class="chip' + (filtroH === f[0] ? ' is-on' : '') + '" data-filhist="' + f[0] + '">' +
          esc(f[1]) + ' <small class="muted">' + (cuenta[f[0]] || 0) + '</small></button>';
      }).join('') + '</div>' +
      (eventos.length
        ? '<ol class="bitacora">' + eventos.map(function (e) {
            return '<li class="bitacora__item bitacora__item--' + e.tono + '">' +
              '<div class="bitacora__marca" aria-hidden="true"></div>' +
              '<div class="bitacora__cuerpo">' +
              '<div class="bitacora__cab">' +
              '<span class="pill pill--flat pill--' + (e.tono === 'accent' ? 'mute' : e.tono) + '">' +
              esc(e.etiqueta) + '</span>' +
              '<time class="mono">' + esc(CC.fmt.fecha(e.fecha)) + '</time>' +
              (e.notaId
                ? '<button class="iconbtn noprint" data-delnota="' + esc(e.notaId) + '" title="Borrar nota">' +
                  CC.ui.icono('cerrar', 'i--sm') + '</button>'
                : '') +
              (e.pagoId
                ? '<button class="btn btn--sm btn--ghost noprint bitacora__accion" data-recpago="' + esc(e.pagoId) + '">' +
                  CC.ui.icono('imprimir', 'i--sm') + ' Recibo</button>'
                : '') +
              '</div>' +
              '<p class="bitacora__titulo">' + esc(e.titulo) + '</p>' +
              (e.detalle ? '<p class="bitacora__detalle">' + esc(e.detalle) + '</p>' : '') +
              '</div></li>';
          }).join('') + '</ol>'
        : '<div class="empty"><strong>Sin movimientos</strong>' +
          '<p>Aquí aparecerá todo lo que pase con esta casa: cargos, pagos, ' +
          'llamadas de cobranza e incidencias.</p></div>') +
      '</div>';

    /* La casa en pestañas: Usuarios · Estado de cuenta · Historial · Cargos · Pagos · Facturas. */
    var misFacturas = CC.Store.facturasDe ? CC.Store.facturasDe(u.clave, u.id)
      .slice().sort(function (a, b) { return (a.fecha || '') < (b.fecha || '') ? 1 : (a.fecha === b.fecha ? ((b.recibo || '') > (a.recibo || '') ? 1 : -1) : -1); }) : [];
    var TABS = [['datos', 'Usuarios'], ['estado', 'Estado de cuenta'], ['historial', 'Historial'],
      ['cargos', 'Cargos'], ['pagos', 'Pagos'], ['facturas', 'Facturas', misFacturas.length]];
    var tab = CC.vistas.unidad._tab || 'datos';
    if (!TABS.some(function (t) { return t[0] === tab; })) tab = 'datos';
    var pestanas = '<div class="inf__tabs noprint casa__tabs" role="tablist">' + TABS.map(function (t) {
      return '<button type="button" class="chip' + (t[0] === tab ? ' is-on' : '') + '" data-tabcasa="' + t[0] + '" role="tab">' + esc(t[1]) +
        (t[2] ? ' <em class="chip__n">' + t[2] + '</em>' : '') + '</button>';
    }).join('') + '</div>';

    var pfCasa = perfilDeCasa(u);
    function persona(rol, nombre, tel, correo, quien, badgeHtml) {
      var t = CC.Comprobantes.telWa(tel), m = String(correo || '').indexOf('@') > 0;
      return '<div class="panelbox casa__persona"><div class="panelbox__head"><h3>' + esc(rol) + (badgeHtml ? ' ' + badgeHtml : '') + '</h3>' +
        '<div class="chips noprint">' +
        (t || m ? '<button type="button" class="btn btn--sm" data-mensaje="' + quien + '">' + CC.ui.icono('wa', 'i--sm') + ' Enviar mensaje</button>' : '') +
        '<button type="button" class="btn btn--sm btn--ghost" data-accion="editar">Editar</button></div></div>' +
        '<div class="panelbox__body"><dl class="casa__datos">' +
        '<dt>Nombre</dt><dd>' + (nombre ? esc(nombre) : '<span class="muted">Sin capturar</span>') + '</dd>' +
        '<dt>Celular</dt><dd class="mono">' + (tel ? esc(tel) : '<span class="muted">—</span>') + '</dd>' +
        '<dt>Correo</dt><dd>' + (correo ? esc(correo) : '<span class="muted">—</span>') + '</dd>' +
        '</dl></div></div>';
    }
    var hayResidente = u.inquilino || u.telInquilino || u.emailInquilino;
    var tituloPrincipal = pfCasa.clave === 'residente' ? 'Residente (principal)' : 'Dueño (propietario)';
    var otrosU = Array.isArray(u.otrosUsuarios) ? u.otrosUsuarios : [];
    var bloqueOtros = otrosU.length
      ? '<div class="panelbox" style="margin-top:14px"><div class="panelbox__head"><h3>Otros usuarios registrados</h3>' +
        '<span class="eyebrow">' + otrosU.length + (otrosU.length === 1 ? ' usuario adicional' : ' usuarios adicionales') + '</span></div>' +
        '<div class="tablewrap"><table class="ledger ledger--chico"><thead><tr><th>Nombre</th><th>Perfil</th><th>Tipo</th><th>Correo</th><th>Celular</th></tr></thead><tbody>' +
        otrosU.map(function (ou) {
          var pfO = perfilDeCasa({ perfil: ou.perfil || 'Residente' });
          return '<tr><td>' + esc(ou.nombre || '—') + '</td>' +
            '<td><span class="pill pill--flat ' + pfO.clase + '">' + esc(pfO.texto) + '</span></td>' +
            '<td class="muted">' + esc(ou.tipo || 'Estándar') + '</td>' +
            '<td>' + esc(ou.email || '—') + '</td>' +
            '<td class="mono">' + esc(ou.telefono || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>'
      : '';
    var datos = '<div class="casa__ficha">' +
      '<span><b>Casa</b> ' + esc(u.clave) + '</span>' +
      '<span><b>Perfil</b> <span class="pill pill--flat ' + pfCasa.clase + '">' + esc(pfCasa.texto) + '</span></span>' +
      (hayMetros() ? '<span><b>Superficie</b> ' + esc(u.m2 || u.metros || '') + ' m²</span>' : '') +
      '<span><b>Cuota</b> ' + esc(CC.fmt.money2(cuota)) + '</span>' +
      (u.referencia ? '<span><b>Referencia bancaria</b> ' + esc(u.referencia) + '</span>' : '') +
      '</div>' +
      '<div class="split">' + persona(tituloPrincipal, u.propietario, u.telefono, u.email, 'prop', '<span class="pill pill--flat ' + pfCasa.clase + '">' + esc(pfCasa.texto) + '</span>') +
      (hayResidente ? persona('Arrendatario', u.inquilino, u.telInquilino, u.emailInquilino, 'res')
        : '<div class="panelbox casa__persona"><div class="panelbox__head"><h3>Arrendatario</h3></div><div class="panelbox__body">' +
          '<p class="muted" style="font-size:13px">' + (pfCasa.clave === 'dueno' ? 'Vive el dueño.' : 'Sin arrendatario capturado aparte.') + ' Si la renta, captura al arrendatario con "Editar".</p>' +
          '<button type="button" class="btn btn--sm btn--ghost noprint" data-accion="editar" style="margin-top:8px">Agregar arrendatario</button></div></div>') +
      '</div>' + bloqueOtros;

    var misCargos = CC.Store.cargos().filter(function (c) { return c.unidadId === u.id; })
      .sort(function (a, b) { return a.periodo < b.periodo ? 1 : a.periodo > b.periodo ? -1 : 0; });
    var pendCargo = {};
    (s.lineas || []).forEach(function (l) { if (l.cargo) pendCargo[l.cargo.id] = l.pendiente; });
    var tablaCargos = '<div class="panelbox"><div class="panelbox__head"><h3>Cargos de la casa</h3>' +
      '<button type="button" class="btn btn--sm noprint" data-accion="cargoExtra">' + CC.ui.icono('mas', 'i--sm') + ' Cargo individual</button></div>' +
      '<div class="tablewrap"><table class="ledger"><thead><tr><th>Mes</th><th>Concepto</th><th class="r">Monto</th><th class="r">Falta</th><th class="noprint"></th></tr></thead><tbody>' +
      (misCargos.map(function (c) {
        var falta = pendCargo[c.id];
        return '<tr><td class="mono" style="white-space:nowrap">' + esc(CC.fmt.periodoCorto(c.periodo)) + '</td>' +
          '<td>' + esc(c.concepto) + (c.condonado ? ' <span class="pill pill--flat pill--mute">condonado</span>' : '') + '</td>' +
          '<td class="r">' + esc(CC.fmt.money2(c.monto)) + '</td>' +
          '<td class="r" style="color:' + (falta > 0.005 ? 'var(--crit)' : 'var(--good)') + '">' + (falta > 0.005 ? esc(CC.fmt.money2(falta)) : 'pagado') + '</td>' +
          '<td class="r noprint" style="white-space:nowrap"><button class="linkbtn" data-corcargo="' + esc(c.id) + '">corregir</button> ' +
          '<button class="linkbtn" data-quitacargo="' + esc(c.id) + '" style="color:var(--crit)">quitar</button></td></tr>';
      }).join('') || '<tr><td colspan="5"><div class="empty"><strong>Sin cargos</strong></div></td></tr>') +
      '</tbody></table></div></div>';

    var tablaPagos = CC.HistorialPagos.pestana(u);

    var mv = CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive();
    var deCV = mv ? (mv.ingresos || []).map(function (x, i) { return Object.assign({ ref: 'ing-' + i }, x); }).filter(function (x) { return String(x.casa) === String(u.clave); })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }) : [];
    var conceptoPorId = {};
    deCV.forEach(function (x) { if (x.id && x.concepto) conceptoPorId[x.id] = x.concepto; });

    var aniosFac = {};
    misFacturas.forEach(function (f) { var a = String(f.fecha || '').slice(0, 4); if (a) aniosFac[a] = (aniosFac[a] || 0) + 1; });
    var listaAniosFac = Object.keys(aniosFac).sort().reverse();
    var anioFac = CC.vistas.unidad._anioFac || 'todos';
    if (anioFac !== 'todos' && !aniosFac[anioFac]) anioFac = 'todos';
    var facVisibles = anioFac === 'todos' ? misFacturas : misFacturas.filter(function (f) { return String(f.fecha || '').slice(0, 4) === anioFac; });
    var totalFac = facVisibles.reduce(function (a, f) { return a + (Number(f.monto) || 0); }, 0);
    var barraFac = (listaAniosFac.length > 1 || misFacturas.length > 0)
      ? '<div class="noprint" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:0 18px 12px">' +
        (listaAniosFac.length > 1
          ? '<div class="chips">' +
            '<button type="button" class="chip' + (anioFac === 'todos' ? ' is-on' : '') + '" data-aniofac="todos">Todas <em class="chip__n">' + misFacturas.length + '</em></button>' +
            listaAniosFac.map(function (a) {
              return '<button type="button" class="chip' + (anioFac === a ? ' is-on' : '') + '" data-aniofac="' + esc(a) + '">' + esc(a) + ' <em class="chip__n">' + aniosFac[a] + '</em></button>';
            }).join('') + '</div>'
          : '<div></div>') +
        (misFacturas.length ? CC.ui.cajaBuscar('qFactura', CC.vistas.unidad._buscaFac || '', 'Buscar recibo, concepto, forma o estatus…', 'search--sm') : '') +
        '</div>'
      : '';
    var tablaFacturas = '<div class="panelbox"><div class="panelbox__head"><h3>Facturas de la casa</h3>' +
      '<div class="chips noprint">' +
      (facVisibles.length ? '<span class="muted" id="facResumen" style="font-size:12.5px;align-self:center">' + facVisibles.length + (facVisibles.length === 1 ? ' factura' : ' facturas') + ' · ' + esc(CC.fmt.money2(totalFac)) + '</span>' : '') +
      '<button type="button" class="btn btn--sm" data-nuevafac="' + esc(u.id) + '">' + CC.ui.icono('mas', 'i--sm') + ' Registrar factura</button>' +
      '</div></div>' + barraFac +
      '<div class="tablewrap"><table class="ledger ledger--chico" id="tablaFacturas"><thead><tr>' +
      '<th>Recibo</th><th>Fecha</th><th>Categoría y concepto</th><th>Forma</th><th>Estatus</th><th class="r">Monto</th><th class="noprint"></th>' +
      '</tr></thead><tbody>' +
      facVisibles.map(function (f) {
        var det = f.concepto || (f.cvId && conceptoPorId[f.cvId]) || '';
        var bFac = [f.recibo, f.folioFiscal, CC.fmt.fechaCorta(f.fecha), f.fecha, f.categoria, det, f.forma, f.estatus, f.nota, f.monto].filter(Boolean).join(' ');
        return '<tr data-facrow="' + esc(f.id) + '" data-facbusca="' + esc(bFac) + '" data-facmonto="' + (Number(f.monto) || 0) + '">' +
          '<td class="mono" style="white-space:nowrap">' + esc(f.recibo || '—') +
          (f.folioFiscal ? '<div class="muted mono" style="font-size:10.5px">' + esc(f.folioFiscal) + '</div>' : '') + '</td>' +
          '<td class="mono" style="white-space:nowrap">' + esc(CC.fmt.fechaCorta(f.fecha)) + '</td>' +
          '<td><div class="cellstack"><span>' + esc(f.categoria || '—') + '</span>' +
          (det ? '<small class="muted">' + esc(det) + '</small>' : '') +
          (f.nota ? '<small class="muted">' + esc(f.nota) + '</small>' : '') + '</div></td>' +
          '<td>' + esc(f.forma || '—') + '</td>' +
          '<td>' + pillEstatusFactura(f.estatus) + '</td>' +
          '<td class="r strong">' + esc(CC.fmt.money2(f.monto)) + '</td>' +
          '<td class="r noprint" style="white-space:nowrap"><button class="linkbtn" data-editfac="' + esc(f.id) + '">editar</button></td>' +
          '</tr>';
      }).join('') +
      '<tr id="facVacio"' + (facVisibles.length ? ' hidden' : '') + '><td colspan="7"><div class="empty"><strong>Sin facturas que coincidan</strong>' +
      '<p>Aquí aparecen las facturas de esta casa (las importadas y las que registren).</p></div></td></tr>' +
      '</tbody>' +
      '<tfoot id="facPie"' + (facVisibles.length ? '' : ' hidden') + '><tr><td colspan="5" id="facPieCuenta">' + facVisibles.length + (facVisibles.length === 1 ? ' factura' : ' facturas') + '</td>' +
      '<td class="r" id="facPieTotal">' + esc(CC.fmt.money2(totalFac)) + '</td><td class="noprint"></td></tr></tfoot>' +
      '</table></div></div>';

    var cuerpoTab = tab === 'datos' ? datos
      : tab === 'estado' ? bloqueConvenio + cabecera
      : tab === 'historial' ? bitacora + bloqueReportes(u) + bloqueVisitas(u)
      : tab === 'cargos' ? tablaCargos
      : tab === 'facturas' ? tablaFacturas
      : tablaPagos;

    return '<p class="noprint"><a href="#/unidades" class="btn btn--sm btn--ghost">' +
      CC.ui.icono('volver', 'i--sm') + ' Padrón de casas</a></p>' +
      cifras + CC.CorregirMeses.aviso(u) + pestanas + cuerpoTab;

    /* Las quejas y reportes que ha hecho la casa (buzón) */
    function bloqueReportes(casa) {
      if (!CC.vistas.buzon) return '';
      var l = CC.vistas.buzon.delaCasa(casa.id).slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
      return '<div class="panelbox"><div class="panelbox__head"><h3>Quejas y reportes de la casa</h3>' +
        '<button class="btn btn--sm btn--soft" data-tknuevo="' + esc(casa.id) + '">Anotar reporte</button></div>' +
        (l.length ? '<ul class="reslista">' + l.slice(0, 8).map(function (t) {
          var E = { activo: ['Activo', 'pill--crit'], pendiente: ['En proceso', 'pill--warn'], resuelto: ['Resuelto', 'pill--good'], cancelado: ['Cancelado', 'pill--mute'] }[t.estado] || ['Activo', 'pill--crit'];
          return '<li data-tkver="' + esc(t.id) + '" style="cursor:pointer"><span><b>' + esc(CC.vistas.buzon.folio(t)) + '</b> · ' + esc(t.categoria || '') +
            ' <span class="pill ' + E[1] + '">' + E[0] + '</span><br><small class="muted">' + esc(t.comentario || '') + '</small></span>' +
            '<span class="muted" style="font-size:12px">' + esc(CC.fmt.fecha(String(t.fecha).slice(0, 10))) + '</span></li>';
        }).join('') + '</ul>' : '<div class="empty"><strong>Sin reportes</strong></div>') + '</div>';
    }

    /* Las últimas visitas de la casa, si el condominio lleva el registro */
    function bloqueVisitas(casa) {
      if (!cond.registroVisitas) return '';
      var l = CC.Model.visitasDe(casa.id).slice(0, 6);
      return '<div class="panelbox"><div class="panelbox__head"><h3>Visitas de la casa</h3>' +
        '<a class="btn btn--sm btn--soft" href="#/visitas">Registro de visitas</a></div>' +
        (l.length ? '<ul class="reslista">' + l.map(function (v) {
          return '<li><span><b>' + esc(v.nombre) + '</b> · ' + esc(v.tipo) + '</span><span class="muted mono" style="font-size:12px">' +
            esc(v.estado === 'esperada' ? 'esperada ' + CC.fmt.fecha(v.fecha) : CC.fmt.fecha(v.fecha) + ' ' + (v.entrada || '')) + '</span></li>';
        }).join('') + '</ul>' : '<div class="empty"><strong>Sin visitas registradas</strong></div>') + '</div>';
    }
  },

  montar: function (raiz) {
    raiz.querySelectorAll('[data-corcargo]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad.corregirCargo(b.getAttribute('data-corcargo')); };
    });
    raiz.querySelectorAll('[data-tkver]').forEach(function (el) { el.onclick = function () { CC.vistas.buzon.ver(el.getAttribute('data-tkver')); }; });
    raiz.querySelectorAll('[data-tknuevo]').forEach(function (b) { b.onclick = function () { CC.vistas.buzon.reportar(b.getAttribute('data-tknuevo'), 'administración'); }; });
    raiz.querySelectorAll('[data-tabcasa]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad._tab = b.getAttribute('data-tabcasa'); CC.redibujar(); };
    });
    raiz.querySelectorAll('[data-aniofac]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad._anioFac = b.getAttribute('data-aniofac'); CC.redibujar(); };
    });
    var tblFac = raiz.querySelector('#tablaFacturas');
    if (tblFac) {
      var filtrarFac = function (txt) {
        CC.vistas.unidad._buscaFac = txt;
        var n = 0, suma = 0;
        tblFac.querySelectorAll('tbody tr[data-facrow]').forEach(function (tr) {
          var ok = CC.ui.coincide(tr.getAttribute('data-facbusca'), txt);
          tr.hidden = !ok;
          if (ok) { n++; suma += Number(tr.getAttribute('data-facmonto')) || 0; }
        });
        var vac = tblFac.querySelector('#facVacio'), pie = tblFac.querySelector('#facPie');
        if (vac) vac.hidden = n > 0;
        if (pie) pie.hidden = n === 0;
        var res = raiz.querySelector('#facResumen'), pc = tblFac.querySelector('#facPieCuenta'), pt = tblFac.querySelector('#facPieTotal');
        var etq = n + (n === 1 ? ' factura' : ' facturas');
        if (res) res.textContent = etq + ' · ' + CC.fmt.money2(suma);
        if (pc) pc.textContent = etq;
        if (pt) pt.textContent = CC.fmt.money2(suma);
      };
      CC.ui.conectarBuscar(raiz, 'qFactura', filtrarFac);
      if (CC.vistas.unidad._buscaFac) filtrarFac(CC.vistas.unidad._buscaFac);
    }
    raiz.querySelectorAll('[data-nuevafac]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad.modalFactura(b.getAttribute('data-nuevafac'), null); };
    });
    raiz.querySelectorAll('[data-editfac]').forEach(function (b) {
      b.onclick = function () {
        var f = CC.Store.factura(b.getAttribute('data-editfac'));
        if (f) CC.vistas.unidad.modalFactura(f.unidadId, f.id);
      };
    });
    raiz.querySelectorAll('[data-mensaje]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad.mensaje(b.getAttribute('data-mensaje')); };
    });
    raiz.querySelectorAll('[data-aniopagos]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad._anioPagos = b.getAttribute('data-aniopagos'); CC.redibujar(); };
    });
    raiz.querySelectorAll('[data-filhist]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad._filtroHist = b.getAttribute('data-filhist'); CC.redibujar(); };
    });
    raiz.querySelectorAll('[data-quitacargo]').forEach(function (b) {
      b.onclick = function () { CC.vistas.unidad.quitarCargo(b.getAttribute('data-quitacargo')); };
    });
    CC.Corregir.conectar(raiz);
    CC.CorregirMeses.conectarAviso(raiz);
    raiz.querySelectorAll('[data-histrec]').forEach(function (b) { b.onclick = function () { CC.Vista.recibo('hist', b.getAttribute('data-histrec')); }; });
    raiz.querySelectorAll('[data-corpago]').forEach(function (b) {
      b.onclick = function () { CC.vistas.cobranza.corregirPago(b.getAttribute('data-corpago')); };
    });
    raiz.querySelectorAll('[data-quitapago]').forEach(function (b) {
      b.onclick = function () { CC.Corregir.eliminar('cuota', b.getAttribute('data-quitapago')); };
    });
    raiz.querySelectorAll('[data-recpago]').forEach(function (b) {
      b.onclick = function () { CC.Vista.recibo('cuota', b.getAttribute('data-recpago')); };
    });
    raiz.querySelectorAll('[data-pdfcv]').forEach(function (b) {
      b.onclick = function () { CC.Comprobantes.descargar(CC.Comprobantes.convenio(b.getAttribute('data-pdfcv'))); };
    });
    raiz.querySelectorAll('[data-delnota]').forEach(function (b) {
      b.onclick = function () {
        CC.ui.confirmar('Borrar nota',
          'La nota desaparece del historial de la casa.',
          'Borrar', function () {
            CC.Store.borrarNota(b.getAttribute('data-delnota'));
            CC.ui.toast('Nota borrada');
          }, true);
      };
    });
  },

  /** Anota una llamada, un acuerdo o una incidencia en el historial. */
  avisoPersonal: function (ctx) { CC.PendientesCasa.abrir(ctx.param); },
  /** "Enviar mensaje" al propietario o al residente: por WhatsApp o correo, y queda en el historial. */
  mensaje: function (quien) {
    var esc = CC.ui.esc;
    var id = (location.hash.match(/#\/unidad\/([^/?]+)/) || [])[1];
    var u = CC.Store.unidad(id && decodeURIComponent(id));
    if (!u) return;
    var res = quien === 'res';
    var nombre = res ? u.inquilino : u.propietario;
    var tel = CC.Comprobantes.telWa(res ? u.telInquilino : u.telefono);
    var correo = String((res ? u.emailInquilino : u.email) || '').trim();
    var c = CC.Store.condominio();
    var texto = (nombre ? 'Hola, ' + nombre + '.' : 'Hola, buen día.') + '\n\n\n\n' + (c.administrador || 'La administración') +
      (c.nombre ? '\n' + c.nombre : '');
    CC.ui.modal('Mensaje a ' + (res ? 'el residente' : 'el propietario') + ' · casa ' + u.clave,
      '<label class="field"><span class="field__lab">Mensaje</span><textarea class="input" id="mTexto" rows="9">' + esc(texto) + '</textarea></label>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="mCerrar">Cancelar</button>' +
      (correo.indexOf('@') > 0 ? '<button type="button" class="btn btn--soft" id="mCorreo">Mandar por correo</button>' : '') +
      (tel ? '<button type="button" class="btn" id="mWa">' + CC.ui.icono('wa', 'i--sm') + ' Mandar por WhatsApp</button>' : '') +
      '</div><p class="field__hint">Queda anotado en el historial de la casa.</p>',
      function (cuerpo) {
        var q = function (x) { return cuerpo.querySelector('#' + x); };
        var area = q('mTexto');
        var linea = (nombre ? 'Hola, ' + nombre + '.' : 'Hola, buen día.').length + 2;
        setTimeout(function () { area.focus(); area.setSelectionRange(linea, linea); }, 0);
        function anotar(medio) {
          CC.Store.agregarNota({ unidadId: u.id, tipo: 'aviso', fecha: CC.per.hoyISO(),
            texto: 'Mensaje por ' + medio + ' a ' + (nombre || (res ? 'el residente' : 'el propietario')) + ': ' +
              area.value.replace(/\s+/g, ' ').trim().slice(0, 400) });
          CC.ui.cerrarModal();
          CC.ui.toast('Quedó anotado en el historial de la casa ' + u.clave, 'good');
        }
        q('mCerrar').onclick = CC.ui.cerrarModal;
        if (q('mWa')) q('mWa').onclick = function () {
          window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(area.value), '_blank', 'noopener');
          anotar('WhatsApp');
        };
        if (q('mCorreo')) q('mCorreo').onclick = function () {
          window.location.href = 'mailto:' + encodeURIComponent(correo) + '?subject=' +
            encodeURIComponent('Casa ' + u.clave + (c.nombre ? ' — ' + c.nombre : '')) + '&body=' + encodeURIComponent(area.value);
          anotar('correo');
        };
      });
  },
  nota: function (ctx) {
    var u = CC.Store.unidad(ctx.param);
    if (!u) return;
    var esc = CC.ui.esc;

    CC.ui.modal('Anotar en el historial de ' + u.clave,
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Tipo</span>' +
      '<select class="input" id="nTipo">' +
      '<option value="gestion">Gestión de cobranza</option>' +
      '<option value="incidencia">Incidencia</option>' +
      '</select></label>' +
      '<label class="field"><span class="field__lab">Fecha</span>' +
      '<input class="input" id="nFecha" type="date" value="' + esc(CC.per.hoyISO()) + '"></label>' +
      '</div>' +
      '<label class="field" style="margin-top:14px"><span class="field__lab">Qué pasó</span>' +
      '<textarea class="input" id="nTexto" rows="5" ' +
      'placeholder="Se le llamó, quedó de pagar el viernes. / Reportó una fuga en el patio."></textarea>' +
      '<span class="field__hint">Queda en el historial de la casa, con fecha. Sirve de constancia.</span></label>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="nCancel">Cancelar</button>' +
      '<button type="button" class="btn" id="nOk">Guardar nota</button>' +
      '</div>',
      function (cuerpo) {
        cuerpo.querySelector('#nCancel').onclick = CC.ui.cerrarModal;
        cuerpo.querySelector('#nOk').onclick = function () {
          var texto = cuerpo.querySelector('#nTexto').value.trim();
          if (!texto) { CC.ui.toast('Escribe qué pasó', 'crit'); return; }
          CC.Store.agregarNota({
            unidadId: u.id,
            tipo: cuerpo.querySelector('#nTipo').value,
            fecha: cuerpo.querySelector('#nFecha').value || CC.per.hoyISO(),
            texto: texto
          });
          CC.ui.cerrarModal();
          CC.ui.toast('Anotado en el historial', 'good');
        };
      });
  },

  pagoUnidad: function (ctx) { CC.vistas.cobranza.formularioPago(ctx.param, ctx.periodo); },
  editar: function (ctx) { formularioUnidad(CC.Store.unidad(ctx.param)); },
  imprimir: function () { CC.Vista.pantalla(); },

  /** Un cargo que no es la cuota (la renta de la casa club, una multa) va al estado de cuenta de la casa. */
  cargoExtra: function (ctx) {
    var esc = CC.ui.esc;
    var u = CC.Store.unidad(ctx.param);
    if (!u) return;
    // Los mismos que tenían en CondoVive (cuotas individuales); en Reportes salen como su propio concepto
    var TIPOS = [['casaclub', 'Renta de la casa club'], ['terraza', 'Renta de terraza'], ['limpiezaterraza', 'Limpieza de terraza'],
      ['pasto', 'Corte de pasto'], ['tag', 'TAG'], ['multa', 'Multa'], ['recargo', 'Recargo'], ['areas', 'Áreas comunes'],
      ['extraordinaria', 'Cuota extraordinaria'], ['otro', 'Otro cargo']];
    var meses = CC.Model.periodos().slice();
    if (meses.indexOf(ctx.periodo) < 0) meses.push(ctx.periodo);
    meses.sort().reverse();
    // Mallorca, 14-dic-2026: sin "Concepto" (sale solo de "Qué es" y el mes). Lo que pague se registra
    // en "Registrar pago", donde sale cada cosa con su concepto.
    CC.ui.modal('Cargo individual — casa ' + u.clave,
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Qué es</span><select class="input" id="xTipo">' +
      TIPOS.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span class="field__lab">Monto</span><input class="input num" id="xMonto" type="text" inputmode="decimal" data-monto></label>' +
      '<label class="field" id="xOtroWrap" style="grid-column:1/-1" hidden><span class="field__lab">¿Qué se le cobra?</span>' +
      '<input class="input" id="xOtro" placeholder="Por ejemplo: reposición de control del portón"></label>' +
      '<label class="field"><span class="field__lab">Mes</span><select class="input" id="xMes">' +
      meses.map(function (p) { return '<option value="' + p + '"' + (p === ctx.periodo ? ' selected' : '') + '>' + esc(CC.fmt.periodo(p)) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span class="field__lab">Vence</span><input class="input" id="xVence" type="date" value="' + esc(CC.per.hoyISO()) + '"></label>' +
      '</div>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="xCerrar">Cancelar</button>' +
      '<button type="button" class="btn" id="xOk">Cargar a la casa</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        var nombres = {};
        TIPOS.forEach(function (t) { nombres[t[0]] = t[1]; });
        function alCambiarTipo() {
          q('xOtroWrap').hidden = q('xTipo').value !== 'otro';
          if (!q('xOtroWrap').hidden) q('xOtro').focus();
        }
        q('xTipo').onchange = alCambiarTipo;
        if (ctx.tipo && nombres[ctx.tipo]) {   // desde Reportes → Recargos: "Poner recargo"
          q('xTipo').value = ctx.tipo;
          setTimeout(function () { q('xMonto').focus(); }, 0);
        }
        alCambiarTipo();
        q('xCerrar').onclick = CC.ui.cerrarModal;
        q('xOk').onclick = function () {
          var monto = Number(q('xMonto').value);
          var tipo = q('xTipo').value, mes = q('xMes').value;
          if (!(monto > 0)) { CC.ui.toast('Escribe el monto', 'crit'); return; }
          var que = tipo === 'otro' ? q('xOtro').value.trim() : nombres[tipo];
          if (!que) { CC.ui.toast('Escribe qué se le cobra', 'crit'); q('xOtro').focus(); return; }
          var hoy = CC.per.hoyISO();
          var cerrado = [mes].filter(function (x) { return CC.Store.mesCerrado(x); })[0];
          if (cerrado) { CC.ui.toast('El mes de ' + CC.fmt.periodo(cerrado) + ' ya está cerrado. Elige otro mes o pide al comité que lo reabra.', 'crit'); return; }
          CC.Store.agregarCargo({
            unidadId: u.id, periodo: mes, tipo: tipo,
            concepto: que + ' — ' + CC.fmt.periodo(mes), monto: monto, fechaVence: q('xVence').value || hoy
          });
          CC.ui.cerrarModal();
          CC.ui.toast(CC.fmt.money2(monto) + ' cargados a la casa ' + u.clave, 'good');
        };
      });
  },

  /** Corregir un cargo: un recargo de más, un monto mal capturado. Queda constancia. */
  corregirCargo: function (cargoId) {
    var esc = CC.ui.esc;
    var c = CC.Store.cargo(cargoId);
    if (!c) return;
    var esRecargo = c.tipo === 'recargo';
    var meses = CC.Model.periodos().slice();
    if (meses.indexOf(c.periodo) < 0) meses.push(c.periodo);
    meses.sort().reverse();
    CC.ui.modal('Corregir cargo',
      '<p class="field__hint" style="margin-bottom:12px">' + esc(c.concepto) + ' · ' + esc(CC.fmt.periodo(c.periodo)) + '</p>' +
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Concepto</span><input class="input" id="kConcepto" value="' + esc(c.concepto) + '"></label>' +
      '<label class="field"><span class="field__lab">Monto</span><input class="input num" id="kMonto" type="text" inputmode="decimal" data-monto value="' + esc(c.monto) + '"></label>' +
      '<label class="field"><span class="field__lab">Mes</span><select class="input" id="kMes">' + meses.map(function (p) {
        return '<option value="' + p + '"' + (p === c.periodo ? ' selected' : '') + '>' + esc(CC.fmt.periodo(p)) + (CC.Store.mesCerrado(p) ? ' (cerrado)' : '') + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span class="field__lab">Vence</span><input class="input" id="kVence" type="date" value="' + esc(c.fechaVence || '') + '"></label>' +
      '</div>' +
      (esRecargo && c.auto ? '<p class="field__hint" style="margin-top:10px">Este recargo lo pone el sistema. Si lo corriges o lo condonas, ya no lo vuelve a calcular.</p>' : '') +
      ((c.historial || []).length ? '<details class="historial"><summary>' + c.historial.length + ' cambios</summary><ul>' +
        c.historial.map(function (h) {
          return '<li><span class="mono">' + esc(CC.fmt.fecha(h.fecha)) + '</span> antes: ' +
            esc(Object.keys(h.antes).map(function (k) { return k + ' = ' + h.antes[k]; }).join(' · ')) + '</li>';
        }).join('') + '</ul></details>' : '') +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="kQuitar" style="color:var(--crit)">Quitar</button>' +
      '<button type="button" class="btn btn--ghost" id="kCondonar" style="margin-right:auto">Condonar</button>' +
      '<button type="button" class="btn btn--ghost" id="kCerrar">Cerrar</button>' +
      '<button type="button" class="btn" id="kOk">Guardar</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('kCerrar').onclick = CC.ui.cerrarModal;
        q('kCondonar').onclick = function () {
          CC.ui.pedirTexto('Condonar cargo', 'El cargo queda en $0 y a la vista, con el motivo. ¿Por qué se condona?', 'Condonar', function (motivo) {
            CC.Store.condonarCargo(c.id, motivo);
            CC.ui.toast('Cargo condonado', 'good');
          });
        };
        q('kQuitar').onclick = function () { CC.vistas.unidad.quitarCargo(c.id); };
        q('kOk').onclick = function () {
          var monto = Number(q('kMonto').value);
          if (!(monto >= 0)) { CC.ui.toast('Revisa el monto', 'crit'); return; }
          var mes = q('kMes').value;
          if (mes !== c.periodo && CC.Store.mesCerrado(mes)) {
            CC.ui.toast('El mes de ' + CC.fmt.periodo(mes) + ' ya está cerrado. Elige otro mes o pide al comité que lo reabra.', 'crit'); return;
          }
          var cambios = { concepto: q('kConcepto').value.trim() || c.concepto, monto: monto };
          if (mes !== c.periodo) {
            cambios.periodo = mes;
            // si el concepto dice el mes ("Renta de la casa club — Diciembre 2026"), se cambia también
            var viejo = CC.fmt.periodo(c.periodo);
            if (cambios.concepto.indexOf(viejo) >= 0) cambios.concepto = cambios.concepto.replace(viejo, CC.fmt.periodo(mes));
          }
          if (q('kVence').value && q('kVence').value !== c.fechaVence) cambios.fechaVence = q('kVence').value;
          CC.Store.editarCargo(c.id, cambios);
          CC.ui.cerrarModal();
          CC.ui.toast('Cargo corregido; el cambio queda anotado', 'good');
        };
      });
  },

  /** Mallorca, 14-dic: quitar un cargo puesto por error (la renta, un TAG, un recargo…). Queda en la bitácora. */
  quitarCargo: function (cargoId) {
    var c = CC.Store.cargo(cargoId);
    if (!c) return;
    if (CC.Store.mesCerrado(c.periodo)) {
      CC.ui.toast('El mes de ' + CC.fmt.periodo(c.periodo) + ' ya está cerrado: pide al comité que lo reabra para quitarlo.', 'crit'); return;
    }
    var nombre = c.concepto + ' (' + CC.fmt.money2(c.monto) + ')';
    // un recargo que calcula el sistema volvería a salir si se borra: se condona (queda en $0)
    if (c.tipo === 'recargo' && c.auto && !c.manual) {
      CC.ui.confirmar('Quitar el recargo', 'Este recargo lo calcula el programa solo; para que no vuelva a salir queda en $0 ' +
        'con la nota "condonado". ' + nombre, 'Quitar', function () {
          CC.Store.condonarCargo(c.id, 'Quitado desde la casa');
          CC.ui.toast('Recargo quitado', 'good');
          if (CC.redibujar) CC.redibujar();
        }, true);
      return;
    }
    CC.ui.confirmar('Quitar el cargo', 'Se quita del estado de cuenta de la casa y su saldo se recalcula: ' + nombre +
      '. Queda anotado en la bitácora quién lo quitó.', 'Quitar', function () {
        CC.Store.borrarCargo(c.id);
        CC.ui.toast('Cargo quitado de la casa', 'good');
        if (CC.redibujar) CC.redibujar();
      }, true);
  },

  archivos: function (ctx) { CC.Adjuntos.ventana('casa', ctx.param); },

  /** Estado de cuenta en PDF de tal mes a tal mes, para bajarlo o mandarlo al vecino. */
  estadoCuenta: function (ctx) {
    var esc = CC.ui.esc;
    var u = CC.Store.unidad(ctx.param);
    if (!u) return;
    var meses = CC.Model.periodos().slice().sort();
    var hasta = ctx.periodo, desde = meses[0] || ctx.periodo;
    var opciones = function (sel) {
      return meses.map(function (p) { return '<option value="' + p + '"' + (p === sel ? ' selected' : '') + '>' + esc(CC.fmt.periodo(p)) + '</option>'; }).join('');
    };
    CC.ui.modal('Estado de cuenta — casa ' + u.clave,
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Desde</span><select class="input" id="ecDesde">' + opciones(desde) + '</select></label>' +
      '<label class="field"><span class="field__lab">Hasta</span><select class="input" id="ecHasta">' + opciones(hasta) + '</select></label>' +
      '</div>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="ecCerrar">Cerrar</button>' +
      '<button type="button" class="btn btn--soft" id="ecWa">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp o correo</button>' +
      '<button type="button" class="btn" id="ecPdf">' + CC.ui.icono('imprimir', 'i--sm') + ' Descargar PDF</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        var rango = function () {
          var a = q('ecDesde').value, b = q('ecHasta').value;
          return a <= b ? [a, b] : [b, a];
        };
        q('ecCerrar').onclick = CC.ui.cerrarModal;
        q('ecPdf').onclick = function () { var r = rango(); CC.Comprobantes.descargar(CC.Comprobantes.estadoCuenta(u.id, r[0], r[1])); };
        q('ecWa').onclick = function () { var r = rango(); CC.EstadosCuenta.abrir(u.id, r[0], r[1]); };
      });
  },

  /** Registrar o actualizar una factura de la casa (estatus de timbrado, folio fiscal / UUID, nota). */
  modalFactura: function (unidadId, facturaId) {
    var esc = CC.ui.esc;
    var fac = facturaId ? CC.Store.factura(facturaId) : null;
    var u = (unidadId && CC.Store.unidad(unidadId)) || (fac && CC.Store.unidades().filter(function (x) { return String(x.clave) === String(fac.casa); })[0]);
    if (!u && !fac) return;
    var claveCasa = u ? u.clave : fac.casa;
    var estados = ['Timbrado manual · En espera', 'Timbrada', 'En espera', 'Cancelada'];
    if (fac && fac.estatus && estados.indexOf(fac.estatus) < 0) estados.unshift(fac.estatus);
    var formas = ['Transferencia', 'Efectivo', 'Depósito', 'Cheque', 'Tarjeta'];
    if (fac && fac.forma && formas.indexOf(fac.forma) < 0) formas.push(fac.forma);
    CC.ui.modal((fac ? 'Editar factura' : 'Registrar factura') + (claveCasa ? ' — casa ' + claveCasa : ''),
      '<div class="formgrid">' +
      '<label class="field"><span class="field__lab">Recibo / folio</span><input class="input mono" id="facRec" value="' + esc(fac ? fac.recibo || '' : '') + '" placeholder="A-1271"></label>' +
      '<label class="field"><span class="field__lab">Fecha</span><input class="input" id="facFe" type="date" value="' + esc(fac ? fac.fecha || CC.per.hoyISO() : CC.per.hoyISO()) + '"></label>' +
      '<label class="field"><span class="field__lab">Categoría</span><input class="input" id="facCat" value="' + esc(fac ? fac.categoria || '' : 'Mantenimiento') + '" placeholder="Mantenimiento, TAG…"></label>' +
      '<label class="field"><span class="field__lab">Monto</span><input class="input num" id="facMo" type="text" inputmode="decimal" data-monto value="' + esc(fac ? fac.monto : '') + '"></label>' +
      '<label class="field"><span class="field__lab">Forma de pago</span><select class="input" id="facFo">' +
      formas.map(function (o) { return '<option' + (fac && fac.forma === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span class="field__lab">Estatus de facturación</span><select class="input" id="facEs">' +
      estados.map(function (o) { return '<option' + (fac && fac.estatus === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Concepto (opcional)</span><input class="input" id="facCon" value="' + esc(fac ? fac.concepto || '' : '') + '" placeholder="Mantenimiento enero 2027"></label>' +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Folio fiscal / UUID (opcional)</span><input class="input mono" id="facUuid" value="' + esc(fac ? fac.folioFiscal || '' : '') + '" placeholder="Se llena al timbrar la factura"></label>' +
      '<label class="field" style="grid-column:1/-1"><span class="field__lab">Nota (opcional)</span><input class="input" id="facNota" value="' + esc(fac ? fac.nota || '' : '') + '"></label>' +
      '</div>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" id="facCerrar">Cancelar</button>' +
      '<button type="button" class="btn" id="facOk">Guardar</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('facCerrar').onclick = CC.ui.cerrarModal;
        q('facOk').onclick = function () {
          var monto = Number(q('facMo').value);
          if (!(monto > 0)) { CC.ui.toast('Escribe el monto de la factura', 'crit'); return; }
          var datos = {
            recibo: q('facRec').value.trim(),
            fecha: q('facFe').value || CC.per.hoyISO(),
            categoria: q('facCat').value.trim() || 'Mantenimiento',
            monto: monto,
            forma: q('facFo').value,
            estatus: q('facEs').value,
            concepto: q('facCon').value.trim(),
            folioFiscal: q('facUuid').value.trim(),
            nota: q('facNota').value.trim()
          };
          if (fac) {
            CC.Store.actualizarFactura(fac.id, datos);
            CC.ui.toast('Factura actualizada', 'good');
          } else {
            CC.Store.agregarFactura(Object.assign(datos, {
              casa: claveCasa || '',
              unidadId: u ? u.id : null,
              origen: 'manual'
            }));
            CC.ui.toast('Factura registrada', 'good');
          }
          CC.ui.cerrarModal();
        };
      });
  },

  /** Aviso de adeudo por WhatsApp o correo, con el saldo real de la casa. */
  recordatorio: function (ctx) { CC.vistas.adeudos.avisarUna(ctx.param, ctx.periodo); },
  convenio: function (ctx) {
    var cv = CC.Model.convenioDe(ctx.param);
    if (cv) CC.vistas.adeudos.verConvenio(cv.convenio.id);
    else CC.vistas.adeudos.convenio(ctx.param, ctx.periodo);
  }
};
