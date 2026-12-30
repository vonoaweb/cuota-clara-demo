/* xlsx.js — escribe un Excel de verdad (.xlsx) sin librerías: un zip (sin comprimir) con el XML de
 * una hoja, sus estilos y sus anchos. Mallorca, 21-dic-2026: "el reporte cuando lo descarga no sale
 * tan bien como el Excel de CondoVive": títulos centrados, encabezados, montos con formato de pesos
 * (que se pueden sumar), porcentajes, y los totales en verde y rojo.
 *
 *   CC.Xlsx.descargar(nombre, { filas: [[celda...]], anchos: [n...], unir: ['A1:C1'] })
 *   celda: { v: valor, t: 'n'|'s', e: 'titulo'|'sub'|'cond'|<rol>-<tipo> }
 *   roles: normal, hdr, sec, sub, subtot, bien, mal, tot, fin · tipos: txt, din, pct
 */
window.CC = window.CC || {};

CC.Xlsx = (function () {
  var ROLES = ['normal', 'hdr', 'sec', 'sub', 'subtot', 'bien', 'mal', 'tot', 'fin'];
  var TIPOS = ['txt', 'din', 'pct'];
  // [fuente, relleno, borde] de cada rol
  var DE_ROL = { normal: [0, 0, 0], hdr: [1, 5, 1], sec: [1, 2, 0], sub: [1, 0, 0], subtot: [1, 0, 3], bien: [4, 3, 0], mal: [5, 4, 0], tot: [1, 0, 3], fin: [6, 6, 2] };
  var BASE = { titulo: 1, sub: 2, cond: 3 };

  function estilo(e) {
    if (BASE[e] !== undefined) return BASE[e];
    var p = String(e || 'normal-txt').split('-'), r = ROLES.indexOf(p[0]), t = TIPOS.indexOf(p[1] || 'txt');
    return 4 + Math.max(0, r) * 3 + Math.max(0, t);
  }

  function estilos() {
    var fuentes = [
      '<font><sz val="10"/><name val="Calibri"/></font>',
      '<font><b/><sz val="10"/><name val="Calibri"/></font>',
      '<font><b/><sz val="14"/><name val="Calibri"/></font>',
      '<font><sz val="9"/><color rgb="FF666666"/><name val="Calibri"/></font>',
      '<font><b/><sz val="10"/><color rgb="FF1A6E45"/><name val="Calibri"/></font>',
      '<font><b/><sz val="10"/><color rgb="FF9C2F28"/><name val="Calibri"/></font>',
      '<font><b/><sz val="11"/><name val="Calibri"/></font>'
    ];
    var relleno = function (rgb) { return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>'; };
    var rellenos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
      relleno('F2F2F2'), relleno('DFEFE6'), relleno('F7E2E0'), relleno('DDE5EE'), relleno('E4EBF2')];
    var bordes = ['<border><left/><right/><top/><bottom/><diagonal/></border>',
      '<border><left/><right/><top/><bottom style="thin"><color rgb="FF8EA0B2"/></bottom><diagonal/></border>',
      '<border><left/><right/><top style="medium"><color rgb="FF1B2733"/></top><bottom/><diagonal/></border>',
      '<border><left/><right/><top style="thin"><color rgb="FFB7C3CE"/></top><bottom/><diagonal/></border>'];
    var xf = function (f, r, b, n, al) {
      return '<xf numFmtId="' + n + '" fontId="' + f + '" fillId="' + r + '" borderId="' + b + '" xfId="0"' +
        (n ? ' applyNumberFormat="1"' : '') + ' applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="' + al + '" vertical="center"/></xf>';
    };
    var xfs = [xf(0, 0, 0, 0, 'general'), xf(2, 0, 0, 0, 'center'), xf(3, 0, 0, 0, 'center'), xf(1, 0, 0, 0, 'center')];
    ROLES.forEach(function (rol) {
      var d = DE_ROL[rol];
      xfs.push(xf(d[0], d[1], d[2], 0, 'left'), xf(d[0], d[1], d[2], 164, 'right'), xf(d[0], d[1], d[2], 165, 'right'));
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="0.00%"/></numFmts>' +
      '<fonts count="' + fuentes.length + '">' + fuentes.join('') + '</fonts>' +
      '<fills count="' + rellenos.length + '">' + rellenos.join('') + '</fills>' +
      '<borders count="' + bordes.length + '">' + bordes.join('') + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  function xml(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function columna(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  function hoja(h) {
    var filas = h.filas.map(function (fila, r) {
      return '<row r="' + (r + 1) + '">' + fila.map(function (c, k) {
        if (!c) return '';
        var ref = columna(k) + (r + 1), s = ' s="' + estilo(c.e) + '"';
        if (c.t === 'n' && isFinite(c.v)) return '<c r="' + ref + '"' + s + '><v>' + c.v + '</v></c>';
        if (c.v === '' || c.v === null || c.v === undefined) return '<c r="' + ref + '"' + s + '/>';
        return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xml(c.v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var anchos = (h.anchos || []).map(function (w, k) { return '<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('');
    var unir = (h.unir || []).length ? '<mergeCells count="' + h.unir.length + '">' + h.unir.map(function (u) { return '<mergeCell ref="' + u + '"/>'; }).join('') + '</mergeCells>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>' +
      (anchos ? '<cols>' + anchos + '</cols>' : '') + '<sheetData>' + filas + '</sheetData>' + unir +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup orientation="' + (h.horizontal ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  /* ---- zip sin comprimir ---- */
  var TABLA = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(archivos) {
    var enc = new TextEncoder(), partes = [], central = [], pos = 0;
    var u16 = function (n) { return [n & 0xFF, (n >>> 8) & 0xFF]; };
    var u32 = function (n) { return [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]; };
    archivos.forEach(function (a) {
      var nombre = enc.encode(a.nombre), datos = enc.encode(a.texto), crc = crc32(datos);
      var comun = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(datos.length), u32(datos.length), u16(nombre.length), u16(0));
      var local = new Uint8Array([].concat(u32(0x04034b50), comun));
      partes.push(local, nombre, datos);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), comun, u16(0), u16(0), u16(0), u32(0), u32(pos))), nombre);
      pos += local.length + nombre.length + datos.length;
    });
    var tamCentral = central.reduce(function (a, b) { return a + b.length; }, 0);
    var fin = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(archivos.length), u16(archivos.length), u32(tamCentral), u32(pos), u16(0)));
    return new Blob(partes.concat(central, [fin]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function libro(h) {
    var nombreHoja = xml(String(h.hoja || 'Reporte').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31));
    return zip([
      { nombre: '[Content_Types].xml', texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { nombre: '_rels/.rels', texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { nombre: 'xl/workbook.xml', texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + nombreHoja + '" sheetId="1" r:id="rId1"/></sheets></workbook>' },
      { nombre: 'xl/_rels/workbook.xml.rels', texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { nombre: 'xl/styles.xml', texto: estilos() },
      { nombre: 'xl/worksheets/sheet1.xml', texto: hoja(h) }
    ]);
  }

  function descargar(nombre, h) {
    var blob = libro(h), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = String(nombre).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    CC.ui.toast('Descargado en Excel: ' + a.download, 'good');
  }

  return { descargar: descargar, libro: libro, columna: columna };
})();
