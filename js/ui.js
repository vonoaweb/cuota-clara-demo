/* ui.js — piezas de interfaz que se repiten en varias vistas:
   escape de texto, avisos flotantes, ventana modal, distintivos,
   rejilla de cifras, barras y la grafica de ingresos contra egresos. */
window.CC = window.CC || {};

CC.ui = (function () {

  /* ---------- Texto ---------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function h(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }

  function icono(nombre, clase) {
    return '<svg class="i ' + (clase || '') + '"><use href="#i-' + nombre + '"/></svg>';
  }

  /* ---------- Buscador compartido (sin tildes, varias palabras, "casa 12", botón limpiar) ---------- */
  function normBusca(s) {
    return String(s === null || s === undefined ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /** Coincidencia inteligente: ignora tildes y exige que aparezcan todas las palabras. */
  function coincide(texto, consulta, conCasa) {   // conCasa: los renglones dicen «Casa 5» cuando son de una casa
    var q = normBusca(consulta);
    if (!q) return true;
    var base = normBusca(texto);
    var palabras = q.replace(/[#]/g, ' ').split(/\s+/).filter(Boolean);
    for (var i = 0; i < palabras.length; i++) {
      var w = palabras[i];
      if ((w === 'casa' || w === 'no' || w === 'no.' || w === 'num') && palabras[i + 1] && /^\d/.test(palabras[i + 1])) {
        // "casa 5" es la 5: no la 15 ni la 50
        if (w === 'casa' && (conCasa || /\bcasa \d/.test(base))) { if (!new RegExp('\\bcasa ' + palabras[i + 1].replace(/[^a-z0-9]/g, '') + '(?![a-z0-9])').test(base)) return false; i++; }
        continue;
      }
      if (base.indexOf(w) < 0) return false;
    }
    return true;
  }

  /**
   * Coincidencia orientada a casas:
   * - "casa 5" o "#5" -> coincidencia exacta con la casa 5 (rango 0)
   * - "5" -> primero casa 5 (rango 0), luego 50..59 (rango 1); no mezcla 15, 25, 35…
   * - "bruno romero" o "dueno" -> sin tildes y varias palabras en cualquier orden (rango 2)
   * Regresa -1 si no coincide.
   */
  function coincideCasa(clave, textoExtra, consulta) {
    var q = normBusca(consulta);
    if (!q) return 0;
    var cl = normBusca(clave);
    var mEx = q.match(/^(?:casa\s+#?|#|no\.?\s*|num\.?\s*)(\d+[a-z]?)$/);
    if (mEx) return cl === mEx[1] ? 0 : -1;
    if (/^\d+$/.test(q)) {
      if (cl === q) return 0;
      if (cl.indexOf(q) === 0) return 1;
      if (q.length >= 3 && normBusca(textoExtra).indexOf(q) >= 0) return 2;
      return -1;
    }
    return coincide('casa ' + cl + ' ' + cl + ' ' + (textoExtra || ''), q) ? 2 : -1;
  }

  /** Caja de búsqueda uniforme con lupa y botón × para limpiar. */
  function cajaBuscar(id, valor, placeholder, claseExtra) {
    var v = String(valor || '');
    return '<div class="search' + (claseExtra ? ' ' + claseExtra : '') + '">' +
      '<svg class="i" aria-hidden="true"><use href="#i-buscar"/></svg>' +
      '<input class="input" id="' + esc(id) + '" type="search" placeholder="' + esc(placeholder || 'Buscar…') +
      '" value="' + esc(v) + '" autocomplete="off">' +
      '<button type="button" class="search__clear" data-limpiar="' + esc(id) + '" aria-label="Limpiar búsqueda" title="Limpiar"' +
      (v ? '' : ' hidden') + '>&times;</button>' +
      '</div>';
  }

  /** Conecta una caja de búsqueda (input + botón × + Escape limpia + Enter opcional). */
  function conectarBuscar(raiz, id, alCambiar, opc) {
    var inp = raiz.querySelector('#' + id);
    if (!inp) return null;
    var btn = raiz.querySelector('[data-limpiar="' + id + '"]');
    var actualizarBtn = function () { if (btn) btn.hidden = !inp.value; };
    inp.oninput = function () {
      actualizarBtn();
      alCambiar(inp.value, inp);
    };
    inp.onkeydown = function (e) {
      if (e.key === 'Escape' && inp.value) {
        e.preventDefault();
        e.stopPropagation();
        inp.value = '';
        actualizarBtn();
        alCambiar('', inp);
      } else if (e.key === 'Enter' && opc && typeof opc.alEnter === 'function') {
        e.preventDefault();
        opc.alEnter(inp.value, inp);
      }
    };
    if (btn) {
      btn.onclick = function () {
        inp.value = '';
        actualizarBtn();
        alCambiar('', inp);
        try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
      };
    }
    actualizarBtn();
    return inp;
  }

  /* ---------- Avisos flotantes ---------- */
  function toast(mensaje, tono) {
    var cont = document.getElementById('toasts');
    var el = h('<div class="toast ' + (tono ? 'toast--' + tono : '') + '">' + esc(mensaje) + '</div>');
    cont.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .2s ease';
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 220);
    }, 3200);
  }

  /* ---------- Ventana modal ---------- */
  var focoPrevio = null;

  /** opc.ancho: ventana ancha, para las tablas que se llenan (el padrón de casas). */
  /* ---------- Montos con comas ----------
     Mallorca, 13-nov-2026: "que me ponga las comas". Los campos de dinero llevan
     data-monto: se ven con comas (3,000.00) y aceptan comas al escribir, pero el
     programa siempre los lee sin comas (value se lee como número limpio). */
  var valorNativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function conComas(v) {
    var t = String(v == null ? '' : v).replace(/,/g, '').trim();
    if (t === '' || isNaN(Number(t))) return String(v == null ? '' : v);
    // a mano: en español toLocaleString no pone coma en los de 4 cifras (3000)
    var n = Number(t), partes = Math.abs(n).toFixed(2).split('.');
    return (n < 0 ? '-' : '') + partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + partes[1];
  }
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    configurable: true,
    get: function () {
      var v = valorNativo.get.call(this);
      return this.hasAttribute('data-monto') ? v.replace(/,/g, '').trim() : v;
    },
    set: function (v) {
      valorNativo.set.call(this, this.hasAttribute('data-monto') && document.activeElement !== this ? conComas(v) : v);
    }
  });
  function formatearMontos(raiz) {
    (raiz || document).querySelectorAll('input[data-monto]').forEach(function (i) {
      if (document.activeElement !== i) valorNativo.set.call(i, conComas(valorNativo.get.call(i)));
    });
  }
  /* Mientras se escribe (Fernando, 14-dic: "falta poner las comas cuando pongo los números"):
     las comas salen en ese momento (1500 → 1,500) sin mover el cursor de su lugar. Solo se
     quedan números, un punto y hasta dos decimales. Al salir del campo se completa a 1,500.00. */
  function comasAlEscribir(el) {
    var antes = valorNativo.get.call(el);
    var cursor = el.selectionStart == null ? antes.length : el.selectionStart;
    // cuántos caracteres que cuentan (números y el punto) hay antes del cursor
    var cuenta = antes.slice(0, cursor).replace(/[^\d.]/g, '').length;
    var neg = /^\s*-/.test(antes);
    var limpio = antes.replace(/[^\d.]/g, '');
    var punto = limpio.indexOf('.');
    var entero = punto < 0 ? limpio : limpio.slice(0, punto);
    var dec = punto < 0 ? null : limpio.slice(punto + 1).replace(/\./g, '').slice(0, 2);
    entero = entero.replace(/^0+(?=\d)/, '');
    var nuevo = (neg ? '-' : '') + entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dec === null ? '' : '.' + dec);
    if (nuevo === antes) return;
    valorNativo.set.call(el, nuevo);
    var pos = neg ? 1 : 0, vistos = 0;
    while (pos < nuevo.length && vistos < cuenta) { if (/[\d.]/.test(nuevo[pos])) vistos++; pos++; }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* algunos tipos de campo no dejan */ }
  }
  // borrar sobre una coma borra el número de al lado (si no, la coma vuelve a salir y "no borra")
  document.addEventListener('beforeinput', function (e) {
    var el = e.target;
    if (!el.matches || !el.matches('input[data-monto]') || el.selectionStart !== el.selectionEnd) return;
    var v = valorNativo.get.call(el), c = el.selectionStart;
    if (e.inputType === 'deleteContentBackward' && c > 0 && v[c - 1] === ',') el.setSelectionRange(c - 1, c - 1);
    else if (e.inputType === 'deleteContentForward' && v[c] === ',') el.setSelectionRange(c + 1, c + 1);
  });
  document.addEventListener('input', function (e) {
    if (e.target.matches && e.target.matches('input[data-monto]')) comasAlEscribir(e.target);
  });
  // al salir del campo se completa con sus centavos (1,500 → 1,500.00)
  document.addEventListener('focusout', function (e) {
    if (e.target.matches && e.target.matches('input[data-monto]')) valorNativo.set.call(e.target, conComas(valorNativo.get.call(e.target)));
  });

  function modal(titulo, html, alMontar, opc) {
    var m = document.getElementById('modal');
    m.querySelector('.modal__box').classList.toggle('modal__box--ancho', !!(opc && opc.ancho));
    document.getElementById('modalTitle').textContent = titulo;
    var cuerpo = document.getElementById('modalBody');
    cuerpo.innerHTML = html;
    focoPrevio = document.activeElement;
    m.hidden = false;
    if (typeof alMontar === 'function') alMontar(cuerpo);
    formatearMontos(cuerpo);
    var primero = cuerpo.querySelector('input:not([type=hidden]), select, textarea, button');
    if (primero) primero.focus();
  }

  function cerrarModal() {
    var m = document.getElementById('modal');
    if (m.hidden) return;
    m.hidden = true;
    document.getElementById('modalBody').innerHTML = '';
    if (focoPrevio && focoPrevio.focus) focoPrevio.focus();
    focoPrevio = null;
  }

  function confirmar(titulo, texto, etiquetaOk, alAceptar, critico) {
    modal(titulo,
      '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.6">' + esc(texto) + '</p>' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" data-cancel="1">Cancelar</button>' +
      '<button type="button" class="btn ' + (critico ? 'btn--crit' : '') + '" data-ok="1">' + esc(etiquetaOk) + '</button>' +
      '</div>',
      function (cuerpo) {
        cuerpo.querySelector('[data-cancel]').onclick = cerrarModal;
        cuerpo.querySelector('[data-ok]').onclick = function () { cerrarModal(); alAceptar(); };
      });
  }

  /** Pide un texto corto (un motivo, una nota) en la ventana de la app. */
  function pedirTexto(titulo, texto, etiquetaOk, alAceptar) {
    modal(titulo,
      '<p style="font-size:13.5px;color:var(--ink-2);line-height:1.6">' + esc(texto) + '</p>' +
      '<input class="input" id="uiTexto" style="margin-top:12px" autocomplete="off">' +
      '<div class="formactions">' +
      '<button type="button" class="btn btn--ghost" data-cancel="1">Regresar</button>' +
      '<button type="button" class="btn btn--crit" data-ok="1">' + esc(etiquetaOk) + '</button>' +
      '</div>',
      function (cuerpo) {
        cuerpo.querySelector('[data-cancel]').onclick = cerrarModal;
        cuerpo.querySelector('[data-ok]').onclick = function () {
          var v = cuerpo.querySelector('#uiTexto').value.trim();
          if (!v) { toast('Escribe el motivo', 'crit'); return; }
          cerrarModal();
          alAceptar(v);
        };
      });
  }

  /**
   * Baja una tabla como archivo .csv que Excel abre directo. Lleva BOM para que
   * los acentos se vean bien.
   */
  function descargarCSV(nombre, encabezados, filas) {
    function celda(v) {
      if (typeof v === 'number') return String(Math.round(v * 100) / 100);
      var t = String(v === null || v === undefined ? '' : v);
      return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }
    var csv = [encabezados].concat(filas).map(function (f) { return f.map(celda).join(','); }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = String(nombre).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('Descargado para Excel: ' + a.download, 'good');
  }

  /* ---------- Portapapeles ---------- */
  function copiar(texto, mensaje) {
    function aviso(ok) { toast(ok ? (mensaje || 'Copiado') : 'No se pudo copiar', ok ? 'good' : 'crit'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(function () { aviso(true); }, function () { aviso(false); });
      return;
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = texto;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      aviso(ok);
    } catch (e) { aviso(false); }
  }

  /* ---------- Distintivos y cifras ---------- */
  function pill(estado) {
    var e = CC.Model.ETIQUETA_ESTADO[estado] || CC.Model.ETIQUETA_ESTADO.corriente;
    return '<span class="pill ' + e.clase + '">' + e.texto + '</span>';
  }

  function pillLibre(texto, clase) {
    return '<span class="pill pill--flat ' + (clase || 'pill--mute') + '">' + esc(texto) + '</span>';
  }

  /** items: [{lab, val, tono, nota}] */
  function stats(items) {
    return '<div class="stats">' + items.map(function (s) {
      return '<div class="stat">' +
        '<span class="stat__lab">' + esc(s.lab) + '</span>' +
        '<span class="stat__val' + (s.tono ? ' stat__val--' + s.tono : '') + '">' + esc(s.val) + '</span>' +
        (s.nota ? '<span class="stat__note">' + s.nota + '</span>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  /** items: [{lab, val, frac, tono}] — barras horizontales proporcionales */
  function barras(items) {
    var max = items.reduce(function (a, i) { return Math.max(a, i.frac || 0); }, 0) || 1;
    return '<div class="bars">' + items.map(function (i) {
      var w = Math.max(1.5, ((i.frac || 0) / max) * 100);
      var color = i.tono === 'crit' ? 'var(--crit)' : i.tono === 'warn' ? 'var(--warn)'
        : i.tono === 'good' ? 'var(--good)' : 'var(--accent)';
      return '<div class="bar">' +
        '<span class="bar__lab" title="' + esc(i.lab) + '">' + esc(i.lab) + '</span>' +
        '<span class="bar__track"><span class="bar__fill" style="width:' + w.toFixed(1) + '%;background:' + color + '"></span></span>' +
        '<span class="bar__val">' + esc(i.val) + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  /* ---------- Grafica de ingresos contra egresos ---------- */

  /** Redondea hacia arriba a una cifra "redonda" para el eje. */
  function techo(n) {
    if (n <= 0) return 1000;
    var mag = Math.pow(10, Math.floor(Math.log(n) / Math.LN10));
    var r = n / mag;
    var paso = r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10;
    return paso * mag;
  }

  var ejeFmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });

  function graficaSerie(serie) {
    var W = 680, H = 252, padL = 64, padR = 14, padT = 14, padB = 36;
    var pw = W - padL - padR, ph = H - padT - padB;

    var pico = serie.reduce(function (a, s) {
      return Math.max(a, s.ingresos || 0, s.egresos || 0);
    }, 0);
    var top = techo(pico * 1.08);
    var n = Math.max(1, serie.length);
    var gw = pw / n;
    var bw = Math.min(24, gw * 0.28);
    var y = function (v) { return padT + ph - (v / top) * ph; };

    var s = [];
    s.push('<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'aria-label="Ingresos cobrados y egresos por mes">');

    // Reticula y etiquetas del eje vertical
    for (var i = 0; i <= 4; i++) {
      var v = top * i / 4;
      var yy = y(v);
      s.push('<line class="grid" x1="' + padL + '" y1="' + yy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yy.toFixed(1) + '"/>');
      s.push('<text x="' + (padL - 9) + '" y="' + (yy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10">' +
        ejeFmt.format(Math.round(v)) + '</text>');
    }
    s.push('<line class="axis" x1="' + padL + '" y1="' + (padT + ph) + '" x2="' + (W - padR) + '" y2="' + (padT + ph) + '"/>');

    // Barras por mes
    serie.forEach(function (d, k) {
      var cx = padL + gw * k + gw / 2;
      var x1 = cx - bw - 2, x2 = cx + 2;
      var hIn = Math.max(0, (d.ingresos / top) * ph);
      var hEg = Math.max(0, (d.egresos / top) * ph);
      s.push('<rect x="' + x1.toFixed(1) + '" y="' + y(d.ingresos).toFixed(1) + '" width="' + bw.toFixed(1) +
        '" height="' + hIn.toFixed(1) + '" rx="2" fill="var(--c-serie-1)"><title>Ingresos ' +
        esc(CC.fmt.periodoCorto(d.periodo)) + ': ' + esc(CC.fmt.money(d.ingresos)) + '</title></rect>');
      s.push('<rect x="' + x2.toFixed(1) + '" y="' + y(d.egresos).toFixed(1) + '" width="' + bw.toFixed(1) +
        '" height="' + hEg.toFixed(1) + '" rx="2" fill="var(--c-serie-2)"><title>Egresos ' +
        esc(CC.fmt.periodoCorto(d.periodo)) + ': ' + esc(CC.fmt.money(d.egresos)) + '</title></rect>');
      s.push('<text x="' + cx.toFixed(1) + '" y="' + (padT + ph + 17) + '" text-anchor="middle" font-size="10.5">' +
        esc(CC.fmt.mesCorto(d.periodo)) + '</text>');
    });

    s.push('</svg>');
    return s.join('');
  }

  function leyendaSerie() {
    return '<div class="legend">' +
      '<b><i style="background:var(--c-serie-1)"></i>Ingresos</b>' +
      '<b><i style="background:var(--c-serie-2)"></i>Egresos</b>' +
      '<b class="muted">Pesos por mes</b>' +
      '</div>';
  }

  /* ---------- Tema ---------- */
  var TEMAS = ['sistema', 'claro', 'oscuro'];

  function leerTema() {
    try { return window.localStorage.getItem('cuotaclara.tema') || 'sistema'; }
    catch (e) { return 'sistema'; }
  }

  function aplicarTema(t) {
    var raiz = document.documentElement;
    if (t === 'claro') raiz.setAttribute('data-theme', 'light');
    else if (t === 'oscuro') raiz.setAttribute('data-theme', 'dark');
    else raiz.removeAttribute('data-theme');
    try { window.localStorage.setItem('cuotaclara.tema', t); } catch (e) { /* sin persistencia */ }
    // Los selectores de tema (menú lateral, "Más" en el celular y Ajustes) marcan el elegido
    document.querySelectorAll('[data-tema]').forEach(function (b) {
      var on = b.getAttribute('data-tema') === t;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* Tamaño de la letra: toda la pantalla un poco más grande, para quien lo necesite */
  function leerLetra() {
    try { return window.localStorage.getItem('cuotaclara.letra') || '1'; } catch (e) { return '1'; }
  }
  function aplicarLetra(z) {
    document.documentElement.style.zoom = z === '1' ? '' : z;
    try { window.localStorage.setItem('cuotaclara.letra', z); } catch (e) { /* sin persistencia */ }
  }

  function ciclarTema() {
    var actual = leerTema();
    aplicarTema(TEMAS[(TEMAS.indexOf(actual) + 1) % TEMAS.length]);
  }

  /**
   * Una imagen elegida (el logo) lista para guardarse: sobre fondo blanco, para que
   * un PNG transparente no salga negro, y de máximo ladoMax píxeles.
   */
  function imagenEnBlanco(archivo, ladoMax) {
    return new Promise(function (resolver, rechazar) {
      var lector = new FileReader();
      lector.onerror = function () { rechazar(new Error('No se pudo leer el archivo')); };
      lector.onload = function () {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, (ladoMax || 500) / Math.max(img.width || 1, img.height || 1));
          var lienzo = document.createElement('canvas');
          lienzo.width = Math.max(1, Math.round((img.width || 300) * k));
          lienzo.height = Math.max(1, Math.round((img.height || 150) * k));
          var cx = lienzo.getContext('2d');
          cx.fillStyle = '#FFFFFF';
          cx.fillRect(0, 0, lienzo.width, lienzo.height);
          cx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
          resolver(lienzo.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = function () { rechazar(new Error('El archivo no es una imagen')); };
        img.src = lector.result;
      };
      lector.readAsDataURL(archivo);
    });
  }

  return {
    esc: esc, h: h, icono: icono, imagenEnBlanco: imagenEnBlanco,
    normBusca: normBusca, coincide: coincide, coincideCasa: coincideCasa,
    cajaBuscar: cajaBuscar, conectarBuscar: conectarBuscar,
    toast: toast, modal: modal, cerrarModal: cerrarModal, confirmar: confirmar, copiar: copiar,
    pedirTexto: pedirTexto, descargarCSV: descargarCSV, formatearMontos: formatearMontos,
    pill: pill, pillLibre: pillLibre, stats: stats, barras: barras,
    graficaSerie: graficaSerie, leyendaSerie: leyendaSerie,
    leerTema: leerTema, aplicarTema: aplicarTema, ciclarTema: ciclarTema, leerLetra: leerLetra, aplicarLetra: aplicarLetra
  };
})();
