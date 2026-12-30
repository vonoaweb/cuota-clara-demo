/* aviso-pago.js — un recordatorio discreto de la mensualidad de Cuota Clara.
 *
 * Fernando, 29-nov-2026: "un recordatorio del pago mensual algo sutil para el cliente".
 * Solo en el programa de escritorio. Lo decide aviso.json en vonoaweb.com (main.js lo baja
 * y guarda copia): {"activo": true, "dia": 5, "monto": 1917, "antes": 3, "despues": 2,
 * "texto": "opcional, reemplaza la frase"}. Sale arriba, como una pastilla gris, desde
 * `antes` días antes del `dia` hasta `despues` días después; con la × se esconde hasta el
 * mes siguiente. Sin archivo (o "activo": false) no sale nada. No bloquea nada nunca.
 */
window.CC = window.CC || {};

CC.AvisoPago = (function () {
  var E = window.escritorio && window.escritorio.avisoPago ? window.escritorio : null;
  var LLAVE = 'cc-aviso-pago-oculto';

  function hoyISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  /** La fecha de pago más cercana a hoy (la de este mes, la del pasado o la del siguiente). */
  function fechaCercana(dia) {
    var h = new Date(); h.setHours(0, 0, 0, 0);
    var mejor = null;
    [-1, 0, 1].forEach(function (k) {
      var ultimo = new Date(h.getFullYear(), h.getMonth() + k + 1, 0).getDate();
      var f = new Date(h.getFullYear(), h.getMonth() + k, Math.min(dia, ultimo));
      var dif = Math.round((f - h) / 86400000);
      if (!mejor || Math.abs(dif) < Math.abs(mejor.dif)) mejor = { fecha: f, dif: dif };
    });
    return mejor;
  }

  function quitar() {
    var p = document.getElementById('topAvisoPago');
    if (p) p.remove();
  }

  function pintar(a) {
    quitar();
    if (!a || !a.activo) return;
    var dia = parseInt(a.dia, 10);
    if (!(dia >= 1 && dia <= 31)) return;
    var c = fechaCercana(dia);
    var antes = a.antes == null ? 3 : +a.antes, despues = a.despues == null ? 2 : +a.despues;
    if (c.dif > antes || c.dif < -despues) return;
    var clave = c.fecha.getFullYear() + '-' + (c.fecha.getMonth() + 1);
    try { if (localStorage.getItem(LLAVE) === clave) return; } catch (e) { /* sin almacenamiento: se muestra */ }
    var top = document.querySelector('.topbar__id');
    if (!top) return;

    var cuando = c.dif === 0 ? 'hoy' : c.dif === 1 ? 'mañana' :
      c.dif > 1 ? 'el día ' + c.fecha.getDate() : null;
    var texto = a.texto || ('Recordatorio: la mensualidad de Cuota Clara ' + (cuando ? 'es ' + cuando : 'fue el día ' + c.fecha.getDate()) +
      (a.monto ? ' · ' + CC.fmt.money(+a.monto) : '') + '. ¡Gracias!');

    var p = document.createElement('p');
    p.id = 'topAvisoPago';
    p.className = 'topbar__pago';
    p.title = 'Aviso de Vonoa Web. Con la × se esconde hasta el mes que entra.';
    var s = document.createElement('span');
    s.textContent = texto;
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'topbar__pago-x';
    x.setAttribute('aria-label', 'Esconder el recordatorio');
    x.textContent = '×';
    x.onclick = function () {
      try { localStorage.setItem(LLAVE, clave); } catch (e) { /* nada */ }
      quitar();
    };
    p.appendChild(s);
    p.appendChild(x);
    top.insertBefore(p, top.firstChild);
  }

  function arrancar() {
    if (!E) return;
    var a = null;
    try { a = E.avisoPago(); } catch (e) { a = null; }
    pintar(a);
    if (E.alCambiarAviso) E.alCambiarAviso(pintar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();

  return { pintar: pintar, _hoy: hoyISO };
})();
