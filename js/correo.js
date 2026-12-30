/* correo.js — mandar correos desde el programa, con el PDF adjunto de verdad.
 *
 * Mallorca, 22-dic-2026: "quiere adjuntarlo, que sea correo y WhatsApp, que esté el PDF". Se conecta una sola vez el
 * correo de la administración (con su contraseña de aplicación, que queda cifrada en esa computadora). En un navegador
 * no se puede: ahí se sigue abriendo el correo de siempre.
 */
window.CC = window.CC || {};

CC.Correo = (function () {
  'use strict';
  var E = window.escritorio, esc = function (t) { return CC.ui.esc(t); };
  function puede() { return !!(E && E.correo); }
  function estado() { return puede() ? E.correo.estado() : Promise.resolve(null); }
  function valido(t) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(t || '').trim()); }

  /** El formulario para conectar el correo, dentro del elemento que se le dé. */
  function formulario(cont, alListo) {
    cont.innerHTML = '<form class="correo" autocomplete="off"><p class="field__hint">Se hace una sola vez. El correo sale de la cuenta de la administración y queda en sus enviados.</p><div class="formgrid">' +
      '<label class="field"><span class="field__lab">Correo de la administración</span><input class="input" type="email" data-co="correo" placeholder="nombre@gmail.com"></label>' +
      '<label class="field"><span class="field__lab">Contraseña de aplicación</span><input class="input" type="password" data-co="clave" autocomplete="new-password"></label>' +
      '<label class="field" data-co="servidorWrap" hidden><span class="field__lab">Servidor de salida</span><input class="input" data-co="servidor" placeholder="mail.sudominio.com"><span class="field__hint">Si el correo de la empresa es de Google: smtp.gmail.com</span></label></div>' +
      '<details><summary>¿Dónde saco la contraseña de aplicación?</summary><ol class="correo__pasos"><li>Entra a <a class="enlace" target="_blank" rel="noopener" href="https://myaccount.google.com/apppasswords">myaccount.google.com/apppasswords</a> con ese Gmail.</li>' +
      '<li>Si lo pide, activa antes la verificación en dos pasos.</li><li>Escribe «Cuota Clara» y toca Crear.</li><li>Copia aquí las 16 letras que salen. No es la contraseña normal del correo.</li></ol></details>' +
      '<p class="vistaenv__falta" data-co="error" hidden></p><div class="formrow"><button type="submit" class="btn">Conectar</button></div></form>';
    var q = function (n) { return cont.querySelector('[data-co="' + n + '"]'); }, f = cont.querySelector('form'), CONOCIDOS = /@(gmail|googlemail|yahoo|icloud|me)\./i;
    q('correo').onchange = function () { q('servidorWrap').hidden = !valido(q('correo').value) || CONOCIDOS.test(q('correo').value); };
    f.onsubmit = function (e) {
      e.preventDefault();
      var err = function (t) { q('error').textContent = t; q('error').hidden = !t; }, b = f.querySelector('button[type=submit]');
      err('');
      q('correo').onchange();
      if (!valido(q('correo').value)) { err('Revisa el correo.'); return; }
      if (/@(hotmail|outlook|live|msn)\./i.test(q('correo').value)) { err('Hotmail y Outlook ya no permiten que otro programa envíe con contraseña. Usa un Gmail o el correo de su dominio.'); return; }
      if (!q('clave').value.trim()) { err('Falta la contraseña de aplicación.'); return; }
      if (!q('servidorWrap').hidden && !q('servidor').value.trim()) { err('Falta el servidor de salida.'); return; }
      b.disabled = true; b.textContent = 'Probando la conexión…';
      E.correo.guardar({ correo: q('correo').value.trim(), clave: q('clave').value, servidor: q('servidorWrap').hidden ? '' : q('servidor').value.trim() }).then(function (r) {
        if (r && r.ok) { CC.ui.toast('Correo conectado', 'good'); alListo(); return; }
        b.disabled = false; b.textContent = 'Conectar'; err((r && r.error) || 'No se pudo conectar.');
      });
    };
  }

  /** Manda un correo. o: { para:[], bcc:[], asunto, texto, archivos:[File] } → { ok, error, alto } */
  function mandar(o) {
    return Promise.all((o.archivos || []).map(function (f) { return f.arrayBuffer().then(function (b) { return { nombre: f.name, bytes: new Uint8Array(b) }; }); })).then(function (fs) {
      return E.correo.mandar({ para: o.para || [], bcc: o.bcc || [], asunto: o.asunto, texto: o.texto, archivos: fs, nombre: CC.Store.condominio().nombre || '' });
    }).catch(function (e) { return { ok: false, error: (e && e.message) || 'No se pudo enviar.' }; });
  }

  function ver(cont) { if (cont.closest('.modal__body')) cont.scrollIntoView({ block: 'nearest' }); }

  /**
   * En «cont»: a quién va, qué lleva adjunto y el botón Enviar. Si el correo no está conectado, ofrece conectarlo.
   * o: { para, bcc, asunto, texto, archivos, alMandar, alterno } — alterno abre el correo de siempre.
   */
  function ofrecer(cont, o) {
    estado().then(function (s) {
      var otro = '<button type="button" class="btn btn--ghost" data-co="otro">Abrir mi correo de siempre</button>';
      var ponOtro = function () { var b = cont.querySelector('[data-co="otro"]'); if (b) b.onclick = o.alterno; };
      if (!s || !s.correo) {
        cont.innerHTML = '<p>Para que el archivo vaya <strong>ya adjunto</strong>, conecta el correo de la administración. Es una sola vez.</p><div class="formrow"><button type="button" class="btn" data-co="conectar">Conectar el correo</button>' + otro + '</div>';
        cont.querySelector('[data-co="conectar"]').onclick = function () { formulario(cont, function () { ofrecer(cont, o); }); ver(cont); };
        ponOtro(); ver(cont);
        return;
      }
      var varios = (o.bcc || []).length, pide = !varios && !(o.para || []).length;
      cont.innerHTML = '<div class="correo__listo">' + (pide ? '<label class="field"><span class="field__lab">¿A qué correo?</span><input class="input" type="email" data-co="para" placeholder="nombre@correo.com"></label>'
        : '<p>Para: <strong>' + esc(varios ? varios + (varios === 1 ? ' persona' : ' personas, sin que vean los correos de las demás') : o.para.join(', ')) + '</strong></p>') +
        '<p>De: ' + esc(s.correo) + (o.archivos && o.archivos.length ? ' · Adjunto: <strong>' + o.archivos.map(function (f) { return esc(f.name); }).join(', ') + '</strong>' : '') + '</p>' +
        '<div class="formrow"><button type="button" class="btn" data-co="enviar">Enviar</button>' + otro + '</div></div>';
      ponOtro(); ver(cont);
      cont.querySelector('[data-co="enviar"]').onclick = function (e) {
        var b = e.target, i = cont.querySelector('[data-co="para"]'), para = pide ? [i.value.trim()] : o.para || [];
        if (pide && !valido(para[0])) { CC.ui.toast('Revisa el correo', 'crit'); return; }
        b.disabled = true; b.textContent = 'Enviando…';
        mandar({ para: para, bcc: o.bcc, asunto: o.asunto, texto: o.texto, archivos: o.archivos }).then(function (r) {
          if (r.ok) {
            if (o.alMandar) o.alMandar('correo');
            var c = document.contains(cont) ? cont : document.getElementById(cont.id);
            if (c) c.innerHTML = '<p class="vistaenv__listo"><strong>Enviado</strong> a ' + esc(varios ? varios + (varios === 1 ? ' persona' : ' personas') : para.join(', ')) + (o.archivos && o.archivos.length ? ', con el archivo adjunto.' : '.') + '</p>';
            return;
          }
          b.disabled = false; b.textContent = 'Enviar';
          CC.ui.toast(r.error || 'No se pudo enviar', 'crit');
        });
      };
    });
  }

  /** El recuadro de Ajustes: qué correo está conectado, cambiarlo o quitarlo. */
  function ajustes(cont) {
    estado().then(function (s) {
      if (!s || !s.correo) { formulario(cont, function () { ajustes(cont); }); return; }
      cont.innerHTML = '<p>Conectado: <strong>' + esc(s.correo) + '</strong>. Los recibos y estados de cuenta salen de este correo con su PDF adjunto.</p><div class="formrow"><button type="button" class="btn btn--ghost" data-co="cambiar">Cambiar</button><button type="button" class="btn btn--ghost" data-co="quitar">Desconectar</button></div>';
      cont.querySelector('[data-co="cambiar"]').onclick = function () { formulario(cont, function () { ajustes(cont); }); };
      cont.querySelector('[data-co="quitar"]').onclick = function () { E.correo.quitar().then(function () { ajustes(cont); }); };
    });
  }

  return { puede: puede, estado: estado, valido: valido, formulario: formulario, mandar: mandar, ofrecer: ofrecer, ajustes: ajustes };
})();
