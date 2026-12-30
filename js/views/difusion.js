/* views/difusion.js — avisos a los residentes, por correo o por WhatsApp.
 *
 * Sin servidor de correo, la aplicacion no puede enviar por su cuenta: prepara
 * el mensaje y lo entrega al correo que la persona ya usa (Gmail, Outlook),
 * con los destinatarios en copia oculta. Tambien deja copiar la lista y el
 * texto para pegarlos donde sea.
 *
 * Lo que se manda queda registrado, para que despues se pueda comprobar que el
 * aviso si se circulo — que es la mitad de los pleitos en un condominio.
 */
window.CC = window.CC || {};
CC.vistas = CC.vistas || {};

var GRUPOS = [
  ['todos', 'Todas las casas'],
  ['deudores', 'Solo las que deben'],
  ['corriente', 'Solo las que están al corriente']
];

var PLANTILLAS = {
  aviso: {
    nombre: 'Aviso general',
    asunto: 'Aviso — {condominio}',
    cuerpo: 'Estimados vecinos:\n\n[Escribe aquí el aviso]\n\nQuedamos atentos a cualquier duda.\n\n{administrador}\n{condominio}'
  },
  asamblea: {
    nombre: 'Convocatoria a asamblea',
    asunto: 'Convocatoria a asamblea — {condominio}',
    cuerpo: 'Estimados vecinos:\n\nSe convoca a asamblea el [día] de [mes] a las [hora] en [lugar].\n\nOrden del día:\n1. Lectura del estado financiero\n2. [Punto a tratar]\n3. Asuntos generales\n\nSu asistencia es importante para que haya quórum.\n\n{administrador}\n{condominio}'
  },
  cobranza: {
    nombre: 'Recordatorio de cuota',
    asunto: 'Recordatorio de cuota — {condominio}',
    cuerpo: 'Estimados vecinos:\n\nLes recordamos que la cuota de mantenimiento de {periodo} vence el día {vencimiento}. Les recordamos que {recargo}.\n\nPueden pagar por transferencia a:\n{cuenta}\n\nPor favor envíen su comprobante para aplicarlo el mismo día. Si ya realizaron su pago, hagan caso omiso de este mensaje.\n\n{administrador}\n{condominio}'
  },
  corte: {
    nombre: 'Corte de servicio o mantenimiento',
    asunto: 'Mantenimiento programado — {condominio}',
    cuerpo: 'Estimados vecinos:\n\nEl [día] de [hora] a [hora] se realizará [trabajo]. Durante ese lapso [qué servicio se interrumpe].\n\nAgradecemos su comprensión.\n\n{administrador}\n{condominio}'
  }
};

/* Estado de pantalla: no se guarda, es la redaccion en curso. */
var PESTANAS_DIF = [['estado', 'Estado de cuenta'], ['casa', 'Aviso a una casa'], ['financiero', 'Estado financiero'], ['mensaje', 'Mensaje a los vecinos'], ['enviados', 'Ya enviados']];
var borrador = { adjuntos: [], grupo: 'todos', aQuien: 'todos', plantilla: 'aviso', asunto: null, cuerpo: null };

function destinatarios(grupo, periodo) {
  return CC.Model.padron(periodo).filter(function (x) {
    if (grupo === 'deudores') return x.situacion.saldo > 0.005;
    if (grupo === 'corriente') return x.situacion.saldo <= 0.005;
    return true;
  });
}

/* Mallorca, 22-dic-2026: "en difusión faltó el perfil de residentes". Son los mismos perfiles que se ven en Casas. */
var A_QUIEN = [['todos', 'Todos'], ['dueno', 'Dueños'], ['residente', 'Residentes'], ['arrendatario', 'Arrendatarios']];

/** Las personas de una casa con su perfil: la principal, el arrendatario y los demás usuarios registrados. */
function personasDe(u) {
  var clave = perfilDeCasa(u).clave;
  // si el arrendatario está capturado aparte, la persona principal es el dueño
  if (clave === 'desocupada' || (clave === 'arrendatario' && u.inquilino)) clave = 'dueno';
  var l = [{ unidad: u, perfil: clave, nombre: u.propietario || '', tel: u.telefono, correo: u.email, campoTel: 'telefono', campoCorreo: 'email' }];
  if (u.inquilino || u.telInquilino || u.emailInquilino) l.push({ unidad: u, perfil: 'arrendatario', nombre: u.inquilino || '', tel: u.telInquilino, correo: u.emailInquilino, campoTel: 'telInquilino', campoCorreo: 'emailInquilino' });
  (u.otrosUsuarios || []).forEach(function (o) {
    l.push({ unidad: u, perfil: perfilDeCasa({ perfil: o.perfil || 'Residente' }).clave, nombre: o.nombre || '', tel: o.telefono, correo: o.email });
  });
  return l;
}
function personasDeLista(lista, aQuien) {
  aQuien = aQuien || borrador.aQuien || 'todos';
  return lista.reduce(function (a, x) { return a.concat(personasDe(x.unidad)); }, []).filter(function (p) { return aQuien === 'todos' || p.perfil === aQuien; });
}

/** Teléfono a como lo pide wa.me (52 + 10 dígitos), o '' si no se ve completo. */
function telWhatsApp(t) {
  var d = String(t || '').replace(/\D/g, '');
  if (d.length === 10) return '52' + d;
  if (d.length === 13 && d.indexOf('521') === 0) return '52' + d.slice(3);
  return d.length === 12 && d.indexOf('52') === 0 ? d : '';
}

/** Los WhatsApp de la lista (Mallorca, 13-nov: "difusión por WhatsApp"), uno por persona. */
function whatsappsDe(lista, aQuien) {
  return personasDeLista(lista, aQuien).map(function (p) { return { unidad: p.unidad, nombre: p.nombre, perfil: p.perfil, tel: telWhatsApp(p.tel) }; });
}

/** Los correos de la lista, sin repetir, del perfil elegido. */
function correosDe(lista, aQuien) {
  var vistos = {};
  personasDeLista(lista, aQuien).forEach(function (p) {
    var c = String(p.correo || '').trim();
    if (c.indexOf('@') > 0) vistos[c.toLowerCase()] = 1;
  });
  return Object.keys(vistos);
}

/** Casas de la lista a las que no les llega: tienen a alguien de ese perfil, pero sin correo. */
function sinCorreoDe(lista, aQuien) {
  return lista.filter(function (x) { return personasDeLista([x], aQuien).length && !correosDe([x], aQuien).length; });
}

/** Sustituye las llaves de la plantilla por los datos reales del condominio. */
function rellenar(texto, periodo) {
  var c = CC.Store.condominio();
  return String(texto)
    .replace(/\{condominio\}/g, c.nombre || 'el condominio')
    .replace(/\{administrador\}/g, c.administrador || 'La administración')
    .replace(/\{periodo\}/g, CC.fmt.periodo(periodo))
    .replace(/\{vencimiento\}/g, c.diaVencimiento)
    .replace(/\{mora\}/g, c.tasaMoraMensual)
    .replace(/\{recargo\}/g, CC.Model.textoRecargo())
    .replace(/\{cuenta\}/g, c.cuenta || '[capturar la cuenta en Ajustes]');
}

/** Los archivos que lleva el mensaje; si ya se quitaron del programa, no salen. */
function adjuntosDif() { return borrador.adjuntos.map(CC.Adjuntos.uno).filter(Boolean); }
/** Copia los archivos del mensaje antes de abrir el chat o el correo. */
function conAdjuntos(abrir) {
  var l = adjuntosDif();
  if (!l.length) { abrir(); return; }
  CC.Adjuntos.copiar(l).then(function (r) { return Promise.resolve(abrir(r)).then(function (w) { return [r, w]; }); }).then(function (x) {
    var r = x[0];
    if (x[1] && x[1].pegado) { CC.ui.toast('El archivo ya está puesto en el chat: revísalo y toca enviar', 'good'); return; }
    CC.ui.toast(r && r.copiado ? 'Archivos copiados: da Ctrl + V para adjuntarlos' : 'Adjunta los archivos: ' + l.map(function (a) { return a.nombre; }).join(', '), r && r.copiado ? 'good' : 'warn');
  });
}

CC.vistas.difusion = {
  titulo: 'Difusión',
  pestana: 'estado',
  sub: function (ctx) {
    if (this.pestana !== 'mensaje') return 'Estados de cuenta, avisos y mensajes, por WhatsApp o por correo';
    var n = correosDe(destinatarios(borrador.grupo, ctx.periodo)).length;
    return n + (n === 1 ? ' correo disponible' : ' correos disponibles') + ' en el grupo elegido';
  },
  acciones: function () { return []; },

  render: function (ctx) {
    var esc = CC.ui.esc;
    var unidades = CC.Store.unidades();

    if (!unidades.length) {
      return '<div class="panelbox"><div class="empty">' +
        '<strong>Todavía no hay residentes</strong>' +
        '<p>Captura las casas con su correo para poder mandarles avisos.</p>' +
        '<a class="btn" href="#/unidades" style="margin-top:8px">Ir a casas</a></div></div>';
    }

    var pes = this.pestana, tabs = '<div class="inf__tabs noprint" role="tablist">' + PESTANAS_DIF.map(function (t) {
      return '<button type="button" class="chip' + (t[0] === pes ? ' is-on' : '') + '" role="tab" aria-selected="' + (t[0] === pes) + '" data-difpes="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    if (pes === 'estado') return tabs + CC.EstadosCuenta.render(ctx);
    if (pes === 'casa') return tabs + CC.PendientesCasa.render();
    if (pes === 'financiero') return tabs + CC.EstadoFinanciero.render(ctx);

    var elegidos = destinatarios(borrador.grupo, ctx.periodo);
    var correos = correosDe(elegidos);
    elegidos = elegidos.filter(function (x) { return personasDeLista([x]).length; });
    var cuantos = function (k) { return personasDeLista(destinatarios(borrador.grupo, ctx.periodo), k).length; };
    var sinCorreo = sinCorreoDe(elegidos, borrador.aQuien);

    var plantilla = PLANTILLAS[borrador.plantilla];
    var asunto = borrador.asunto !== null ? borrador.asunto : rellenar(plantilla.asunto, ctx.periodo);
    var cuerpo = borrador.cuerpo !== null ? borrador.cuerpo : rellenar(plantilla.cuerpo, ctx.periodo);

    var out = [];
    if (pes === 'mensaje') {
    out.push('<div class="note"><div>' +
      '<strong>La aplicación no manda el correo por su cuenta.</strong> Prepara el mensaje y lo abre ' +
      'en el correo que ya usas, con los vecinos en copia oculta para que nadie vea las direcciones ' +
      'de los demás. Así sale desde tu cuenta de siempre y queda en tus enviados.' +
      '</div></div>');

    /* --- A quién --- */
    out.push('<div class="panelbox">' +
      '<div class="panelbox__head"><h3>A quién le llega</h3>' +
      '<span class="eyebrow">' + elegidos.length + (elegidos.length === 1 ? ' casa · ' : ' casas · ') + correos.length + (correos.length === 1 ? ' correo' : ' correos') + '</span></div>' +
      '<div class="panelbox__body stack">' +
      '<div class="chips">' + GRUPOS.map(function (g) {
        return '<button class="chip' + (borrador.grupo === g[0] ? ' is-on' : '') + '" data-grupo="' + g[0] + '">' +
          esc(g[1]) + '</button>';
      }).join('') + '</div>' +
      '<div class="chips"><span class="field__lab" style="align-self:center;margin-right:4px">Les llega a</span>' +
      A_QUIEN.map(function (a) {
        return '<button class="chip' + (borrador.aQuien === a[0] ? ' is-on' : '') + '" data-aquien="' + a[0] + '">' + esc(a[1]) + ' <em class="chip__n">' + cuantos(a[0]) + '</em></button>';
      }).join('') + '</div>' +
      (sinCorreo.length
        ? '<div class="note note--demo"><div><strong>' + sinCorreo.length +
          (sinCorreo.length === 1 ? ' casa no tiene correo' : ' casas no tienen correo') + ':</strong> ' +
          esc(sinCorreo.map(function (x) { return x.unidad.clave; }).join(', ')) +
          '. No les va a llegar. Captúralo en Casas.</div></div>'
        : '') +
      '</div></div>');

    /* --- Mensaje --- */
    out.push('<div class="panelbox">' +
      '<div class="panelbox__head"><h3>El mensaje</h3>' +
      '<div class="chips">' + Object.keys(PLANTILLAS).map(function (k) {
        return '<button class="chip' + (borrador.plantilla === k ? ' is-on' : '') + '" data-plantilla="' + k + '">' +
          esc(PLANTILLAS[k].nombre) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="panelbox__body stack">' +
      '<label class="field"><span class="field__lab">Asunto</span>' +
      '<input class="input" id="dAsunto" value="' + esc(asunto) + '"></label>' +
      '<label class="field"><span class="field__lab">Mensaje</span>' +
      '<textarea class="input" id="dCuerpo" rows="12">' + esc(cuerpo) + '</textarea>' +
      '<span class="field__hint">Se guarda lo que escribas al cambiar de grupo. Elegir otra plantilla lo reemplaza.</span></label>' +
      '<div><span class="field__lab">Archivos adjuntos (opcional)</span>' +
      (adjuntosDif().length ? '<div class="chips" style="margin:6px 0 8px">' + adjuntosDif().map(function (a) {
        return '<span class="chip">' + esc(a.nombre) + ' <button type="button" class="iconbtn" title="Quitar de este mensaje" aria-label="Quitar ' + esc(a.nombre) + '" data-difquita="' + esc(a.id) + '">' + CC.ui.icono('cerrar', 'i--sm') + '</button></span>';
      }).join('') + '<button type="button" class="btn btn--sm btn--ghost" id="dCopiarArch">Copiar los archivos</button></div>' : '') + CC.Adjuntos.zona('dArch', 'Adjuntar un archivo a este mensaje') +
      (adjuntosDif().length ? '<p class="field__hint" style="margin-top:6px">' + (CC.Correo.puede() ? 'Por correo van adjuntos. En WhatsApp se ponen solos en el chat; si no aparecen, da <strong>Ctrl + V</strong>.' : 'Al abrir el correo o el chat quedan copiados: da <strong>Ctrl + V</strong> ahí para adjuntarlos.') + '</p>' : '') + '</div>' +
      '<div class="formrow">' +
      '<button class="btn" id="dAbrir"' + (correos.length ? '' : ' disabled') + '>' + (CC.Correo.puede() ? 'Mandar por correo' : 'Abrir en mi correo') + '</button>' +
      '<button class="btn btn--ghost" id="dCopiarCorreos"' + (correos.length ? '' : ' disabled') + '>Copiar las direcciones</button>' +
      '<button class="btn btn--ghost" id="dCopiarTexto">Copiar el mensaje</button>' +
      '<button class="btn btn--ghost" id="dRegistrar">Anotar como enviado</button>' +
      '</div>' +
      '<p class="field__hint">Si tu correo no abre con todos los destinatarios, usa “Copiar las direcciones” ' +
      'y pégalas en el campo CCO de tu correo.</p>' +
      '</div></div>');

    /* --- Por WhatsApp: uno por uno con el mensaje escrito, o copiarlo para una lista de difusión --- */
    var was = whatsappsDe(elegidos, borrador.aQuien);
    var conTel = was.filter(function (w) { return w.tel; });
    out.push('<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Mandarlo por WhatsApp</h3>' +
      '<span class="eyebrow">' + conTel.length + ' de ' + was.length + ' con teléfono</span></div>' +
      '<div class="panelbox__body stack">' +
      '<p class="field__hint">Toca <strong>WhatsApp</strong> en cada vecino: se abre su chat con el mensaje de arriba ya escrito y solo das enviar. ' +
      'Si tienen una lista de difusión en WhatsApp, usa «Copiar para WhatsApp» y pégalo ahí.</p>' +
      '<div class="formrow"><button class="btn btn--soft" id="dCopiarWa">' + CC.ui.icono('wa', 'i--sm') + ' Copiar para WhatsApp</button></div>' +
      '</div>' +
      (conTel.length
        ? '<div class="tablewrap"><table class="ledger"><thead><tr><th>Casa</th><th>Nombre</th><th>Perfil</th><th>Teléfono</th><th class="noprint"></th></tr></thead><tbody>' +
          conTel.map(function (w, i) {
            return '<tr><td class="strong">' + esc(w.unidad.clave) + '</td><td>' + esc(w.nombre || '—') + '</td><td>' + esc({ dueno: 'Dueño', residente: 'Residente', arrendatario: 'Arrendatario' }[w.perfil] || '') + '</td>' +
              '<td class="mono" style="font-size:12px">' + esc(w.tel.replace(/^52/, '')) + '</td>' +
              '<td class="r noprint"><button class="btn btn--sm btn--soft" data-wadif="' + i + '">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp</button></td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty"><strong>Nadie de este grupo tiene teléfono</strong><p>Se captura en Casas o en el padrón de Primeros pasos.</p></div>') +
      '</div>');

    }
    /* --- Historial --- */
    var enviadas = CC.Store.difusiones();
    out.push('<div class="panelbox">' +
      '<div class="panelbox__head"><h3>Lo que ya se circuló</h3>' +
      '<span class="eyebrow">' + enviadas.length + ' registros</span></div>' +
      (enviadas.length
        ? '<div class="tablewrap"><table class="ledger">' +
          '<thead><tr><th>Fecha</th><th>Asunto</th><th>Grupo</th><th class="c">Destinatarios</th><th class="noprint"></th></tr></thead><tbody>' +
          enviadas.map(function (d) {
            return '<tr>' +
              '<td class="mono" style="font-size:12px;white-space:nowrap">' + esc(CC.fmt.fechaCorta(d.enviada)) + '</td>' +
              '<td>' + esc(d.asunto) + ((d.archivos || []).length ? '<br><small class="muted">Con: ' + esc(d.archivos.join(', ')) + '</small>' : '') + '</td>' +
              '<td class="muted">' + esc(d.grupoNombre || '') + '</td>' +
              '<td class="c strong">' + (d.destinatarios || 0) + '</td>' +
              '<td class="r noprint"><button class="iconbtn" data-deldif="' + esc(d.id) + '" title="Quitar del historial">' +
              CC.ui.icono('cerrar', 'i--sm') + '</button></td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty"><strong>Sin registros todavía</strong>' +
          '<p>Cuando mandes un aviso, anótalo aquí. Sirve como constancia de que sí se circuló.</p></div>') +
      '</div>');

    return tabs + (pes === 'enviados' ? out.pop() : out.slice(0, -1).join(''));
  },

  montar: function (raiz, ctx, redibujar) {
    var yo = this;
    raiz.querySelectorAll('[data-difpes]').forEach(function (b) { b.onclick = function () { guardarBorrador(); yo.pestana = b.getAttribute('data-difpes'); redibujar(); }; });
    CC.PendientesCasa.montar(raiz, redibujar || CC.redibujar);
    CC.EstadosCuenta.montar(raiz, ctx);
    CC.EstadoFinanciero.montar(raiz, ctx);
    CC.Adjuntos.conectarZona(raiz, 'dArch', function (fs) {
      guardarBorrador();
      CC.Adjuntos.subir(fs, { tipo: 'difusion', id: '', texto: 'Mensaje de difusión', unidadId: '' }).then(function (l) { borrador.adjuntos = borrador.adjuntos.concat(l.map(function (a) { return a.id; })); redibujar(); });
    });
    raiz.querySelectorAll('[data-difquita]').forEach(function (b) {
      b.onclick = function () { guardarBorrador(); borrador.adjuntos = borrador.adjuntos.filter(function (id) { return id !== b.getAttribute('data-difquita'); }); redibujar(); };
    });
    var copiarArch = raiz.querySelector('#dCopiarArch');
    if (copiarArch) copiarArch.onclick = function () { conAdjuntos(function () {}); };
    var inAsunto = raiz.querySelector('#dAsunto');
    var inCuerpo = raiz.querySelector('#dCuerpo');

    function guardarBorrador() {
      if (inAsunto) borrador.asunto = inAsunto.value;
      if (inCuerpo) borrador.cuerpo = inCuerpo.value;
    }
    if (inAsunto) inAsunto.oninput = guardarBorrador;
    if (inCuerpo) inCuerpo.oninput = guardarBorrador;

    raiz.querySelectorAll('[data-grupo]').forEach(function (b) {
      b.onclick = function () {
        guardarBorrador();
        borrador.grupo = b.getAttribute('data-grupo');
        redibujar();
      };
    });

    raiz.querySelectorAll('[data-aquien]').forEach(function (b) {
      b.onclick = function () {
        guardarBorrador();
        borrador.aQuien = b.getAttribute('data-aquien');
        redibujar();
      };
    });

    raiz.querySelectorAll('[data-plantilla]').forEach(function (b) {
      b.onclick = function () {
        borrador.plantilla = b.getAttribute('data-plantilla');
        borrador.asunto = null;   // la plantilla manda
        borrador.cuerpo = null;
        redibujar();
      };
    });

    var elegidos = destinatarios(borrador.grupo, ctx.periodo);
    var correos = correosDe(elegidos, borrador.aQuien);

    var abrir = raiz.querySelector('#dAbrir');
    if (abrir) abrir.onclick = function (e, deSiempre) {
      if (CC.Correo.puede() && deSiempre !== true) {
        if (!inAsunto.value.trim()) { CC.ui.toast('Ponle asunto al mensaje', 'crit'); return; }
        Promise.all(adjuntosDif().map(CC.Adjuntos.leer)).then(function (fs) {
          if (!fs.every(Boolean)) { CC.ui.toast('Falta un archivo en esta computadora', 'crit'); return; }
          CC.ui.modal('Mandar el mensaje por correo', '<div class="vistaenv" id="dCorreoDir"></div>', function (c) {
            CC.Correo.ofrecer(c.querySelector('#dCorreoDir'), { bcc: correos, asunto: inAsunto.value.trim(), texto: inCuerpo.value, archivos: fs,
              alMandar: function () { if (registrar) registrar.onclick(); }, alterno: function () { CC.ui.cerrarModal(); abrir.onclick(e, true); } });
          });
        });
        return;
      }
      var url = 'mailto:?bcc=' + encodeURIComponent(correos.join(',')) +
        '&subject=' + encodeURIComponent(inAsunto.value) +
        '&body=' + encodeURIComponent(inCuerpo.value);

      // Los navegadores cortan las URLs muy largas: con muchas direcciones,
      // es mas seguro copiarlas que abrir un mailto truncado.
      if (url.length > 1800) {
        CC.ui.copiar(correos.join(', '),
          'Son muchas direcciones para abrirlas solas: se copiaron, pégalas en CCO');
        return;
      }
      conAdjuntos(function () {
        window.location.href = url;
        CC.ui.toast('Se abrió tu correo con ' + correos.length + ' destinatarios en copia oculta');
      });
    };

    var copiarCorreos = raiz.querySelector('#dCopiarCorreos');
    if (copiarCorreos) copiarCorreos.onclick = function () {
      CC.ui.copiar(correos.join(', '), correos.length + ' direcciones copiadas');
    };

    var conTel = whatsappsDe(elegidos, borrador.aQuien).filter(function (w) { return w.tel; });
    var textoWa = function () { return (inAsunto.value.trim() ? '*' + inAsunto.value.trim() + '*\n\n' : '') + inCuerpo.value; };
    raiz.querySelectorAll('[data-wadif]').forEach(function (b) {
      b.onclick = function () {
        var w = conTel[Number(b.getAttribute('data-wadif'))];
        if (!w) return;
        conAdjuntos(function (r) { return CC.Vista.abrirWa(w.tel, textoWa(), r); });
        b.classList.add('is-on');
        b.innerHTML = CC.ui.icono('wa', 'i--sm') + ' Abierto';
      };
    });
    var copiarWa = raiz.querySelector('#dCopiarWa');
    if (copiarWa) copiarWa.onclick = function () { CC.ui.copiar(textoWa(), 'Mensaje copiado: pégalo en tu lista de difusión de WhatsApp'); };

    var copiarTexto = raiz.querySelector('#dCopiarTexto');
    if (copiarTexto) copiarTexto.onclick = function () {
      CC.ui.copiar(inAsunto.value + '\n\n' + inCuerpo.value, 'Mensaje copiado');
    };

    var registrar = raiz.querySelector('#dRegistrar');
    if (registrar) registrar.onclick = function () {
      if (!inAsunto.value.trim()) { CC.ui.toast('Ponle asunto antes de anotarlo', 'crit'); return; }
      var g = GRUPOS.filter(function (x) { return x[0] === borrador.grupo; })[0];
      var aq = A_QUIEN.filter(function (x) { return x[0] === borrador.aQuien; })[0];
      CC.Store.agregarDifusion({
        asunto: inAsunto.value.trim(),
        cuerpo: inCuerpo.value,
        grupo: borrador.grupo,
        grupoNombre: (g ? g[1] : '') + (aq ? ' · ' + aq[1].toLowerCase() : ''),
        destinatarios: correos.length,
        archivos: adjuntosDif().map(function (a) { return a.nombre; }),
        periodo: ctx.periodo
      });
      CC.ui.toast('Anotado en el historial', 'good');
    };

    raiz.querySelectorAll('[data-deldif]').forEach(function (b) {
      b.onclick = function () {
        CC.Store.borrarDifusion(b.getAttribute('data-deldif'));
        CC.ui.toast('Quitado del historial');
      };
    });
  }
};
