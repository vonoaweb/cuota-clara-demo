/* vista.js — vista previa de lo que se va a imprimir o descargar.
 *
 * Mallorca, 22-dic-2026: "en reportes no te dejaba una vista previa". En el programa instalado, imprimir
 * abre directo el cuadro de Windows, sin enseñar la hoja. Aquí se ve el PDF tal como va a salir y desde
 * ahí se imprime o se descarga. En un navegador normal, su propio cuadro de imprimir ya trae vista previa.
 */
window.CC = window.CC || {};

CC.Vista = (function () {
  'use strict';
  var E = window.escritorio, urlAnterior = null;

  function tactil() { return window.matchMedia && window.matchMedia('(pointer: coarse)').matches; }

  /** Enseña un PDF (un File) en una ventana, con Imprimir y Descargar. */
  function mostrar(archivo, titulo, opc) {
    opc = opc || {};
    if (urlAnterior) URL.revokeObjectURL(urlAnterior);
    var url = urlAnterior = URL.createObjectURL(archivo), env = opc.enviar, toca = tactil() && !E;
    CC.ui.modal(titulo || 'Vista previa',
      (opc.arriba || '') +
      (toca ? '<p style="text-align:center;margin:0 0 14px"><a class="btn btn--ghost" id="vMarco" target="_blank" rel="noopener" href="' + url + '">Ver el documento</a></p>'
        : '<iframe class="vistapdf' + (opc.arriba ? ' vistapdf--baja' : '') + '" id="vMarco" title="Vista previa" src="' + url + '#navpanes=0&view=FitH"></iframe>') +
      (env ? '<div class="vistaenv" id="vAviso" aria-live="polite">' + quienRecibe(env) + '</div>' : '') +
      '<div class="formactions">' + (opc.volver ? '<button type="button" class="btn btn--ghost" id="vVolver">Regresar</button>' : '') +
      '<button type="button" class="btn btn--ghost" id="vCerrar">Cerrar</button>' +
      '<button type="button" class="btn btn--ghost" id="vBajar">Descargar PDF</button>' +
      (env ? '<button type="button" class="btn btn--soft" id="vCorreo">' + CC.ui.icono('difusion', 'i--sm') + ' Correo</button>' +
        '<button type="button" class="btn btn--soft" id="vWa">' + CC.ui.icono('wa', 'i--sm') + ' WhatsApp</button>' : '') +
      '<button type="button" class="btn" id="vImprimir">Imprimir</button></div>',
      function (cuerpo) {
        var q = function (id) { return cuerpo.querySelector('#' + id); };
        q('vCerrar').onclick = CC.ui.cerrarModal;
        if (q('vVolver')) q('vVolver').onclick = opc.volver;
        var bajar = function () {
          var a = document.createElement('a');
          a.href = url; a.download = archivo.name;
          document.body.appendChild(a); a.click(); a.remove();
        };
        q('vBajar').onclick = function () { bajar(); CC.ui.toast('Descargado: ' + archivo.name, 'good'); };
        if (env) {
          q('vWa').onclick = function () { mandar('wa', env, archivo, bajar, q); };
          q('vCorreo').onclick = function () { mandar('correo', env, archivo, bajar, q); };
        }
        q('vImprimir').onclick = function () {
          if (toca) { window.open(url, '_blank'); return; }
          if (opc.imprimir) { opc.imprimir(); return; }
          try { q('vMarco').contentWindow.focus(); q('vMarco').contentWindow.print(); }
          catch (e) { bajar(); CC.ui.toast('No se pudo abrir para imprimir; se descargó el PDF', 'warn'); }
        };
        if (opc.alAbrir) opc.alAbrir(cuerpo);
        if (env && opc.mandar) mandar(opc.mandar, env, archivo, bajar, q);
      }, { ancho: true });
  }

  /* ---------- Mandar el recibo a la casa ---------- */

  /** A quién se le puede mandar: el dueño (o quien esté como principal) y, si la casa se renta, el arrendatario. */
  function contactos(u) {
    var l = [{ nombre: u.propietario || '', tel: u.telefono, correo: u.email, campoTel: 'telefono', campoCorreo: 'email' }];
    if (u.inquilino) l.push({ nombre: u.inquilino, arr: true, tel: u.telInquilino, correo: u.emailInquilino, campoTel: 'telInquilino', campoCorreo: 'emailInquilino' });
    return l;
  }
  function quienRecibe(env) {
    if (env.persona) return '';
    var esc = CC.ui.esc, l = contactos(CC.Store.unidad(env.unidadId) || {});
    if (l.length < 2) return '';
    return '<label>Enviar a <select class="input input--sm" id="vQuien">' + l.map(function (c, i) {
      return '<option value="' + i + '">' + esc(c.nombre || 'Dueño') + (c.arr ? ' (arrendatario)' : ' (dueño)') + '</option>';
    }).join('') + '</select></label>';
  }

  /**
   * En el programa instalado, el correo sale con el PDF adjunto (js/correo.js) y en la aplicación de WhatsApp el PDF se
   * pone solo en el chat; si no se puede, queda copiado y se pega con Ctrl + V. En el celular se abre el menú de compartir con el PDF.
   */
  function mandar(medio, env, archivo, bajar, q) {
    var esc = CC.ui.esc, u = CC.Store.unidad(env.unidadId), wa = medio === 'wa';
    if (env.otro) { env.archivo = archivo; aOtro(medio, env); return; }
    if (!u && !env.persona) return;
    var sel = document.getElementById('vQuien'), c = env.persona || contactos(u)[sel ? Number(sel.value) : 0];
    var dato = wa ? CC.Comprobantes.telWa(c.tel) : String(c.correo || '').trim();
    var sirve = wa ? dato === '0' || dato.length >= 11 : /^\S+@\S+\.\S+$/.test(dato);
    var aviso = q('vAviso');
    if (!sirve && !(u && c.campoTel)) {
      aviso.innerHTML = '<p class="vistaenv__falta">' + esc(c.nombre || 'Esta persona') + ' no tiene ' + (wa ? 'un celular de 10 dígitos' : 'un correo') + ' capturado.</p>';
      return;
    }
    if (!sirve) {
      aviso.innerHTML = '<form id="vFalta"><label class="field" style="flex:1"><span class="field__lab">La casa ' + esc(u.clave) + ' no tiene ' + (wa ? 'celular' : 'correo') +
        ' capturado. Escríbelo y se queda guardado en la casa</span><input class="input" id="vDato" ' + (wa ? 'type="tel" placeholder="10 dígitos"' : 'type="email" placeholder="nombre@correo.com"') +
        ' autocomplete="off"></label><button type="submit" class="btn">Guardar y mandar</button></form>';
      q('vDato').focus();
      q('vFalta').onsubmit = function (e) {
        e.preventDefault();
        var v = q('vDato').value.trim(), cambios = {};
        if (wa ? v.replace(/\D/g, '').length !== 10 : !/^\S+@\S+\.\S+$/.test(v)) { CC.ui.toast(wa ? 'El celular lleva 10 dígitos' : 'Revisa el correo', 'crit'); return; }
        cambios[wa ? c.campoTel : c.campoCorreo] = v;
        try { CC.Store.actualizarUnidad(u.id, cambios); } catch (err) { CC.ui.toast((err && err.message) || 'No se pudo guardar', 'crit'); return; }
        c[wa ? 'tel' : 'correo'] = v;
        aviso.innerHTML = quienRecibe(env);
        if (sel && q('vQuien')) q('vQuien').value = sel.value;
        mandar(medio, env, archivo, bajar, q);
      };
      return;
    }
    var texto = env.texto((c.nombre || '').split(' ')[0]);
    var fs = env.archivos || [archivo], listo = function () { if (env.alMandar) env.alMandar(medio); };
    if (!E && tactil() && navigator.canShare && navigator.canShare({ files: fs })) {
      navigator.share({ files: fs, title: archivo.name, text: texto }).then(listo).catch(function () { /* lo cerraron */ });
      return;
    }
    var pon = function (t) { var a = document.getElementById('vAviso'); if (a) { a.innerHTML = quienRecibe(env) + t; if (sel && q('vQuien')) q('vQuien').value = sel.value; } };
    if (!wa && CC.Correo.puede() && !env.deSiempre) {
      pon('<div id="vCorreoDir"></div>');
      CC.Correo.ofrecer(document.getElementById('vCorreoDir'), { para: [dato], asunto: env.asunto, texto: texto, archivos: fs, alMandar: listo,
        alterno: function () { mandar(medio, Object.assign({}, env, { deSiempre: true }), archivo, bajar, q); } });
      return;
    }
    var abrir = function (r) {
      if (!wa) {
        var liga = 'mailto:' + encodeURIComponent(dato) + '?subject=' + encodeURIComponent(env.asunto) + '&body=' + encodeURIComponent(texto);
        if (E) window.open(liga); else window.location.href = liga;
        return;
      }
      var enlace = 'https://wa.me/' + dato + '?text=' + encodeURIComponent(texto);
      if (CC.Demo && CC.Demo.activo()) CC.Demo.conNumero(function (n) { CC.Demo.abrir(enlace, n); });
      else return abrirWa(dato, texto, r);
    };
    var decir = function (t) { pon('<p class="vistaenv__listo">' + t + '</p>'); };
    var donde = wa ? 'el chat de WhatsApp' : 'el correo';
    (env.copiar ? env.copiar() : copiarPDF(archivo)).then(function (r) {
      if (!r && !env.copiar) bajar();
      if (wa && r && r.copiado && E.whatsapp) decir(PONIENDO);
      return Promise.resolve(abrir(r)).then(function (w) { return [r, w]; });
    }).then(function (x) {
      var r = x[0];
      listo();
      decir(x[1] && x[1].pegado ? puesto(env) : r && r.copiado ? 'Se abrió ' + donde + ' con el mensaje escrito y ' + yaCopiado(env)
        : 'Se abrió ' + donde + ' con el mensaje escrito. ' + quedo(env, fs, r));
    });
  }
  var PONIENDO = 'Abriendo WhatsApp… el archivo se pone solo en unos segundos. <strong>No cambies de ventana.</strong>';
  function puesto(env) {
    return 'El mensaje y ' + (env.que || 'el recibo') + ' ya están puestos' + ' en el chat: <strong>revísalo y toca enviar</strong>. Si no ves el archivo, da Ctrl + V.';
  }
  /** Abre el chat. En el programa instalado, con la aplicación de WhatsApp, además pone el archivo copiado. */
  function abrirWa(tel, texto, r) {
    if (E && E.whatsapp) return E.whatsapp(tel || '', texto, !!(r && r.copiado)).catch(function () { return null; });
    window.open('https://wa.me/' + (tel || '') + '?text=' + encodeURIComponent(texto), '_blank', 'noopener');
    return Promise.resolve(null);
  }
  function yaCopiado(env) {
    return '<strong>' + (env.que || 'el recibo') + (env.varios ? ' ya están copiados' : ' ya está copiado') + '</strong>: da <strong>Ctrl + V</strong> ahí para ' + (env.varios ? 'adjuntarlos y envíalos.' : 'adjuntarlo y envíalo.');
  }
  function quedo(env, fs, r) {
    var que = env.que || 'el recibo';
    return que.charAt(0).toUpperCase() + que.slice(1) + (env.varios ? ' quedaron guardados' : ' quedó guardado') + ' como <strong>' + fs.map(function (f) { return CC.ui.esc(f.name); }).join(', ') + '</strong>' +
      (r ? ' en la carpeta ' + (r.carpeta || 'Documentos') + ' de Cuota Clara' : '') + ': ' + (env.varios ? 'adjúntalos y envíalos.' : 'adjúntalo y envíalo.');
  }
  /** A quien se escoja en WhatsApp o en el correo, o un solo correo a varios (en copia oculta). */
  function aOtro(medio, env) {
    var t = env.texto(''), bcc = env.bcc || [], fs = env.archivos || (env.archivo ? [env.archivo] : []);
    var liga = 'mailto:?' + (bcc.length ? 'bcc=' + encodeURIComponent(bcc.join(',')) + '&' : '') + 'subject=' + encodeURIComponent(env.asunto) + '&body=' + encodeURIComponent(t);
    var caja = document.getElementById(env.idAviso || 'vAviso');
    if (medio !== 'wa' && CC.Correo.puede() && !env.deSiempre && caja) {
      CC.Correo.ofrecer(caja, { bcc: bcc, asunto: env.asunto, texto: t, archivos: fs, alMandar: env.alMandar, alterno: function () { aOtro(medio, Object.assign({}, env, { deSiempre: true })); } });
      return Promise.resolve();
    }
    if (medio !== 'wa' && liga.length > 1900) { CC.ui.toast('Son muchos correos para uno solo: marca menos personas o mándalo uno por uno', 'crit'); return Promise.resolve(); }
    return (env.copiar ? env.copiar() : copiarPDF(env.archivo)).then(function (r) {
      if (!r && env.archivo) { var a = document.createElement('a'); a.href = URL.createObjectURL(env.archivo); a.download = env.archivo.name; document.body.appendChild(a); a.click(); a.remove(); }
      if (medio === 'wa') {
        if (r && r.copiado && E.whatsapp && caja) caja.innerHTML = '<p class="vistaenv__listo">Abriendo WhatsApp: <strong>escoge el contacto</strong> y el archivo se pone solo en su chat.</p>';
        return abrirWa('', t, r).then(function (w) { return [r, w]; });
      }
      if (E) window.open(liga); else window.location.href = liga;
      return [r, null];
    }).then(function (x) {
      var r = x[0];
      if (env.alMandar) env.alMandar(medio);
      var el = document.getElementById(env.idAviso || 'vAviso');
      if (el && x[1] && x[1].pegado) el.innerHTML = '<p class="vistaenv__listo">' + puesto(env) + '</p>';
      else if (el) el.innerHTML = '<p class="vistaenv__listo">Se abrió ' + (medio === 'wa' ? 'WhatsApp: escoge el contacto' : 'el correo') + (r && r.copiado ? ' y ' + yaCopiado(env) : '. ' + quedo(env, fs.length ? fs : [{ name: 'el archivo adjunto' }], r)) + '</p>';
    });
  }

  /** En el programa instalado: guarda el PDF y lo deja copiado para pegarlo. En el navegador no se puede (null). */
  function copiarPDF(archivo) {
    if (!E || !E.compartirPDF) return Promise.resolve(null);
    return archivo.arrayBuffer().then(function (b) { return E.compartirPDF(archivo.name, new Uint8Array(b)); }).catch(function () { return null; });
  }

  /** La casa de un movimiento y el mensaje con que se le manda su recibo; null si no es de una casa. */
  function envioDe(tipo, id) {
    var S = CC.Store, m2 = CC.fmt.money2, c = S.condominio(), F = CC.Comprobantes.folio, x, u, fol;
    var firma = '\n\nGracias. ' + (c.administrador || 'La administración') + (c.nombre ? ', ' + c.nombre : '') + '.';
    if (tipo === 'egreso' || tipo === 'traspaso') return null;
    if (tipo === 'hist') {
      var k = /^ing-(\d+)$/.exec(id);
      x = k && (S.movimientosCondoVive().ingresos || [])[Number(k[1])];
      u = x && x.casa ? S.unidades().filter(function (y) { return String(y.clave) === String(x.casa); })[0] : null;
      fol = x && x.folio;
    } else if (tipo === 'ingreso') { x = S.ingreso(id); u = x && x.unidadId ? S.unidad(x.unidadId) : null; fol = x && F('I-', x.folio); }
    else { x = S.pago(id); u = x && S.unidad(x.unidadId); fol = x && F('P-', x.folio); }
    if (!u || x.cancelado) return null;
    return {
      unidadId: u.id, asunto: 'Recibo ' + (fol || 'de pago') + ' · casa ' + u.clave + (c.nombre ? ' · ' + c.nombre : ''),
      texto: function (nombre) {
        if (tipo !== 'hist' && tipo !== 'ingreso') return CC.Comprobantes.textoReciboPago(id, nombre);
        return 'Hola' + (nombre ? ' ' + nombre : '') + ', le compartimos el recibo ' + (fol ? fol + ' ' : '') + 'por ' + m2(x.monto) + ' del ' + CC.fmt.fecha(x.fecha) +
          ' de la casa ' + u.clave + (x.concepto ? '.\n\nConcepto: ' + x.concepto : '.') + firma;
      }
    };
  }

  /** El recibo de cualquier movimiento; si es de una casa, se puede mandar por WhatsApp o correo desde ahí. */
  function recibo(tipo, id, opc) {
    opc = Object.assign({ enviar: envioDe(tipo, id) }, opc || {});
    if (tactil() && !E && opc.enviar) {
      return CC.Comprobantes.deMovimiento(tipo, id).then(function (r) { mostrar(r.doc.archivo(r.nombre), opc.titulo || r.nombre.replace(/\.pdf$/i, ''), opc); return r; })
        .catch(function (err) { CC.ui.toast((err && err.message) || 'No se pudo hacer el recibo', 'crit'); });
    }
    return documento(CC.Comprobantes.deMovimiento(tipo, id), opc.titulo || null, opc);
  }

  /** La vista previa de un recibo o documento de CC.Comprobantes. */
  function documento(promesa, titulo, opc) {
    // en el celular se abre en otra pestaña, y hay que pedirla mientras se toca el botón
    var ventana = tactil() && !E ? window.open('', '_blank') : null;
    return promesa.then(function (r) {
      var archivo = r.doc.archivo(r.nombre);
      if (ventana) ventana.location.href = URL.createObjectURL(archivo);
      else mostrar(archivo, titulo || r.nombre.replace(/\.pdf$/i, ''), opc);
      return r;
    }).catch(function (err) {
      if (ventana) ventana.close();
      CC.ui.toast((err && err.message) || 'No se pudo hacer el documento', 'crit');
    });
  }

  function imprimirPantalla(nombre) {
    var antes = document.title;
    if (nombre) document.title = nombre;
    window.addEventListener('afterprint', function () { document.title = antes; }, { once: true });
    window.print();
  }

  /** La vista previa de la pantalla en la que están (reportes, cierre, estado de cuenta). */
  function pantalla(nombre) {
    if (!E || !E.vistaPDF) { imprimirPantalla(nombre); return Promise.resolve(); }
    return E.vistaPDF().then(function (bytes) {
      var n = CC.PDF.nombreArchivo(nombre || document.title);
      mostrar(new File([bytes], n, { type: 'application/pdf' }), 'Vista previa · ' + (nombre || document.title),
        { imprimir: function () { imprimirPantalla(nombre); } });
    }).catch(function () { imprimirPantalla(nombre); });
  }

  return { contactos: contactos, abrirWa: abrirWa, mostrar: mostrar, mandar: mandar, aOtro: aOtro, quienRecibe: quienRecibe, documento: documento, pantalla: pantalla, recibo: recibo, copiarPDF: copiarPDF };
})();
