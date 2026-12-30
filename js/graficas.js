/* graficas.js — gráficas sin librerías (SVG y HTML), para Reportes y el Panel.
 * Mallorca, 21-dic-2026: "poner diferentes gráficas en los reportes y en el panel abajo".
 *   barrasMes   ingresos contra egresos, mes por mes (barras agrupadas, un solo eje)
 *   linea       el saldo al cierre de cada mes
 *   ranking     conceptos ordenados de mayor a menor (nombre, barra y cifra)
 *   segmentos   un total partido en pocas partes (gastos fijos, variables y otros)
 *   medidor     una proporción contra su total (casas al corriente)
 * Colores: paleta categórica validada (azul, naranja, aqua); el texto va en las tintas del sistema.
 * Cada marca trae su globito al pasar el mouse (data-tip).
 */
window.CC = window.CC || {};

CC.Graficas = (function () {
  var esc = function (s) { return CC.ui.esc(s); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function etiquetaMes(per) { return MES[Number(per.slice(5, 7)) - 1] + ' ' + per.slice(2, 4); }
  function dinero(n) { return CC.fmt.money2(n); }
  function corto(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + ' M';
    if (a >= 1e3) return s + '$' + Math.round(a / 1e3) + ' mil';
    return s + '$' + Math.round(a);
  }
  /** Marcas del eje: 0 y tres pasos "redondos" hasta pasar el máximo. */
  function escala(max, min) {
    min = Math.min(0, min || 0);
    var rango = Math.max(max - min, 1), paso = Math.pow(10, Math.floor(Math.log10(rango / 3)));
    [1, 2, 2.5, 5, 10].some(function (m) { if (rango / (paso * m) <= 4) { paso = paso * m; return true; } return false; });
    var bajo = Math.floor(min / paso) * paso, alto = Math.ceil(max / paso) * paso;
    if (alto === bajo) alto = bajo + paso;
    var marcas = [];
    for (var v = bajo; v <= alto + paso / 2; v += paso) marcas.push(v);
    return { min: bajo, max: alto, marcas: marcas };
  }
  function vacio(txt) { return '<div class="empty viz-vacio"><p>' + esc(txt || 'Todavía no hay datos para esta gráfica.') + '</p></div>'; }
  function leyenda(series) {
    return '<div class="viz-leyenda">' + series.map(function (s) {
      return '<span><i class="viz-sw" style="background:var(' + s.color + ')"></i>' + esc(s.nombre) + '</span>';
    }).join('') + '</div>';
  }

  /** Barras agrupadas por mes. series: [{nombre, valores[], color: '--viz-1'}] */
  function barrasMes(meses, series, opt) {
    opt = opt || {};
    var max = 0;
    series.forEach(function (s) { s.valores.forEach(function (v) { if (v > max) max = v; }); });
    if (!meses.length || max <= 0) return vacio(opt.vacio);
    var W = 640, H = 220, izq = 58, der = 8, arr = 10, abj = 26;
    var e = escala(max), ancho = (W - izq - der) / meses.length;
    var y = function (v) { return arr + (H - arr - abj) * (1 - (v - e.min) / (e.max - e.min)); };
    var nb = series.length, hueco = 2, grosor = Math.max(3, Math.min(22, (ancho * 0.72 - hueco * (nb - 1)) / nb));
    var g = '';
    e.marcas.forEach(function (v) {
      g += '<line class="viz-grid" x1="' + izq + '" x2="' + (W - der) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="viz-eje" x="' + (izq - 6) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(corto(v)) + '</text>';
    });
    var cadaN = Math.ceil(meses.length / 12);
    meses.forEach(function (per, i) {
      var x0 = izq + i * ancho + (ancho - (grosor * nb + hueco * (nb - 1))) / 2;
      var tip = CC.fmt.periodo(per) + ': ' + series.map(function (s) { return s.nombre + ' ' + dinero(s.valores[i] || 0); }).join(' · ');
      series.forEach(function (s, k) {
        var v = s.valores[i] || 0, x = x0 + k * (grosor + hueco), y1 = y(Math.max(v, 0)), y0 = y(0);
        var alto = Math.max(0, y0 - y1);
        if (alto > 0.4) g += '<path fill="var(' + s.color + ')" d="' + barra(x, y1, grosor, alto) + '"/>';
      });
      g += '<rect class="viz-hit" x="' + (izq + i * ancho) + '" y="' + arr + '" width="' + ancho + '" height="' + (H - arr - abj) + '" data-tip="' + esc(tip) + '"/>';
      if (i % cadaN === 0) g += '<text class="viz-eje" x="' + (izq + i * ancho + ancho / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(etiquetaMes(per)) + '</text>';
    });
    g += '<line class="viz-base" x1="' + izq + '" x2="' + (W - der) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    return leyenda(series) + '<svg class="viz" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.titulo || 'Gráfica por mes') + '">' + g + '</svg>';
  }
  /** Barra con las puntas de arriba redondeadas (4 px) y la base recta sobre el eje. */
  function barra(x, y, w, h) {
    var r = Math.min(4, w / 2, h);
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) +
      'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  /** Una línea por mes (el saldo al cierre). */
  function linea(meses, valores, opt) {
    opt = opt || {};
    var ok = valores.filter(function (v) { return v !== null && v !== undefined; });
    if (meses.length < 2 || ok.length < 2) return vacio(opt.vacio);
    var W = 640, H = 200, izq = 58, der = 14, arr = 12, abj = 26;
    var e = escala(Math.max.apply(null, ok), Math.min.apply(null, ok));
    var paso = (W - izq - der) / (meses.length - 1);
    var x = function (i) { return izq + i * paso; };
    var y = function (v) { return arr + (H - arr - abj) * (1 - (v - e.min) / (e.max - e.min)); };
    var g = '';
    e.marcas.forEach(function (v) {
      g += '<line class="viz-grid" x1="' + izq + '" x2="' + (W - der) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="viz-eje" x="' + (izq - 6) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(corto(v)) + '</text>';
    });
    if (e.min < 0) g += '<line class="viz-base" x1="' + izq + '" x2="' + (W - der) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    var d = '', cadaN = Math.ceil(meses.length / 12);
    valores.forEach(function (v, i) { if (v === null || v === undefined) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); });
    g += '<path class="viz-linea" d="' + d + '" stroke="var(' + (opt.color || '--viz-1') + ')"/>';
    valores.forEach(function (v, i) {
      if (i % cadaN === 0) g += '<text class="viz-eje" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(etiquetaMes(meses[i])) + '</text>';
      if (v === null || v === undefined) return;
      var ult = i === valores.length - 1;
      if (ult) g += '<circle class="viz-punto" cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="var(' + (opt.color || '--viz-1') + ')"/>' +
        '<text class="viz-valor" x="' + (x(i) - 6) + '" y="' + (y(v) - 9) + '" text-anchor="end">' + esc(dinero(v)) + '</text>';
      g += '<rect class="viz-hit" x="' + (x(i) - paso / 2) + '" y="' + arr + '" width="' + paso + '" height="' + (H - arr - abj) + '" data-tip="' +
        esc(CC.fmt.periodo(meses[i]) + ': ' + (opt.nombre || 'Saldo') + ' ' + dinero(v)) + '"/>';
    });
    return '<svg class="viz" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opt.titulo || 'Saldo por mes') + '">' + g + '</svg>';
  }

  /** Conceptos de mayor a menor; los que pasan de "cuantos" se juntan en "Otros". */
  function ranking(items, opt) {
    opt = opt || {};
    var lista = items.filter(function (x) { return x.valor > 0.005; }).sort(function (a, b) { return b.valor - a.valor; });
    if (!lista.length) return vacio(opt.vacio);
    var cuantos = opt.cuantos || 8;
    if (lista.length > cuantos) {
      var resto = lista.slice(cuantos - 1);
      lista = lista.slice(0, cuantos - 1).concat([{ nombre: 'Otros (' + resto.length + ')', valor: resto.reduce(function (a, x) { return a + x.valor; }, 0) }]);
    }
    var total = opt.total || lista.reduce(function (a, x) { return a + x.valor; }, 0), max = lista[0].valor;
    return '<ul class="viz-ranking">' + lista.map(function (x) {
      var pct = total ? x.valor / total * 100 : 0;
      return '<li data-tip="' + esc(x.nombre + ': ' + dinero(x.valor) + ' (' + pct.toFixed(1) + '%)') + '"><span class="viz-ranking__nom">' + esc(x.nombre) + '</span>' +
        '<span class="viz-ranking__barra"><i style="width:' + Math.max(1, x.valor / max * 100).toFixed(1) + '%;background:var(' + (opt.color || '--viz-1') + ')"></i></span>' +
        '<span class="viz-ranking__num">' + esc(dinero(x.valor)) + ' <small>' + pct.toFixed(1) + '%</small></span></li>';
    }).join('') + '</ul>';
  }

  /** Un total partido en partes (máximo 3-4), con su leyenda y cifras. */
  function segmentos(partes, opt) {
    opt = opt || {};
    var lista = partes.filter(function (p) { return p.valor > 0.005; });
    var total = lista.reduce(function (a, p) { return a + p.valor; }, 0);
    if (!total) return vacio(opt.vacio);
    return '<div class="viz-seg">' + lista.map(function (p) {
      return '<i style="flex:' + p.valor.toFixed(2) + ';background:var(' + p.color + ')" data-tip="' + esc(p.nombre + ': ' + dinero(p.valor) + ' (' + (p.valor / total * 100).toFixed(1) + '%)') + '"></i>';
    }).join('') + '</div><ul class="viz-seg__ley">' + lista.map(function (p) {
      return '<li><i class="viz-sw" style="background:var(' + p.color + ')"></i><span>' + esc(p.nombre) + '</span><strong>' + esc(dinero(p.valor)) +
        '</strong><small>' + (p.valor / total * 100).toFixed(1) + '%</small></li>';
    }).join('') + '</ul>';
  }

  /** Cuántos de cuántos (una sola proporción). */
  function medidor(valor, total, texto) {
    if (!total) return vacio();
    var pct = valor / total * 100;
    return '<div class="viz-medidor" data-tip="' + esc(texto + ': ' + valor + ' de ' + total) + '"><div class="viz-medidor__cifra"><strong>' + Math.round(pct) + '%</strong><span>' +
      esc(texto) + ' · ' + valor + ' de ' + total + '</span></div><div class="viz-medidor__pista"><i style="width:' + pct.toFixed(1) + '%"></i></div></div>';
  }

  /* El globito: uno solo para toda la aplicación */
  var tip = null;
  function mover(e) {
    var t = e.target.closest && e.target.closest('[data-tip]');
    if (!t || !t.closest('.viz-root')) { if (tip) tip.hidden = true; return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'viz-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.textContent = t.getAttribute('data-tip');
    tip.hidden = false;
    var x = e.clientX + 14, y = e.clientY + 14, r = tip.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  document.addEventListener('mousemove', mover);
  document.addEventListener('scroll', function () { if (tip) tip.hidden = true; }, true);

  return { barrasMes: barrasMes, linea: linea, ranking: ranking, segmentos: segmentos, medidor: medidor, etiquetaMes: etiquetaMes };
})();
