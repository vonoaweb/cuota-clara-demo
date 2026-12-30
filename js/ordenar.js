/* ordenar.js — tocar el encabezado de una tabla la ordena por fecha o por monto.
 *
 * Mallorca, 22-dic-2026: "si picas el monto se va la parte con menos o mayor, también con la fecha que le dé
 * click y se ve lo más reciente". Primer toque: lo más reciente o lo más alto arriba; segundo toque, al revés.
 * Se conecta solo en cada pantalla: reconoce qué columnas son fechas o cantidades por lo que traen escrito.
 */
window.CC = window.CC || {};

CC.Ordenar = (function () {
  'use strict';
  var MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
  var memoria = {}, pantalla = '';   // cómo quedó cada tabla mientras siguen en la misma pantalla

  function fecha(t) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/.exec(t);
    if (m) return ((Number(m[3]) * 100 + Number(m[2])) * 100 + Number(m[1])) * 10000 + Number(m[4] || 0) * 100 + Number(m[5] || 0);
    m = /^(?:(\d{1,2}) (?:de )?)?([a-zé]{3})[a-z]*\.? (?:de )?(\d{4})/i.exec(t);
    var mes = m && MESES[m[2].toLowerCase()];
    return mes ? ((Number(m[3]) * 100 + mes) * 100 + Number(m[1] || 0)) * 10000 : null;
  }
  function numero(t) {
    if (!/^[-−]?\s?\$?\s?[-−]?[\d,]+(\.\d+)?\s?%?$/.test(t)) return null;
    return Number(t.replace(/[^\d.]/g, '')) * (/[-−]/.test(t) ? -1 : 1);
  }
  function texto(td) { return td ? td.textContent.replace(/\s+/g, ' ').trim() : ''; }

  /** Ordena una lista ya leída: lo vacío siempre al final y, si empatan, como estaban. */
  function lista(l, valor, dir) {
    return l.map(function (x, i) { return { x: x, i: i, v: valor(x) }; }).sort(function (a, b) {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      return a.v === b.v ? a.i - b.i : (a.v < b.v ? -1 : 1) * (dir === 'desc' ? -1 : 1);
    }).map(function (o) { return o.x; });
  }

  function preparar(tabla, llave) {
    var cabeza = tabla.tHead, cuerpo = tabla.tBodies[0];
    if (!cabeza || cabeza.rows.length !== 1 || !cuerpo || tabla.tBodies.length > 1) return;
    if (/\b(er2|anual|histdet|resban|tcob)\b/.test(tabla.className) || cuerpo.querySelector('.ledger__grupo,.subtotal,[data-erdet]')) return;
    var ths = Array.prototype.slice.call(cabeza.rows[0].cells);
    var todas = Array.prototype.slice.call(cuerpo.rows);
    var filas = todas.filter(function (tr) { return tr.cells.length === ths.length && !/hoja__(captura|ini)/.test(tr.className); });
    if (filas.length < 2) return;
    var ini = cuerpo.querySelector('.hoja__ini'), arriba = todas.slice(0, todas.indexOf(filas[0])).filter(function (tr) { return tr !== ini; });
    var resto = todas.filter(function (tr) { return tr !== ini && filas.indexOf(tr) < 0 && arriba.indexOf(tr) < 0; });

    function acomodar(col, dir) {
      var k = ths.indexOf(col), leer = col._tipo === 'fecha' ? fecha : numero;
      var orden = lista(filas, function (tr) { return leer(texto(tr.cells[k])); }, dir);
      // el saldo inicial es de antes del primer movimiento: con lo más reciente arriba, va hasta abajo
      var iniArriba = col._tipo === 'fecha' && dir === 'asc';
      var final = arriba.concat(ini && iniArriba ? [ini] : [], orden, ini && !iniArriba ? [ini] : [], resto);
      var pedazo = document.createDocumentFragment();
      final.forEach(function (tr) { pedazo.appendChild(tr); });
      cuerpo.appendChild(pedazo);
      var n = 0;
      final.forEach(function (tr) {
        var c = tr.cells[0];
        if (c && c.className === 'hoja__n' && /^\d+$/.test(texto(c))) c.textContent = String(++n);
      });
      orden.forEach(function (tr, i) { if (tr.hasAttribute('data-orden')) tr.setAttribute('data-orden', String(i)); });
      ths.forEach(function (th) { if (th._tipo) th.setAttribute('aria-sort', th === col ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'); });
      return orden;
    }

    ths.forEach(function (th, k) {
      if (!texto(th)) return;
      var con = 0, f = 0, n = 0;
      filas.slice(0, 60).forEach(function (tr) {
        var t = texto(tr.cells[k]);
        if (!t || t === '—') return;
        con++;
        if (fecha(t) !== null) f++; else if (numero(t) !== null) n++;
      });
      if (!con || Math.max(f, n) < con) return;
      th._tipo = f ? 'fecha' : 'numero';
      th.classList.add('th-orden');
      th.tabIndex = 0;
      th.title = f ? 'Ordenar por fecha' : 'Ordenar de mayor a menor o de menor a mayor';
      th.setAttribute('aria-sort', 'none');
      var tocar = function () {
        var antes = memoria[llave], dir = 'desc';
        if (antes && antes.col === texto(th)) dir = antes.dir === 'desc' ? 'asc' : 'desc';
        else {
          var leer = f ? fecha : numero, val = function (tr) { return leer(texto(tr.cells[k])); };
          // si ya estaba de lo más reciente a lo más antiguo, el primer toque lo voltea
          if (lista(filas, val, 'desc').every(function (tr, i) { return tr === filas[i]; })) dir = 'asc';
        }
        memoria[llave] = { col: texto(th), dir: dir };
        acomodar(th, dir);
      };
      th.onclick = tocar;
      th.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocar(); } };
    });

    var guardado = memoria[llave];
    var col = guardado && ths.filter(function (th) { return th._tipo && texto(th) === guardado.col; })[0];
    if (col) acomodar(col, guardado.dir);
  }

  /** Las tablas de una ventana: se ordenan igual, pero sin recordar cómo quedaron. */
  function tablas(raiz) {
    raiz.querySelectorAll('table').forEach(function (t, i) { delete memoria['ventana' + i]; preparar(t, 'ventana' + i); });
  }

  function conectar(raiz) {
    var aqui = location.hash.split('?')[0];
    if (aqui !== pantalla) { memoria = {}; pantalla = aqui; }
    raiz.querySelectorAll('table').forEach(function (t, i) { preparar(t, t.id || 'tabla' + i); });
  }

  return {
    conectar: conectar, tablas: tablas, lista: lista,
    /** { col, dir } de una tabla, para que el Excel salga en el mismo orden que la pantalla. */
    actual: function (id) { return memoria[id] || null; },
    olvidar: function (id) { delete memoria[id]; }
  };
})();
