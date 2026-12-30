/* store.js — persistencia y estado.
 *
 * El resto de la aplicación nunca toca localStorage directamente: habla con
 * CC.Store. Eso deja un solo punto de cambio para conectar un backend real
 * (ver driver.remoto más abajo y el README): basta con implementar leer() y
 * escribir() contra una API y registrarlo con CC.Store.usarDriver().
 */
window.CC = window.CC || {};

CC.Store = (function () {
  // Todos los demos viven en el mismo sitio (vonoaweb.github.io) y comparten el
  // almacén del navegador: un perfil con `llave` guarda lo suyo aparte (la prueba de
  // un condominio no se mezcla con los demos ni se borra al abrir otro).
  var LLAVE = 'cuotaclara.v1' + (CC.Perfil && CC.Perfil.llave ? '.' + CC.Perfil.llave : '');
  var estado = null;
  var oyentes = [];
  var driver = null;

  /* ---- Driver local: el navegador de quien usa la aplicación ---- */
  var driverLocal = {
    nombre: 'local',
    disponible: function () {
      try {
        var k = '__cc_probe__';
        window.localStorage.setItem(k, '1');
        window.localStorage.removeItem(k);
        return true;
      } catch (e) { return false; }
    },
    leer: function () {
      try {
        var crudo = window.localStorage.getItem(LLAVE);
        return crudo ? JSON.parse(crudo) : null;
      } catch (e) { return null; }
    },
    escribir: function (datos) {
      try {
        window.localStorage.setItem(LLAVE, JSON.stringify(datos));
        return true;
      } catch (e) { return false; }
    },
    borrar: function () {
      try { window.localStorage.removeItem(LLAVE); return true; }
      catch (e) { return false; }
    }
  };

  /* ---- Driver en memoria: cuando el navegador bloquea el almacenamiento
         (ventana privada, cookies restringidas). La aplicacion sigue
         funcionando; los cambios se pierden al cerrar. ---- */
  var driverMemoria = (function () {
    var caja = null;
    return {
      nombre: 'memoria',
      disponible: function () { return true; },
      leer: function () { return caja; },
      escribir: function (datos) { caja = JSON.parse(JSON.stringify(datos)); return true; },
      borrar: function () { caja = null; return true; }
    };
  })();

  var driverPreferido = null;   // el programa de escritorio guarda en un archivo (escritorio.js)

  /**
   * Mallorca, 14-dic: los conceptos de egreso de su hoja anual. Una sola vez (meta.categoriasPerfil):
   * agrega las que falten (sin importar acentos ni mayúsculas), les pone el grupo de su hoja a las
   * que ya estaban, y quita las de ejemplo viejas que no tengan ningún egreso. Lo que ella haya
   * creado se queda; si después borra una, no vuelve a aparecer.
   */
  function ponerCategoriasDelPerfil(e) {
    var P = window.CC && CC.Perfil;
    if (!e || !P || !P.categorias || !P.categorias.length) return false;
    var version = P.semilla || 'perfil';
    e.meta = e.meta || {};
    if (e.meta.categoriasPerfil === version) return false;
    var norm = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); };
    e.categorias = e.categorias || [];
    var usadas = {};
    (e.gastos || []).forEach(function (g) { usadas[norm(g.categoria)] = 1; });
    (e.recibos || []).forEach(function (r) { usadas[norm(r.categoria)] = 1; });
    var viejas = {};
    (P.categoriasViejas || []).forEach(function (n) { viejas[norm(n)] = 1; });
    e.categorias = e.categorias.filter(function (c) { return !(viejas[norm(c.nombre)] && !usadas[norm(c.nombre)]); });
    var hay = {};
    e.categorias.forEach(function (c) { hay[norm(c.nombre)] = c; });
    P.categorias.forEach(function (x) {
      var ya = hay[norm(x[0])];
      if (ya) { ya.grupo = x[3] || ya.grupo; return; }
      e.categorias.push({ id: nuevoId('cat'), nombre: x[0], presupuesto: 0, proveedor: x[2] || '', grupo: x[3] || 'variable' });
    });
    e.meta.categoriasPerfil = version;
    return true;
  }

  /** Pone el logo del perfil del condominio si los datos no tienen (undefined = nunca lo tocaron). */
  function ponerLogoDelPerfil(e) {
    if (!e || !e.condominio || e.condominio.logo !== undefined) return false;
    if (!(window.CC && CC.Perfil && CC.Perfil.logo)) return false;
    e.condominio.logo = CC.Perfil.logo;
    return true;
  }

  function elegirDriver() {
    if (driverPreferido && driverPreferido.disponible()) return driverPreferido;
    return driverLocal.disponible() ? driverLocal : driverMemoria;
  }

  function nuevoId(prefijo) {
    return prefijo + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function emitir() {
    for (var i = 0; i < oyentes.length; i++) {
      try { oyentes[i](estado); } catch (e) { /* un oyente roto no tumba a los demas */ }
    }
  }

  /* Mientras corre una escritura envuelta (ver envolver), guardar espera: se guarda
     y se redibuja una sola vez al final, ya con su línea en la bitácora. */
  var envueltas = 0, guardarPendiente = false;

  function guardar() {
    selloHist++;
    if (envueltas) { guardarPendiente = true; return; }
    estado.meta.actualizado = new Date().toISOString();
    driver.escribir(estado);
    emitir();
  }

  /**
   * Completa lo que falte en un documento guardado por una version anterior.
   * Sin esto, a quien ya tenia datos le explotarian las secciones nuevas.
   */
  function migrar(d) {
    if (!d || typeof d !== 'object') return d;
    if (!Array.isArray(d.recibos)) d.recibos = [];
    if (!Array.isArray(d.notas)) d.notas = [];
    if (!Array.isArray(d.difusiones)) d.difusiones = [];
    if (!Array.isArray(d.documentos)) d.documentos = [];
    if (!d.reglamento || !Array.isArray(d.reglamento.capitulos)) {
      d.reglamento = { titulo: 'Reglamento Interno', aprobado: '', nota: '', capitulos: [] };
    }
    if (!Array.isArray(d.convenios)) d.convenios = [];
    if (!Array.isArray(d.avisosAdeudo)) d.avisosAdeudo = [];
    if (!Array.isArray(d.cajaChica)) d.cajaChica = [];
    if (!Array.isArray(d.amenidades)) d.amenidades = [];
    if (!Array.isArray(d.reservas)) d.reservas = [];
    if (!Array.isArray(d.visitas)) d.visitas = [];
    if (!Array.isArray(d.tickets)) d.tickets = [];
    if (!Array.isArray(d.facturas)) d.facturas = [];
    if (!Array.isArray(d.traspasos)) d.traspasos = [];
    if (!Array.isArray(d.cheques)) d.cheques = [];
    if (!Array.isArray(d.ajustesHist)) d.ajustesHist = [];
    if (!Array.isArray(d.adjuntos)) d.adjuntos = [];
    if (!Array.isArray(d.enviosEC)) d.enviosEC = [];
    if (!Array.isArray(d.ingresos)) d.ingresos = [];
    if (!Array.isArray(d.proveedores)) d.proveedores = [];
    if (!Array.isArray(d.arqueos)) d.arqueos = [];
    if (!Array.isArray(d.usuarios)) d.usuarios = [];
    if (!Array.isArray(d.bitacora)) d.bitacora = [];
    if (!Array.isArray(d.cierres)) d.cierres = [];
    if (!Array.isArray(d.entregas)) d.entregas = [];
    if (!d.meta) d.meta = { demo: false, creado: new Date().toISOString() };
    if (typeof d.meta.folioRecibo !== 'number') d.meta.folioRecibo = d.recibos.length;
    if (typeof d.meta.folioCaja !== 'number') d.meta.folioCaja = d.cajaChica.length;
    if (typeof d.meta.folioConvenio !== 'number') d.meta.folioConvenio = d.convenios.length;
    if (typeof d.meta.folioTicket !== 'number') d.meta.folioTicket = d.tickets.reduce(function (m, t) { return Math.max(m, Number(t.folio) || 0); }, 0);

    // Cada pago lleva folio para su recibo. A los pagos de antes se les pone
    // en orden de fecha, para que el folio siga la cronología.
    if (typeof d.meta.folioPago !== 'number') {
      var sinFolio = (d.pagos || []).slice().sort(function (a, b) {
        return (a.fecha || '') < (b.fecha || '') ? -1 : (a.fecha === b.fecha ? 0 : 1);
      });
      var f = 0;
      sinFolio.forEach(function (p) { if (typeof p.folio !== 'number') p.folio = ++f; else f = Math.max(f, p.folio); });
      d.meta.folioPago = f;
    }

    // Cuentas: el dinero está en el banco o en la caja chica. El "saldo inicial
    // en caja" de antes era el del banco.
    var c0 = d.condominio || {};
    if (!Array.isArray(d.cuentas)) {
      d.cuentas = [
        { id: 'banco', nombre: 'Banco', saldoInicial: Number(c0.saldoInicialCaja) || 0 },
        { id: 'caja', nombre: 'Caja chica', saldoInicial: 0 }
      ];
    }
    (d.pagos || []).forEach(function (x) { if (!x.cuenta) x.cuenta = x.metodo === 'Efectivo' ? 'caja' : 'banco'; });
    (d.gastos || []).forEach(function (x) { if (!x.cuenta) x.cuenta = x.metodo === 'Efectivo' ? 'caja' : 'banco'; });
    (d.categorias || []).forEach(function (x) {
      if (!x.grupo) x.grupo = (Number(x.presupuesto) || 0) > 0 ? 'fijo' : 'variable';
    });

    // Folio consecutivo de egresos, en orden de fecha
    if (typeof d.meta.folioEgreso !== 'number') {
      var fe = 0;
      (d.gastos || []).slice().sort(porFecha).forEach(function (g) {
        if (typeof g.folioE !== 'number') g.folioE = ++fe; else fe = Math.max(fe, g.folioE);
      });
      d.meta.folioEgreso = fe;
    }
    // Desde la 1.1.18 un cheque es un egreso desde que se gira: los que estaban sin cobrar pasan a serlo,
    // con su fecha. Los ya cobrados tenían su egreso; solo se les anota el estado. Los cancelados se quedan.
    if (d.cheques.some(function (c) { return !c.cancelado; })) {
      d.cheques.slice().sort(porFecha).forEach(function (c) {
        if (c.cancelado) return;
        var g = c.gastoId ? buscar(d.gastos, c.gastoId) : null;
        if (g) { g.chequeEstado = 'pagado'; g.chequeCobrado = c.cobrado || g.fecha; } else chequeAEgreso(d, c);
      });
      d.cheques = d.cheques.filter(function (c) { return c.cancelado; });
    }
    if (typeof d.meta.folioIngreso !== 'number') d.meta.folioIngreso = d.ingresos.length;
    if (typeof d.meta.folioTraspaso !== 'number') d.meta.folioTraspaso = d.traspasos.length;

    // La caja chica de antes (vales de un fondo fijo) y los recibos sueltos pasan a
    // ser egresos, ingresos y traspasos: el recibo y el egreso son una sola captura.
    if (d.cajaChica.length && !d.meta.cajaConvertida) convertirCajaChica(d);
    if (d.recibos.length && !d.meta.recibosConvertidos) convertirRecibos(d);

    // Reglas nuevas con su valor de siempre
    var c = d.condominio || {};
    if (!c.recargoModo) c.recargoModo = 'porcentaje';
    if (!Array.isArray(c.recargoTramos)) c.recargoTramos = [{ dia: 6, monto: 50 }, { dia: 18, monto: 100 }];
    if (c.avisoDiasTras === undefined) c.avisoDiasTras = 3;
    if (c.avisoRepetirDias === undefined) c.avisoRepetirDias = 7;
    if (c.fondoCajaChica === undefined) c.fondoCajaChica = 5000;

    // El campo de agrupación se llamaba "torre" cuando el ejemplo eran
    // departamentos; en un condominio de casas es la calle.
    (d.unidades || []).forEach(function (u) {
      if (u.calle === undefined) u.calle = u.torre || '';
    });
    return d;
  }

  function chequeAEgreso(d, c) {
    d.meta.folioEgreso = (d.meta.folioEgreso || 0) + 1;
    d.gastos.push({ id: nuevoId('gas'), folioE: d.meta.folioEgreso, periodo: String(c.fecha).slice(0, 7), fecha: c.fecha, fechaPago: c.fecha, concepto: c.concepto || 'Cheque', categoria: c.categoria || 'Otros gastos',
      proveedor: c.beneficiario || '', autorizo: c.autorizo || (d.condominio && d.condominio.administrador) || 'Administración', monto: Number(c.monto) || 0, metodo: 'Cheque', cuenta: c.cuenta || 'banco',
      referencia: c.numero || '', estado: 'pagado', chequeEstado: 'girado', chequeCobrado: '', nota: '', recibo: false, identificacion: '', fotoId: c.fotoId || null, registrado: c.registrado || new Date().toISOString() });
    var n = String(c.beneficiario || '').trim();
    if (n && !(d.proveedores || []).some(function (p) { return p.toLowerCase() === n.toLowerCase(); })) d.proveedores.push(n);
  }

  /* ---------- Correcciones al histórico ----------
   * Lo que vino del sistema anterior se guarda siempre como llegó. Lo que se corrige o elimina se anota aparte
   * (estado.ajustesHist) y estas vistas lo aplican al leer: el renglón, los conceptos de su mes, los saldos de ese
   * mes y los siguientes, y el saldo con que empezó cada cuenta. Así todo sigue cuadrando, se puede restaurar, y
   * volver a traer los archivos no revive lo eliminado.
   */
  function claveHist(x) { return [x.fecha, x.folio || '', x.casa || '', Number(x.monto) || 0, x.concepto || ''].join('|'); }
  var vistaH = null;
  function vistaHist() {
    var aj = estado.ajustesHist || [];
    if (!aj.length || !estado.movsCV) return null;
    if (vistaH && vistaH.mv0 === estado.movsCV && vistaH.h0 === estado.historial && vistaH.aj0 === aj && vistaH.sello === selloHist) return vistaH;
    var r2 = function (n) { return Math.round(n * 100) / 100; };
    var mv = Object.assign({}, estado.movsCV), h = estado.historial ? JSON.parse(JSON.stringify(estado.historial)) : null, cuentas = {}, inicio = (estado.condominio || {}).inicio || '9999-99';
    var grupo = {};
    (estado.categorias || []).forEach(function (c) { grupo[String(c.nombre).toLowerCase()] = { fijo: 'fijos', variable: 'variables' }[c.grupo] || 'otros'; });
    var sumar = function (o, nombre, n) {
      var k = Object.keys(o).filter(function (x) { return x.toLowerCase() === nombre.toLowerCase(); })[0] || nombre;
      o[k] = r2((o[k] || 0) + n);
    };
    var mover = function (tipo, x, signo) {
      var per = String(x.fecha).slice(0, 7), monto = (Number(x.monto) || 0) * signo, d = tipo === 'ing' ? monto : -monto, cta = x.cuenta || 'banco';
      if (per >= inicio) return;
      cuentas[cta] = r2((cuentas[cta] || 0) + d);
      if (!h || !h.meses) return;
      var m = h.meses[per];
      if (m && tipo === 'ing') CC.Model.desglosarIngreso(x.concepto, x.monto).forEach(function (k) { m.ingresos = m.ingresos || {}; sumar(m.ingresos, k.concepto, k.monto * signo); });
      else if (m) {
        var cat = x.categoria || 'Otros gastos', g = ['fijos', 'variables', 'otros'].filter(function (z) { return Object.keys(m[z] || {}).some(function (k) { return k.toLowerCase() === cat.toLowerCase(); }); })[0] || grupo[cat.toLowerCase()] || 'otros';
        m[g] = m[g] || {}; sumar(m[g], cat, monto);
      }
      Object.keys(h.meses).forEach(function (p) {
        var z = h.meses[p], hay = function (k) { return z[k] !== null && z[k] !== undefined; };
        if (p > per && hay('inicial')) z.inicial = r2(Number(z.inicial) + d);
        if (p >= per && hay('final')) z.final = r2(Number(z.final) + d);
      });
      if (h.anios && h.anios[per.slice(0, 4)]) { var t = h.anios[per.slice(0, 4)], kt = tipo === 'ing' ? 'totalIngresos' : 'totalEgresos'; t[kt] = r2((Number(t[kt]) || 0) + monto); }
    };
    [['ing', 'ingresos'], ['egr', 'egresos']].forEach(function (t) {
      var de = {};
      aj.forEach(function (a) { if (a.tipo === t[0]) de[a.clave] = a; });
      if (!Object.keys(de).length) return;
      var out = [];
      (estado.movsCV[t[1]] || []).forEach(function (x) {
        var a = de[claveHist(x)];
        if (!a) { out.push(x); return; }
        delete de[a.clave];
        mover(t[0], x, -1);
        if (a.nuevo) { mover(t[0], a.nuevo, 1); out.push(Object.assign({}, x, a.nuevo, { ajuste: a.id })); }
      });
      mv[t[1]] = out;
    });
    vistaH = { mv0: estado.movsCV, h0: estado.historial, aj0: aj, sello: selloHist, mv: mv, h: h, cuentas: cuentas };
    return vistaH;
  }
  var selloHist = 0;   // sube en cada guardado: lo que se leyó antes ya no sirve
  function conAjuste(c) {
    var v = c && vistaHist(), d = v && v.cuentas[c.id];
    return d ? Object.assign({}, c, { saldoInicial: Math.round(((Number(c.saldoInicial) || 0) + d) * 100) / 100 }) : c;
  }

  function porFecha(a, b) {
    return (a.fecha || '') < (b.fecha || '') ? -1 : (a.fecha === b.fecha ? 0 : 1);
  }

  function convertirCajaChica(d) {
    var quitar = {};
    d.cajaChica.slice().sort(porFecha).forEach(function (m) {
      if (m.tipo === 'egreso') {
        d.meta.folioEgreso = (d.meta.folioEgreso || 0) + 1;
        d.gastos.push({
          id: nuevoId('gas'), folioE: d.meta.folioEgreso, periodo: m.periodo, fecha: m.fecha,
          categoria: m.categoria || 'Caja chica', proveedor: m.nombre || '', concepto: m.concepto,
          monto: m.monto, estado: 'pagado', metodo: 'Efectivo', cuenta: 'caja', folio: '', referencia: '',
          recibo: true, firmaId: m.firmaId || null, firmaInline: m.firmaInline || null, fotoId: m.fotoId || null,
          identificacion: m.identificacion || '', nota: m.nota || ''
        });
      } else if (m.tipo === 'ingreso') {
        d.meta.folioIngreso = (d.meta.folioIngreso || 0) + 1;
        d.ingresos.push({
          id: nuevoId('ing'), folio: d.meta.folioIngreso, periodo: m.periodo, fecha: m.fecha, cuenta: 'caja',
          concepto: m.concepto, categoria: m.categoria || '', nombre: m.nombre || '', unidadId: m.unidadId || null,
          monto: m.monto, metodo: 'Efectivo', firmaId: m.firmaId || null, firmaInline: m.firmaInline || null,
          fotoId: m.fotoId || null, nota: m.nota || ''
        });
      } else {
        // La reposición era dinero que pasaba del banco a la caja: es un traspaso, no un gasto
        if (m.gastoId) quitar[m.gastoId] = 1;
        d.meta.folioTraspaso = (d.meta.folioTraspaso || 0) + 1;
        d.traspasos.push({
          id: nuevoId('tra'), folio: d.meta.folioTraspaso, periodo: m.periodo, fecha: m.fecha,
          de: 'banco', a: 'caja', monto: m.monto, referencia: '', nota: m.concepto
        });
      }
    });
    d.gastos = d.gastos.filter(function (g) { return !quitar[g.id]; });
    d.cajaChica = [];
    d.meta.cajaConvertida = true;
  }

  function convertirRecibos(d) {
    d.recibos.slice().sort(porFecha).forEach(function (r) {
      d.meta.folioEgreso = (d.meta.folioEgreso || 0) + 1;
      d.gastos.push({
        id: nuevoId('gas'), folioE: d.meta.folioEgreso, periodo: r.periodo || String(r.fecha).slice(0, 7),
        fecha: r.fecha, categoria: r.categoria || 'Otros', proveedor: r.nombre || '', concepto: r.concepto,
        monto: r.monto, estado: 'pagado', metodo: r.metodo || 'Efectivo',
        cuenta: (r.metodo || 'Efectivo') === 'Efectivo' ? 'caja' : 'banco', folio: '', referencia: '',
        recibo: true, firmaId: r.firmaId || null, firmaInline: r.firmaInline || null, fotoId: r.fotoId || null,
        identificacion: r.identificacion || '', nota: r.nota || ''
      });
    });
    d.recibos = [];
    d.meta.recibosConvertidos = true;
  }

  /* ---------- Quién, cuándo y de qué mes ----------
     Toda escritura pasa por aquí (envolver, al final): se revisa que quien la hace
     tenga permiso y que el mes no esté cerrado, y se anota en la bitácora. */

  function quien() {
    var u = CC.Sesion && CC.Sesion.usuario();
    return u ? { id: u.id, nombre: u.nombre } : null;
  }

  function mesCerrado(periodo) {
    return !!periodo && !!estado && (estado.cierres || []).some(function (c) { return c.periodo === periodo && !c.reabierto; });
  }

  /** Un error que se le muestra tal cual a quien usa el sistema (app.js lo pone en un aviso). */
  function Bloqueo(mensaje) { var e = new Error(mensaje); e.bloqueo = true; return e; }

  var MONEDA = function (n) { return CC.fmt.money2(Number(n) || 0); };
  var F4 = function (pre, n) { return pre + String(n || 0).padStart(4, '0'); };
  var CASA = function (id) { var u = buscar(estado.unidades, id); return u ? 'casa ' + u.clave : ''; };
  var PER = function (fecha) { return fecha ? String(fecha).slice(0, 7) : null; };
  var pagoDe = function (id) { return buscar(estado.pagos, id) || {}; };
  var gastoDe = function (id) { return buscar(estado.gastos, id) || {}; };
  var cargoDe = function (id) { return buscar(estado.cargos, id) || {}; };
  var traspasoDe = function (id) { return buscar(estado.traspasos, id) || {}; };
  var ingresoDe = function (id) { return buscar(estado.ingresos, id) || {}; };
  var camposCorregidos = function (o) {
    var h = (o && o.historial) || [];
    var N = { unidadId: 'casa', aplica: 'meses que cubre', metodo: 'forma de pago', periodo: 'mes', fecha: 'fecha', monto: 'monto', cuenta: 'cuenta', referencia: 'referencia', nota: 'nota' };
    return h.length ? Object.keys(h[h.length - 1].antes).map(function (k) { return N[k] || k; }).join(', ') : '';
  };

  /*
   * Por cada escritura: rol ('comite' si solo el comité la hace), mes (los meses que
   * toca, para el candado del cierre), nuevo (al registro se le anota quién lo hizo)
   * y nota (lo que queda en la bitácora: [qué hizo, detalle]).
   */
  var REGLAS = {
    agregarPago: { nuevo: true, mes: function (p) { return [PER(p.fecha), p.periodo]; },
      nota: function (r) { return ['Registró el pago ' + F4('P-', r.folio), CASA(r.unidadId) + ' · ' + MONEDA(r.monto) + ' · ' + (r.metodo || '')]; } },
    editarPago: { mes: function (id, c) { var p = pagoDe(id); return [PER(p.fecha), p.periodo, c && PER(c.fecha), c && c.periodo]; },
      nota: function (r) { return r ? ['Corrigió el pago ' + F4('P-', r.folio), CASA(r.unidadId) + ' · cambió: ' + (camposCorregidos(r) || '—')] : null; } },
    cancelarPago: { mes: function (id) { var p = pagoDe(id); return [PER(p.fecha), p.periodo]; },
      nota: function (r, id, motivo) { var p = pagoDe(id); return ['Canceló el pago ' + F4('P-', p.folio), CASA(p.unidadId) + ' · ' + MONEDA(p.monto) + ' · motivo: ' + (motivo || '—')]; } },
    reactivarPago: { mes: function (id) { var p = pagoDe(id); return [PER(p.fecha), p.periodo]; },
      nota: function (r) { return r ? ['Restauró el pago ' + F4('P-', r.folio), CASA(r.unidadId) + ' · ' + MONEDA(r.monto)] : null; } },
    agregarCargo: { nuevo: true, mes: function (c) { return [c.periodo]; },
      nota: function (r) { return ['Cargó ' + (r.concepto || 'un cargo'), CASA(r.unidadId) + ' · ' + MONEDA(r.monto)]; } },
    agregarCargos: { mes: function (l) { return l.map(function (c) { return c.periodo; }); },
      nota: function (n, l) { return ['Generó ' + n + (n === 1 ? ' cargo' : ' cargos'), (l[0] && l[0].concepto) || '']; } },
    editarCargo: { mes: function (id) { return [cargoDe(id).periodo]; },
      nota: function (r) { return r ? ['Corrigió un cargo', CASA(r.unidadId) + ' · ' + r.concepto + ' · ahora ' + MONEDA(r.monto)] : null; } },
    condonarCargo: { mes: function (id) { return [cargoDe(id).periodo]; },
      nota: function (r, id, motivo) { var c = cargoDe(id); return ['Condonó ' + (c.concepto || 'un cargo'), CASA(c.unidadId) + ' · motivo: ' + (motivo || '—')]; } },
    borrarCargo: { mes: function (id) { return [cargoDe(id).periodo]; }, antes: function (id) { return cargoDe(id); },
      nota: function (r, id, antes) { return ['Borró un cargo', CASA(antes.unidadId) + ' · ' + (antes.concepto || '') + ' · ' + MONEDA(antes.monto)]; } },
    agregarGasto: { nuevo: true, mes: function (g) { return [g.periodo, PER(g.fecha)]; },
      nota: function (r) { return ['Registró el egreso ' + F4('E-', r.folioE), r.concepto + ' · ' + MONEDA(r.monto)]; } },
    editarGasto: { mes: function (id, c) { var g = gastoDe(id); return [g.periodo, c && PER(c.fecha)]; },
      nota: function (r) { return r ? ['Corrigió el egreso ' + F4('E-', r.folioE), 'cambió: ' + (camposCorregidos(r) || '—')] : null; } },
    cancelarGasto: { mes: function (id) { return [gastoDe(id).periodo]; },
      nota: function (r, id, motivo) { var g = gastoDe(id); return ['Canceló el egreso ' + F4('E-', g.folioE), g.concepto + ' · ' + MONEDA(g.monto) + ' · motivo: ' + (motivo || '—')]; } },
    revisarGastos: { rol: 'comite',
      nota: function (r, ids) { return ['Revisó ' + ids.length + (ids.length === 1 ? ' egreso' : ' egresos'), ids.map(function (id) { return F4('E-', gastoDe(id).folioE); }).join(', ')]; } },
    estadoCheque: { nota: function (r, id, e) { return r ? [e === 'girado' ? 'Regresó un cheque a girado' : 'Marcó pagado un cheque', r.concepto + ' · ' + MONEDA(r.monto) + ' · egreso ' + F4('E-', r.folioE)] : null; } },
    ajustarHistorico: { mes: function (tipo, antes, nuevo) { return [PER(antes.fecha), nuevo && PER(nuevo.fecha)]; },
      nota: function (r, tipo, antes, nuevo, motivo) {
        return [(nuevo ? 'Corrigió ' : 'Eliminó ') + (tipo === 'ing' ? 'un ingreso' : 'un egreso') + ' del histórico', 'folio ' + (antes.folio || 's/f') + ' del ' + CC.fmt.fechaCorta(antes.fecha) + ' · ' + MONEDA(antes.monto) +
          (nuevo && Math.abs(nuevo.monto - antes.monto) > 0.004 ? ' → ' + MONEDA(nuevo.monto) : '') + ' · motivo: ' + motivo];
      } },
    agregarAdjuntos: { nota: function (r) { return [r.length === 1 ? 'Adjuntó un archivo' : 'Adjuntó ' + r.length + ' archivos', r.map(function (a) { return a.nombre; }).join(', ') + ' · ' + r[0].de.texto]; } },
    borrarAdjunto: { nota: function (r) { return r ? ['Quitó un archivo adjunto', r.nombre + ' · ' + r.de.texto] : null; } },
    anotarEnvioEstado: { nota: function (r) {
      var u = r[0].unidadId && buscar(estado.unidades, r[0].unidadId);
      return [r[0].tipo === 'financiero' ? 'Mandó el estado financiero' : 'Mandó el estado de cuenta', (u ? 'casa ' + u.clave : r.length === 1 ? r[0].nombre || '' : r.length + ' personas') + ' · por ' + (r[0].medio === 'wa' ? 'WhatsApp' : 'correo')];
    } },
    restaurarHistorico: { mes: function (id) { var a = buscar(estado.ajustesHist, id); return a ? [PER(a.antes.fecha), a.nuevo && PER(a.nuevo.fecha)] : []; },
      nota: function (r) { return r ? ['Restauró un movimiento del histórico', 'folio ' + (r.antes.folio || 's/f') + ' · ' + MONEDA(r.antes.monto)] : null; } },
    ponerChequesCondoVive: { nota: function (n) { return n ? ['Trajo los cheques en circulación', n + (n === 1 ? ' cheque' : ' cheques')] : null; } },
    agregarTraspaso: { nuevo: true, mes: function (t) { return [PER(t.fecha)]; },
      nota: function (r) { return ['Registró el traspaso ' + F4('T-', r.folio), MONEDA(r.monto)]; } },
    editarTraspaso: { mes: function (id, c) { return [PER(traspasoDe(id).fecha), c && PER(c.fecha)]; },
      nota: function (r) { return r ? ['Corrigió el traspaso ' + F4('T-', r.folio), 'cambió: ' + (camposCorregidos(r) || '—')] : null; } },
    cancelarTraspaso: { mes: function (id) { return [PER(traspasoDe(id).fecha)]; },
      nota: function (r, id, motivo) { var t = traspasoDe(id); return ['Canceló el traspaso ' + F4('T-', t.folio), MONEDA(t.monto) + ' · motivo: ' + (motivo || '—')]; } },
    agregarIngreso: { nuevo: true, mes: function (i) { return [PER(i.fecha)]; },
      nota: function (r) { return ['Registró el ingreso ' + F4('I-', r.folio), r.concepto + ' · ' + MONEDA(r.monto)]; } },
    editarIngreso: { mes: function (id, c) { return [PER(ingresoDe(id).fecha), c && PER(c.fecha)]; },
      nota: function (r) { return r ? ['Corrigió el ingreso ' + F4('I-', r.folio), 'cambió: ' + (camposCorregidos(r) || '—')] : null; } },
    cancelarIngreso: { mes: function (id) { return [PER(ingresoDe(id).fecha)]; },
      nota: function (r, id, motivo) { var i = ingresoDe(id); return ['Canceló el ingreso ' + F4('I-', i.folio), (i.concepto || '') + ' · ' + MONEDA(i.monto) + ' · motivo: ' + (motivo || '—')]; } },
    agregarArqueo: { nuevo: true,
      nota: function (r) { return ['Contó la caja chica (arqueo)', 'contado ' + MONEDA(r.contado) + ' · diferencia ' + MONEDA(r.diferencia)]; } },
    actualizarCuenta: { candadoInicial: true,
      nota: function (r) { return r ? ['Cambió los datos de la cuenta ' + r.nombre, 'saldo inicial ' + MONEDA(r.saldoInicial)] : null; } },
    agregarUnidad: { nuevo: true, nota: function (r) { return ['Dio de alta la casa ' + r.clave, r.propietario || '']; } },
    actualizarUnidad: { nota: function (r, id, c) { return r ? ['Cambió los datos de la casa ' + r.clave, Object.keys(c || {}).join(', ')] : null; } },
    borrarUnidad: {
      mes: function (id) {
        return estado.cargos.filter(function (c) { return c.unidadId === id; }).map(function (c) { return c.periodo; })
          .concat(estado.pagos.filter(function (p) { return p.unidadId === id; }).map(function (p) { return p.periodo; }))
          .concat(estado.pagos.filter(function (p) { return p.unidadId === id; }).map(function (p) { return PER(p.fecha); }));
      },
      antes: function (id) {
        var u = buscar(estado.unidades, id) || {};
        var debia = estado.cargos.filter(function (c) { return c.unidadId === id; })
          .reduce(function (a, c) { return a + (Number(c.monto) || 0); }, 0);
        var pgs = estado.pagos.filter(function (p) { return p.unidadId === id; });
        var pagado = pgs.filter(function (p) { return !p.cancelado; }).reduce(function (a, p) { return a + (Number(p.monto) || 0); }, 0);
        var facs = (estado.facturas || []).filter(function (f) { return f.unidadId === id || (u.clave && String(f.casa || '') === String(u.clave)); }).length;
        return { clave: u.clave, propietario: u.propietario, debia: debia, nPagos: pgs.length, pagado: pagado, nFacturas: facs };
      },
      nota: function (r, id, antes) {
        if (!r) return null;
        var extra = [];
        if (antes.debia > 0.005) extra.push('cargos ' + MONEDA(antes.debia));
        if (antes.nPagos) extra.push(antes.nPagos + (antes.nPagos === 1 ? ' pago' : ' pagos') + ' (' + MONEDA(antes.pagado) + ')');
        if (antes.nFacturas) extra.push(antes.nFacturas + (antes.nFacturas === 1 ? ' factura' : ' facturas'));
        return ['Eliminó la casa ' + antes.clave, (antes.propietario || 'sin propietario') +
          (extra.length ? ' · se borraron: ' + extra.join(', ') : '')];
      }
    },
    agregarUnidades: { nota: function (n, l) { return ['Dio de alta ' + n + (n === 1 ? ' casa' : ' casas'), l.length ? 'de la ' + l[0].clave + ' a la ' + l[l.length - 1].clave : '']; } },
    ponerCuentasCondoVive: { nota: function (n) { return ['Trajo los saldos de apertura de las cuentas', n + (n === 1 ? ' traspaso' : ' traspasos') + ' entre cuentas']; } },
    ponerMovimientosCondoVive: { nota: function (n, m) { return ['Trajo los movimientos de CondoVive', (m.ingresos || []).length + ' pagos y ' + (m.egresos || []).length + ' egresos para consultar']; } },
    ponerAdeudosCondoVive: { nota: function (n, l) {
      var t = l.reduce(function (a, c) { return a + (Number(c.monto) || 0); }, 0);
      return ['Trajo los adeudos de CondoVive', n + ' cargos por ' + MONEDA(t)]; } },
    ponerAdelantosCondoVive: { nota: function (n) { return n ? ['Trajo los pagos adelantados de CondoVive', n + (n === 1 ? ' recibo' : ' recibos') + ' de meses ya pagados'] : null; } },
    agregarCuenta: { candadoInicial: true, nota: function (c) { return c ? ['Dio de alta la cuenta ' + c.nombre, 'saldo inicial ' + MONEDA(c.saldoInicial)] : null; } },
    guardarProveedor: { nota: function (r, antes, nombre) { return [(antes ? 'Cambió los datos del proveedor ' : 'Dio de alta al proveedor ') + nombre, r.rfc || '']; } },
    bajaProveedor: { nota: function (r, nombre, baja) { return [(baja ? 'Dio de baja al proveedor ' : 'Volvió a activar al proveedor ') + nombre, '']; } },
    ponerProveedores: { nota: function (n) { return ['Trajo el catálogo de proveedores de CondoVive', n + ' proveedores']; } },
    agregarTicket: { nuevo: true, nota: function (r) { return ['Anotó el reporte ' + F4('R-', r.folio), CASA(r.unidadId) + ' · ' + (r.categoria || '') ]; } },
    actualizarTicket: { nota: function (r, id, c, nota) {
      if (!r) return null;
      var NOM = { activo: 'activo', pendiente: 'en proceso', resuelto: 'resuelto', cancelado: 'cancelado' };
      return [(c && c.estado ? 'Marcó ' + (NOM[c.estado] || c.estado) + ' el reporte ' : 'Siguió el reporte ') + F4('R-', r.folio), CASA(r.unidadId) + (nota ? ' · ' + nota : '')];
    } },
    ponerTicketsCondoVive: { nota: function (n) { return n ? ['Trajo los reportes (tickets) de CondoVive', n + (n === 1 ? ' reporte' : ' reportes')] : null; } },
    ponerFacturasCondoVive: { nota: function (n) { return n ? ['Trajo las facturas por casa', n + (n === 1 ? ' factura' : ' facturas')] : null; } },
    agregarFactura: { nuevo: true, nota: function (r) { return ['Registró una factura', (r.casa ? 'casa ' + r.casa + ' · ' : '') + (r.recibo ? 'recibo ' + r.recibo + ' · ' : '') + MONEDA(r.monto)]; } },
    actualizarFactura: { nota: function (r) { return r ? ['Actualizó el estatus de una factura', (r.casa ? 'casa ' + r.casa + ' · ' : '') + (r.recibo || '') + ' · ' + (r.estatus || '')] : null; } },
    ponerCobranzaCondoVive: { nota: function (n, l) { return ['Trajo el resumen de cobranza de CondoVive', l.map(function (x) { return x.concepto + ' ' + x.anio; }).join(', ')]; } },
    ponerHistorial: { nota: function (n, h) { return h ? ['Trajo el estado de resultados de CondoVive', n + (n === 1 ? ' mes' : ' meses') + (h.anio ? ' de ' + h.anio : '')] : ['Quitó el historial de CondoVive', '']; } },
    actualizarUnidades: { nota: function (n) { return n ? ['Llenó el padrón', n + (n === 1 ? ' casa' : ' casas') + ' con cambios'] : null; } },
    ponerSaldosAnteriores: { candadoInicial: true, mes: function (l) { return l.map(function (c) { return c.periodo; }); },
      antes: function () { return estado.cargos.filter(function (c) { return c.tipo === 'inicial'; }); },
      nota: function (n, l, antes) {
        var resumen = function (lista) {
          var t = lista.reduce(function (a, c) { return a + (Number(c.monto) || 0); }, 0);
          var casas = {}; lista.forEach(function (c) { casas[c.unidadId] = 1; });
          var k = Object.keys(casas).length;
          return k + (k === 1 ? ' casa · ' : ' casas · ') + MONEDA(t);
        };
        if (!antes.length) return ['Puso lo que debía cada casa al empezar', resumen(l)];
        return ['Corrigió lo que debía cada casa al empezar', 'antes: ' + resumen(antes) + ' → ahora: ' + resumen(l)];
      } },
    agregarConvenio: { nuevo: true, nota: function (r) { return ['Hizo el convenio ' + F4('CV-', r.folio), CASA(r.unidadId) + ' · ' + MONEDA(r.adeudo)]; } },
    actualizarConvenio: { nota: function (r, id, c) {
      if (!r) return null;
      if (c && c.estado === 'cancelado') return ['Canceló el convenio ' + F4('CV-', r.folio), CASA(r.unidadId) + ' · motivo: ' + (c.motivoCancelacion || '—')];
      return ['Cambió el convenio ' + F4('CV-', r.folio), Object.keys(c || {}).join(', ')];
    } },
    actualizarCondominio: { nota: function (r, c) { return ['Cambió los datos del condominio', Object.keys(c || {}).filter(function (k) { return k !== 'logo'; }).join(', ') || 'logo']; } },
    actualizarCategorias: { nota: function () { return ['Cambió las categorías y el presupuesto', '']; } },
    agregarUsuario: { rol: 'comite-o-primero',
      nota: function (r) { return ['Dio de alta al usuario ' + r.nombre, CC.Sesion ? CC.Sesion.nombreRol(r.rol) : r.rol]; } },
    actualizarUsuario: { rol: 'comite-o-uno-mismo',
      nota: function (r, id, c) {
        if (!r) return null;
        var que = c.activo === false ? 'Dio de baja al usuario ' : c.clave ? 'Cambió la contraseña de ' : 'Cambió el usuario ';
        return [que + r.nombre, c.rol ? 'ahora: ' + (CC.Sesion ? CC.Sesion.nombreRol(c.rol) : c.rol) : ''];
      } },
    cerrarMes: { rol: 'comite', nota: function (r, p) { return ['Cerró el mes de ' + CC.fmt.periodo(p), (r && r.nota) || '']; } },
    reabrirMes: { rol: 'comite', nota: function (r, p, motivo) { return r ? ['Reabrió el mes de ' + CC.fmt.periodo(p), 'motivo: ' + (motivo || '—')] : null; } },
    agregarEntrega: { rol: 'comite', nota: function (r) { return ['Hizo la entrega-recepción', (r.entrega || '') + ' entrega a ' + (r.recibe || '')]; } },
    empezarDeCero: { rol: 'comite', nota: function () { return ['Empezó en blanco con los datos de su condominio', '']; } },
    importar: { rol: 'comite', nota: function () { return ['Abrió una base de datos desde un archivo', 'reemplazó los datos que había']; } }
  };

  function envolver(api) {
    Object.keys(REGLAS).forEach(function (nombre) {
      var regla = REGLAS[nombre], original = api[nombre];
      if (typeof original !== 'function') return;
      api[nombre] = function () {
        var args = Array.prototype.slice.call(arguments);
        permiso(nombre, regla, args);
        if (regla.mes) {
          var meses = regla.mes.apply(null, args).filter(Boolean);
          var cerrado = meses.filter(mesCerrado)[0];
          if (cerrado) throw Bloqueo('El mes de ' + CC.fmt.periodo(cerrado) + ' ya está cerrado. ' +
            'Si hay que corregir algo, el comité tiene que reabrirlo en Reportes.');
        }
        if (regla.candadoInicial && (estado.cierres || []).some(function (c) { return !c.reabierto; })) {
          throw Bloqueo('Los saldos iniciales ya no se cambian: hay meses cerrados. El comité tendría que reabrirlos.');
        }
        var antes = regla.antes ? JSON.parse(JSON.stringify(regla.antes.apply(null, args))) : null;
        var autor = quien();
        var r;
        envueltas++;
        try { r = original.apply(api, args); } finally { envueltas--; }
        if (regla.nuevo && r && typeof r === 'object' && autor) r.registradoPor = autor;
        try {
          // la nota recibe: lo que regresó, los argumentos y, si la regla lo pide, cómo estaba antes
          var n = regla.nota.apply(null, [r].concat(args.slice(0, regla.antes ? 1 : args.length), antes ? [antes] : []));
          if (n) estado.bitacora.push({ fecha: new Date().toISOString(), por: autor, accion: n[0], detalle: n[1] || '' });
        } catch (e) { /* una nota que no se pudo escribir no detiene la captura */ }
        // Ya con la nota: se guarda y se redibuja una sola vez
        if (guardarPendiente && !envueltas) { guardarPendiente = false; guardar(); } else driver.escribir(estado);
        return r;
      };
    });
  }

  function permiso(nombre, regla, args) {
    if (!regla.rol || !CC.Sesion || !CC.Sesion.hayUsuarios()) return;
    var u = CC.Sesion.usuario();
    if (!u) throw Bloqueo('Primero entra con tu nombre y contraseña.');
    if (u.rol === 'comite') return;
    if (regla.rol === 'comite-o-uno-mismo' && args[0] === u.id && args[1] && !args[1].rol && args[1].activo !== false) return;
    throw Bloqueo('Esto lo hace alguien del comité (' + nombreAccion(nombre) + ').');
  }

  function nombreAccion(n) {
    return {
      revisarGastos: 'revisar egresos', cerrarMes: 'cerrar el mes', reabrirMes: 'reabrir el mes',
      agregarEntrega: 'entrega-recepción', agregarUsuario: 'dar de alta usuarios', actualizarUsuario: 'cambiar usuarios',
      empezarDeCero: 'empezar en blanco', importar: 'abrir una base de datos'
    }[n] || n;
  }

  function buscar(lista, id) {
    for (var i = 0; i < (lista || []).length; i++) if (lista[i].id === id) return lista[i];
    return null;
  }

  /** Aplica cambios y deja constancia de lo que había antes (para auditar). */
  function cambiarConHistorial(obj, cambios) {
    var antes = {}, hay = false;
    // Un campo vacío que se guarda vacío ('' en vez de nada, false en vez de nada) no es una corrección
    var vacio = function (v) { return v === undefined || v === null || v === '' || v === false; };
    Object.keys(cambios).forEach(function (k) {
      if (vacio(obj[k]) && vacio(cambios[k])) return;
      if (JSON.stringify(obj[k]) !== JSON.stringify(cambios[k])) { antes[k] = obj[k]; hay = true; }
    });
    if (!hay) return false;
    obj.historial = (obj.historial || []).concat([{ fecha: new Date().toISOString(), por: quien(), antes: antes }]);
    Object.assign(obj, cambios);
    return true;
  }

  var api = {
    /* --- ciclo de vida --- */
    iniciar: function () {
      driver = elegirDriver();
      var guardado = driver.leer();
      var usar = (guardado && guardado.version === 1) ? migrar(guardado) : null;

      // Si lo guardado salió del condominio de EJEMPLO de una versión anterior, se
      // vuelve a sembrar: quien abre el demo debe ver el actual, aunque haya
      // jugado con él (registrar un pago de prueba no lo vuelve un condominio
      // real). Un condominio real empieza vacío y no trae "semilla": ese nunca se
      // toca. Por si acaso, la copia anterior se guarda aparte.
      // En el programa del condominio (perfil con produccion: true) no hay ejemplo:
      // si lo guardado era de ejemplo, se empieza en blanco para que capturen lo suyo.
      var produccion = !!(CC.Perfil && CC.Perfil.produccion);
      if (usar && usar.meta && usar.meta.semilla && (produccion || usar.meta.semilla !== CC.Seed.SEMILLA)) {
        try { window.localStorage.setItem(LLAVE + '.anterior', JSON.stringify(usar)); } catch (e) { /* sin espacio */ }
        usar = null;
      }

      estado = usar || migrar(produccion ? CC.Seed.vacio(CC.Seed.condominioInicial()) : CC.Seed.construir());
      // El logo que viene en su perfil (Mallorca, 14-dic), si nunca han puesto ni quitado uno
      var conLogo = ponerLogoDelPerfil(estado);
      var conCategorias = produccion && ponerCategoriasDelPerfil(estado);
      if (!usar || conLogo || conCategorias) driver.escribir(estado);
      return estado;
    },
    usarDriver: function (d) {
      driver = d;
      var guardado = driver.leer();
      if (guardado) { estado = guardado; emitir(); }
    },
    driverActivo: function () { return driver ? driver.nombre : 'ninguno'; },
    preferirDriver: function (d) { driverPreferido = d; },
    persistente: function () { return driver !== driverMemoria; },

    /* --- lectura --- */
    estado: function () { return estado; },
    condominio: function () { return estado.condominio; },
    unidades: function () { return estado.unidades; },
    cargos: function () { return estado.cargos; },
    /** Los pagos que cuentan. Los cancelados conservan su folio pero no suman. */
    pagos: function () { return estado.pagos.filter(function (p) { return !p.cancelado; }); },
    /** Todos, con los cancelados: para la lista de cobranza y el control de folios. */
    todosLosPagos: function () { return estado.pagos; },
    gastos: function () { return estado.gastos; },
    avisos: function () { return estado.avisos; },
    categorias: function () { return estado.categorias; },
    /** Lo de los meses de antes de usar el programa, como lo dio el estado de resultados anual de CondoVive. */
    historial: function () { var v = vistaHist(); return v ? v.h : estado.historial || null; },
    /** Los pagos y egresos de CondoVive, renglón por renglón, para consultar (no mueven saldos). */
    movimientosCondoVive: function () { var v = vistaHist(); return v ? v.mv : estado.movsCV || null; },
    /** Traspasos entre cuentas y con cuánto abrió cada una, de los archivos "Cuenta Banco" y "Cuenta Caja Chica". */
    ponerCuentasCondoVive: function (d) {
      var mv = estado.movsCV || { ingresos: [], egresos: [] };
      if (d.traspasos) mv.traspasos = d.traspasos;
      mv.saldos = Object.assign({}, mv.saldos, d.saldos);
      estado.movsCV = mv;
      guardar();
      return (d.traspasos || []).length;
    },
    ponerMovimientosCondoVive: function (m) {
      var actual = estado.movsCV || { ingresos: [], egresos: [] };
      if (m.ingresos && m.ingresos.length) actual.ingresos = m.ingresos;
      if (m.egresos && m.egresos.length) actual.egresos = m.egresos;
      actual.traido = new Date().toISOString();
      estado.movsCV = actual;
      estado.meta.demo = false;
      guardar();
      return (m.ingresos || []).length + (m.egresos || []).length;
    },
    /**
     * Lo que debe cada casa según "Morosos histórico" de CondoVive, concepto por concepto. Reemplaza lo que
     * se haya traído antes de CondoVive (y el "saldo anterior" en un solo monto, para no contarlo dos veces).
     */
    ponerAdeudosCondoVive: function (cargos) {
      estado.cargos = estado.cargos.filter(function (c) { return !(c.origen === 'condovive' && !c.pagadoEnCV) && c.tipo !== 'inicial'; });
      cargos.forEach(function (c) { c.id = nuevoId('car'); c.origen = 'condovive'; estado.cargos.push(c); });
      estado.meta.demo = false;
      guardar();
      return cargos.length;
    },
    /** Meses pagados por adelantado en CondoVive: el cargo del mes y su pago (con el folio de CondoVive). */
    ponerAdelantosCondoVive: function (lista) {
      var ya = {};
      estado.pagos.forEach(function (p) { if (p.folioCV) ya[p.folioCV] = 1; });
      var n = 0;
      lista.forEach(function (x) {
        if (ya[x.pago.folioCV]) return;
        (x.cargos || []).forEach(function (c) { c.id = nuevoId('car'); c.origen = 'condovive'; c.pagadoEnCV = true; estado.cargos.push(c); });
        var p = x.pago; p.id = nuevoId('pag');
        estado.meta.folioPago = (estado.meta.folioPago || 0) + 1;
        p.folio = estado.meta.folioPago; p.registrado = new Date().toISOString(); p.origen = 'condovive';
        estado.pagos.push(p);
        n++;
      });
      if (n) { estado.meta.demo = false; guardar(); }
      return n;
    },
    /** El "Resumen de cobranza" de CondoVive: { concepto: { año: { casas: { clave: [12 meses] }, cargos, morosos, ingresos } } }. */
    cobranzaCondoVive: function () { return estado.cobranzaCV || {}; },
    ponerCobranzaCondoVive: function (lista) {
      estado.cobranzaCV = estado.cobranzaCV || {};
      lista.forEach(function (x) {
        estado.cobranzaCV[x.concepto] = estado.cobranzaCV[x.concepto] || {};
        estado.cobranzaCV[x.concepto][x.anio] = { casas: x.casas, cargos: x.cargos, morosos: x.morosos, ingresos: x.ingresos };
      });
      guardar();
      return lista.length;
    },
    /** Junta un año de CondoVive con los que ya estaban (si se vuelve a subir el mismo año, se reemplaza). */
    ponerHistorial: function (h) {
      var actual = estado.historial || { meses: {}, anios: {} };
      actual.anios = actual.anios || {};
      if (h && h.anio) {
        Object.keys(actual.meses).forEach(function (per) { if (per.slice(0, 4) === String(h.anio)) delete actual.meses[per]; });
        Object.keys(h.meses || {}).forEach(function (per) { actual.meses[per] = h.meses[per]; });
        actual.anios[h.anio] = { totalIngresos: h.totalIngresos, totalEgresos: h.totalEgresos, errores: h.errores || [], fuente: h.fuente, traido: h.traido };
      }
      estado.historial = actual;
      estado.meta.demo = false;
      guardar();
      return h ? Object.keys(h.meses || {}).length : 0;
    },
    recibos: function () { return estado.recibos || []; },
    notas: function () { return estado.notas || []; },
    difusiones: function () { return estado.difusiones || []; },
    documentos: function () { return estado.documentos || []; },
    reglamento: function () { return estado.reglamento; },
    convenios: function () { return estado.convenios || []; },
    avisosAdeudo: function () { return estado.avisosAdeudo || []; },
    cajaChica: function () { return estado.cajaChica || []; },
    /** El saldo inicial ya trae lo que se corrigió o eliminó del histórico. */
    cuentas: function () { return vistaHist() ? (estado.cuentas || []).map(conAjuste) : estado.cuentas || []; },
    cuenta: function (id) { return conAjuste(buscar(estado.cuentas, id)); },
    /** El saldo inicial como se capturó: es el que se edita. */
    saldoBase: function (id) { var c = buscar(estado.cuentas, id); return c ? Number(c.saldoInicial) || 0 : 0; },
    /** Otra cuenta además de banco y caja (Mallorca: "Inversión Enlace Negocios"). */
    agregarCuenta: function (nombre, saldoInicial) {
      nombre = String(nombre || '').trim();
      if (!nombre) return null;
      var ya = (estado.cuentas || []).filter(function (c) { return c.nombre.toLowerCase() === nombre.toLowerCase(); })[0];
      if (ya) { ya.saldoInicial = Number(saldoInicial) || 0; guardar(); return ya; }
      var c = { id: nuevoId('cta'), nombre: nombre, saldoInicial: Number(saldoInicial) || 0 };
      estado.cuentas.push(c);
      guardar();
      return c;
    },
    /** Datos de cada proveedor (RFC, razón social, banco…) del catálogo de CondoVive. */
    datosProveedores: function () { return estado.proveedoresDatos || {}; },
    /** Los datos de un proveedor, aunque el nombre venga con otras mayúsculas; {} si solo se tiene el nombre. */
    proveedor: function (nombre) {
      var d = estado.proveedoresDatos || {}, n = String(nombre || '').trim().toLowerCase();
      if (d[nombre]) return d[nombre];
      var k = Object.keys(d).filter(function (x) { return x.trim().toLowerCase() === n; })[0];
      return k ? d[k] : {};
    },
    /** Alta (antes = null) o cambio de datos. El nombre solo cambia si todavía no tiene egresos (lo cuida la pantalla). */
    guardarProveedor: function (antes, nombre, datos) {
      var d = estado.proveedoresDatos = estado.proveedoresDatos || {};
      var previo = antes ? this.proveedor(antes) : {};
      if (antes) {
        Object.keys(d).forEach(function (k) { if (d[k] === previo) delete d[k]; });
        if (antes !== nombre) estado.proveedores = estado.proveedores.map(function (p) { return p === antes ? nombre : p; });
      }
      this._anotarProveedor(nombre);
      d[nombre] = Object.assign({}, previo, datos, { nombre: nombre });
      estado.meta.demo = false;
      guardar();
      return d[nombre];
    },
    /** De baja: no sale al capturar egresos, pero sus pagos y sus datos se quedan. */
    bajaProveedor: function (nombre, baja) {
      var d = estado.proveedoresDatos = estado.proveedoresDatos || {}, x = this.proveedor(nombre);
      if (!x.nombre) d[nombre] = x = { nombre: nombre };
      x.baja = !!baja;
      estado.meta.demo = false;
      guardar();
      return x;
    },
    ponerProveedores: function (lista) {
      estado.proveedoresDatos = estado.proveedoresDatos || {};
      var self = this;
      // lo que se haya capturado aquí (teléfono, banco, baja) no se pierde al volver a traer el catálogo
      lista.forEach(function (p) { self._anotarProveedor(p.nombre); estado.proveedoresDatos[p.nombre] = Object.assign({}, self.proveedor(p.nombre), p); });
      guardar();
      return lista.length;
    },
    traspasos: function () { return estado.traspasos || []; },
    traspaso: function (id) { return buscar(estado.traspasos, id); },
    ingresos: function () { return estado.ingresos || []; },
    ingreso: function (id) { return buscar(estado.ingresos, id); },
    proveedores: function () { return estado.proveedores || []; },
    arqueos: function () { return estado.arqueos || []; },
    gasto: function (id) { return buscar(estado.gastos, id); },
    cargo: function (id) { return buscar(estado.cargos, id); },
    amenidades: function () { return estado.amenidades || []; },
    amenidad: function (id) {
      var l = estado.amenidades || [];
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    reservas: function () { return estado.reservas || []; },
    visitas: function () { return estado.visitas || []; },
    tickets: function () { return estado.tickets || []; },
    ticket: function (id) { return (estado.tickets || []).filter(function (t) { return t.id === id; })[0] || null; },
    facturas: function () { return estado.facturas || []; },
    factura: function (id) { return buscar(estado.facturas, id); },
    facturasDe: function (casaClave, unidadId) {
      var cl = casaClave !== undefined && casaClave !== null ? String(casaClave) : '';
      return (estado.facturas || []).filter(function (f) {
        return (unidadId && f.unidadId === unidadId) || (cl && String(f.casa || '') === cl);
      });
    },
    ponerFacturasCondoVive: function (lista) {
      estado.facturas = (estado.facturas || []).filter(function (f) { return f.origen !== 'condovive'; });
      var vistos = {};
      estado.facturas.forEach(function (f) { if (f.cvId) vistos[f.cvId] = 1; });
      var n = 0;
      (lista || []).forEach(function (x) {
        var cvId = x.cvId || x.id || '';
        if (cvId && vistos[cvId]) return;
        if (cvId) vistos[cvId] = 1;
        estado.facturas.push(Object.assign({}, x, {
          id: nuevoId('fac'),
          cvId: cvId,
          origen: 'condovive'
        }));
        n++;
      });
      estado.meta.demo = false;
      guardar();
      return n;
    },
    agregarFactura: function (f) {
      estado.facturas = estado.facturas || [];
      f.id = nuevoId('fac');
      f.registrado = new Date().toISOString();
      estado.facturas.push(f);
      estado.meta.demo = false;
      guardar();
      return f;
    },
    actualizarFactura: function (id, cambios) {
      var f = buscar(estado.facturas, id);
      if (!f) return null;
      if (cambiarConHistorial(f, cambios)) { estado.meta.demo = false; guardar(); }
      return f;
    },
    esDemo: function () { return !!estado.meta.demo; },

    unidad: function (id) {
      var u = estado.unidades;
      for (var i = 0; i < u.length; i++) if (u[i].id === id) return u[i];
      return null;
    },

    /* --- suscripcion: las vistas se redibujan cuando cambian los datos --- */
    alCambiar: function (fn) {
      oyentes.push(fn);
      return function () {
        var i = oyentes.indexOf(fn);
        if (i >= 0) oyentes.splice(i, 1);
      };
    },

    /* --- escritura --- */
    agregarPago: function (p) {
      p.id = nuevoId('pag');
      estado.meta.folioPago = (estado.meta.folioPago || 0) + 1;
      p.folio = estado.meta.folioPago;
      p.registrado = new Date().toISOString();
      estado.pagos.push(p);
      estado.meta.demo = false;
      guardar();
      return p;
    },
    /**
     * Corregir un pago (Mallorca, 13-nov: "me equivoco y pongo efectivo en vez de banco").
     * El folio no cambia y lo que tenía antes queda en su historial y en la bitácora.
     */
    editarPago: function (id, cambios) {
      var p = buscar(estado.pagos, id);
      if (!p || p.cancelado) return null;
      if (cambiarConHistorial(p, cambios)) { estado.meta.demo = false; guardar(); return p; }
      return null;
    },
    /**
     * Un pago no se borra: se cancela con su motivo. El folio sigue a la vista
     * para que no falte ninguno y el saldo de la casa se recalcula.
     */
    cancelarPago: function (id, motivo) {
      var p = buscar(estado.pagos, id);
      if (!p || p.cancelado) return;
      cambiarConHistorial(p, { cancelado: true, motivoCancelacion: motivo || '', canceladoEl: new Date().toISOString() });
      estado.meta.demo = false;
      guardar();
    },

    /** Un pago cancelado vuelve a contar (se restauró su recibo en el histórico). */
    reactivarPago: function (id) {
      var p = buscar(estado.pagos, id);
      if (!p || !p.cancelado) return null;
      cambiarConHistorial(p, { cancelado: false, motivoCancelacion: '', canceladoEl: '' });
      guardar();
      return p;
    },
    agregarCargo: function (c) {
      c.id = nuevoId('car');
      estado.cargos.push(c);
      estado.meta.demo = false;
      guardar();
      return c;
    },
    agregarCargos: function (lista) {
      for (var i = 0; i < lista.length; i++) {
        lista[i].id = nuevoId('car');
        estado.cargos.push(lista[i]);
      }
      estado.meta.demo = false;
      guardar();
      return lista.length;
    },
    /** Corrige un cargo (monto o concepto); queda marcado como corregido a mano. */
    editarCargo: function (id, cambios) {
      var c = buscar(estado.cargos, id);
      if (!c) return null;
      if (cambiarConHistorial(c, cambios)) {
        if (c.auto) c.manual = true;   // el sistema ya no lo vuelve a calcular
        estado.meta.demo = false;
        guardar();
      }
      return c;
    },
    /** Perdonar un cargo (un recargo, por ejemplo): queda en cero y a la vista. */
    condonarCargo: function (id, motivo) {
      var c = buscar(estado.cargos, id);
      if (!c) return;
      cambiarConHistorial(c, { monto: 0, condonado: true, motivo: motivo || '' });
      estado.meta.demo = false;
      guardar();
    },
    /**
     * Recargos que el sistema calcula solo. Es una regla del condominio, no una
     * captura: no convierte el demo en datos reales.
     */
    sincronizarRecargos: function (crear, actualizar) {
      // Lo de un mes cerrado ya no se mueve, ni siquiera los recargos automáticos
      crear = crear.filter(function (c) { return !mesCerrado(c.periodo); });
      actualizar = actualizar.filter(function (a) { var c = buscar(estado.cargos, a.id); return c && !mesCerrado(c.periodo); });
      if (!crear.length && !actualizar.length) return 0;
      crear.forEach(function (c) { estado.cargos.push(c); });
      actualizar.forEach(function (a) {
        var c = buscar(estado.cargos, a.id);
        if (c) c.monto = a.monto;
      });
      estado.cargos = estado.cargos.filter(function (c) {
        return !(c.tipo === 'recargo' && c.auto && !c.condonado && !c.manual && !(Number(c.monto) > 0.005));
      });
      guardar();
      return crear.length + actualizar.length;
    },
    borrarCargo: function (id) {
      estado.cargos = estado.cargos.filter(function (c) { return c.id !== id; });
      guardar();
    },

    agregarGasto: function (g) {
      g.id = nuevoId('gas');
      estado.meta.folioEgreso = (estado.meta.folioEgreso || 0) + 1;
      g.folioE = estado.meta.folioEgreso;
      if (!g.cuenta) g.cuenta = g.metodo === 'Efectivo' ? 'caja' : 'banco';
      g.registrado = new Date().toISOString();
      this._anotarProveedor(g.proveedor);
      estado.gastos.push(g);
      estado.meta.demo = false;
      guardar();
      return g;
    },
    actualizarGasto: function (id, cambios) {
      var g = estado.gastos;
      for (var i = 0; i < g.length; i++) {
        if (g[i].id === id) { Object.assign(g[i], cambios); break; }
      }
      guardar();
    },
    /** Corrige un egreso ya capturado; lo que tenía antes queda en su historial. */
    editarGasto: function (id, cambios) {
      var g = buscar(estado.gastos, id);
      if (!g) return null;
      if (cambios.fecha) cambios.periodo = String(cambios.fecha).slice(0, 7);
      var revisado = g.revision;
      if (cambiarConHistorial(g, cambios)) {
        // Lo que se corrige después de revisado vuelve a quedar por revisar
        if (revisado) { g.historial[g.historial.length - 1].antes.revision = revisado; g.revision = null; }
        this._anotarProveedor(g.proveedor);
        estado.meta.demo = false;
        guardar();
      }
      return g;
    },
    /** Cancelar en vez de borrar: el folio sigue a la vista, pero ya no cuenta. */
    cancelarGasto: function (id, motivo) {
      var g = buscar(estado.gastos, id);
      if (!g) return;
      cambiarConHistorial(g, { estado: 'cancelado', motivoCancelacion: motivo || '' });
      estado.meta.demo = false;
      guardar();
    },
    /** Quien revisa (el comité o el tesorero) da por buenos los egresos: queda su nombre y la fecha. */
    revisarGastos: function (ids, nombre) {
      var fecha = new Date().toISOString(), yo = quien();
      ids.forEach(function (id) {
        var g = buscar(estado.gastos, id);
        // nadie revisa lo que él mismo capturó o corrigió
        if (g && !api.tocoElGasto(g, yo)) g.revision = { nombre: nombre, fecha: fecha };
      });
      estado.meta.demo = false;
      guardar();
    },
    /** Si el usuario capturó el egreso o lo corrigió alguna vez (entonces no lo puede revisar). */
    tocoElGasto: function (g, u) {
      if (!u || !g) return false;
      if (g.registradoPor && g.registradoPor.id === u.id) return true;
      return (g.historial || []).some(function (h) { return h.por && h.por.id === u.id; });
    },
    _anotarProveedor: function (nombre) {
      nombre = String(nombre || '').trim();
      if (!nombre) return;
      var ya = (estado.proveedores || []).some(function (p) { return p.toLowerCase() === nombre.toLowerCase(); });
      if (!ya) estado.proveedores.push(nombre);
    },
    agregarCategoria: function (nombre, grupo) {
      nombre = String(nombre || '').trim();
      if (!nombre) return null;
      var ya = estado.categorias.filter(function (c) { return c.nombre.toLowerCase() === nombre.toLowerCase(); })[0];
      if (ya) return ya;
      var c = { id: nuevoId('cat'), nombre: nombre, presupuesto: 0, proveedor: '', grupo: grupo || 'variable' };
      estado.categorias.push(c);
      guardar();
      return c;
    },
    agregarUnidad: function (u) {
      u.id = nuevoId('uni');
      estado.unidades.push(u);
      estado.meta.demo = false;
      guardar();
      return u;
    },
    /** Varias casas de un jalón (Primeros pasos: crear de la 1 a la 105). */
    agregarUnidades: function (lista) {
      lista.forEach(function (u) { u.id = nuevoId('uni'); estado.unidades.push(u); });
      estado.meta.demo = false;
      guardar();
      return lista.length;
    },
    /** El padrón completo en una sola guardada: [{ id, cambios }]. */
    actualizarUnidades: function (lista) {
      var n = 0;
      lista.forEach(function (x) {
        var u = buscar(estado.unidades, x.id);
        if (u) { Object.assign(u, x.cambios); n++; }
      });
      if (n) { estado.meta.demo = false; guardar(); }
      return n;
    },
    /**
     * Lo que debía cada casa el día que empezaron con el sistema. Reemplaza lo que
     * se hubiera puesto antes (se puede corregir mientras arrancan).
     */
    ponerSaldosAnteriores: function (cargos) {
      estado.cargos = estado.cargos.filter(function (c) { return c.tipo !== 'inicial'; });
      cargos.forEach(function (c) { c.id = nuevoId('car'); c.tipo = 'inicial'; estado.cargos.push(c); });
      estado.meta.demo = false;
      guardar();
      return cargos.length;
    },
    actualizarUnidad: function (id, cambios) {
      var u = this.unidad(id);
      if (u) { Object.assign(u, cambios); guardar(); }
      return u;
    },
    /**
     * Borra una casa. Por defecto no deja borrar si tiene pagos o convenios con folio.
     * Con `forzar === true` (casa de prueba, p. ej. Casa 106): borra la casa junto con TODOS sus
     * cargos, pagos, convenios, facturas, ingresos, reportes, reservas, visitas, avisos y notas
     * para que no altere ningún reporte ni saldo, y ajusta los contadores de folio al máximo vigente.
     */
    /** ¿Es una casa de verdad, con pagos, facturas o adeudos de antes de empezar con el programa? */
    casaConHistoria: function (id) {
      var u = buscar(estado.unidades, id), clave = u ? String(u.clave || '') : '';
      if (!clave) return false;
      var mv = estado.movsCV || {};
      return (mv.ingresos || []).some(function (x) { return String(x.casa || '') === clave; }) ||
        (estado.facturas || []).some(function (f) { return f.origen === 'condovive' && (f.unidadId === id || String(f.casa || '') === clave); }) ||
        estado.cargos.some(function (c) { return c.unidadId === id && c.origen === 'condovive'; });
    },
    /** Folios de casas de prueba eliminadas: el número queda ocupado y a la vista, nunca se vuelve a usar. */
    foliosBaja: function () { return estado.foliosBaja || []; },
    borrarUnidad: function (id, forzar) {
      var uObj = buscar(estado.unidades, id);
      if (!uObj) return false;
      var tienePagos = estado.pagos.some(function (p) { return p.unidadId === id; });
      var tieneConv = (estado.convenios || []).some(function (c) { return c.unidadId === id; });
      if (!forzar) {
        if (tienePagos) return false;
        if (tieneConv) throw Bloqueo('Esta casa tiene un convenio con folio; no se puede eliminar.');
      }
      if (this.casaConHistoria(id)) {
        throw Bloqueo('La casa ' + uObj.clave + ' es del condominio: tiene pagos de meses anteriores. Solo se eliminan casas de prueba.');
      }
      var debe = estado.cargos.some(function (c) { return c.unidadId === id && Number(c.monto) > 0.005; });
      var u = CC.Sesion && CC.Sesion.hayUsuarios() ? CC.Sesion.usuario() : null;
      if ((debe || tienePagos || tieneConv) && u && u.rol !== 'comite') {
        throw Bloqueo('Esta casa tiene movimientos registrados: eliminarla cambia los números. Eso lo hace alguien del comité.');
      }
      var clave = String(uObj.clave || '');
      // Los folios no se borran ni se repiten ("que sean foliados para que no haya ninguna trampa")
      estado.foliosBaja = estado.foliosBaja || [];
      var hoyBaja = new Date().toISOString();
      [['P-', estado.pagos, 'monto'], ['I-', estado.ingresos, 'monto'], ['CV-', estado.convenios, 'adeudo']].forEach(function (s) {
        (s[1] || []).forEach(function (x) {
          if (x.unidadId !== id || !(Number(x.folio) > 0)) return;
          estado.foliosBaja.push({ pre: s[0], folio: x.folio, fecha: x.fecha, monto: Number(x[s[2]]) || 0, clave: clave, baja: hoyBaja });
        });
      });
      estado.unidades = estado.unidades.filter(function (x) { return x.id !== id; });
      estado.cargos = estado.cargos.filter(function (c) { return c.unidadId !== id; });
      estado.pagos = estado.pagos.filter(function (p) { return p.unidadId !== id; });
      estado.convenios = (estado.convenios || []).filter(function (c) { return c.unidadId !== id; });
      estado.ingresos = (estado.ingresos || []).filter(function (i) { return i.unidadId !== id; });
      estado.facturas = (estado.facturas || []).filter(function (f) { return f.unidadId !== id && (!clave || String(f.casa || '') !== clave); });
      estado.tickets = (estado.tickets || []).filter(function (t) { return t.unidadId !== id; });
      estado.reservas = (estado.reservas || []).filter(function (r) { return r.unidadId !== id; });
      estado.visitas = (estado.visitas || []).filter(function (v) { return v.unidadId !== id; });
      estado.avisosAdeudo = (estado.avisosAdeudo || []).filter(function (a) { return a.unidadId !== id; });
      estado.notas = (estado.notas || []).filter(function (n) { return n.unidadId !== id; });
      guardar();
      return true;
    },

    agregarAviso: function (a) {
      a.id = nuevoId('avi');
      estado.avisos.unshift(a);
      estado.meta.demo = false;
      guardar();
      return a;
    },
    borrarAviso: function (id) {
      estado.avisos = estado.avisos.filter(function (a) { return a.id !== id; });
      guardar();
    },

    /* --- recibos de pago a proveedores (el del jardinero) --- */
    siguienteFolio: function () {
      return (estado.meta.folioRecibo || 0) + 1;
    },
    agregarRecibo: function (r) {
      r.id = nuevoId('rec');
      estado.meta.folioRecibo = (estado.meta.folioRecibo || 0) + 1;
      r.folio = estado.meta.folioRecibo;
      r.registrado = new Date().toISOString();
      estado.recibos.unshift(r);
      estado.meta.demo = false;
      guardar();
      return r;
    },
    recibo: function (id) {
      var r = estado.recibos || [];
      for (var i = 0; i < r.length; i++) if (r[i].id === id) return r[i];
      return null;
    },
    borrarRecibo: function (id) {
      var r = this.recibo(id);
      if (r) {
        // las imagenes viven aparte: hay que soltarlas a mano
        if (r.firmaId) CC.Archivos.borrar(r.firmaId);
        if (r.fotoId) CC.Archivos.borrar(r.fotoId);
      }
      estado.recibos = estado.recibos.filter(function (x) { return x.id !== id; });
      guardar();
    },

    pago: function (id) {
      var p = estado.pagos;
      for (var i = 0; i < p.length; i++) if (p[i].id === id) return p[i];
      return null;
    },

    /* --- convenios de pago en parcialidades --- */
    agregarConvenio: function (c) {
      c.id = nuevoId('cnv');
      estado.meta.folioConvenio = (estado.meta.folioConvenio || 0) + 1;
      c.folio = estado.meta.folioConvenio;
      c.estado = 'activo';
      c.registrado = new Date().toISOString();
      estado.convenios.unshift(c);
      estado.meta.demo = false;
      guardar();
      return c;
    },
    convenio: function (id) {
      var l = estado.convenios || [];
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    actualizarConvenio: function (id, cambios) {
      var c = this.convenio(id);
      if (c) { Object.assign(c, cambios); estado.meta.demo = false; guardar(); }
      return c;
    },

    /* --- avisos de adeudo mandados a cada casa (WhatsApp o correo) --- */
    registrarAvisoAdeudo: function (a) {
      a.id = nuevoId('ava');
      a.fecha = a.fecha || new Date().toISOString();
      estado.avisosAdeudo.unshift(a);
      estado.meta.demo = false;
      guardar();
      return a;
    },

    /* --- caja chica: el efectivo que maneja la administración --- */
    agregarMovCaja: function (m) {
      m.id = nuevoId('caj');
      estado.meta.folioCaja = (estado.meta.folioCaja || 0) + 1;
      m.folio = estado.meta.folioCaja;
      m.registrado = new Date().toISOString();
      estado.cajaChica.push(m);
      estado.meta.demo = false;
      guardar();
      return m;
    },
    movCaja: function (id) {
      var l = estado.cajaChica || [];
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    borrarMovCaja: function (id) {
      var m = this.movCaja(id);
      if (!m) return;
      if (m.firmaId) CC.Archivos.borrar(m.firmaId);
      if (m.fotoId) CC.Archivos.borrar(m.fotoId);
      // la reposición también salió de la cuenta del condominio como gasto
      if (m.gastoId) estado.gastos = estado.gastos.filter(function (g) { return g.id !== m.gastoId; });
      estado.cajaChica = estado.cajaChica.filter(function (x) { return x.id !== id; });
      guardar();
    },

    /* --- reservas de áreas comunes (canchas) --- */
    agregarReserva: function (r) {
      r.id = nuevoId('res');
      r.estado = 'confirmada';
      r.registrado = new Date().toISOString();
      estado.reservas.push(r);
      estado.meta.demo = false;
      guardar();
      return r;
    },
    reserva: function (id) {
      var l = estado.reservas || [];
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    cancelarReserva: function (id, motivo) {
      var r = this.reserva(id);
      if (r) { r.estado = 'cancelada'; r.motivo = motivo || ''; r.cancelada = new Date().toISOString(); guardar(); }
      return r;
    },
    /* --- buzón de quejas y reportes de los vecinos (tickets) --- */
    agregarTicket: function (t) {
      estado.tickets = estado.tickets || [];
      t.id = nuevoId('tk');
      estado.meta.folioTicket = (estado.meta.folioTicket || 0) + 1;
      t.folio = estado.meta.folioTicket;
      t.creado = new Date().toISOString();
      t.estado = t.estado || 'activo';
      t.seguimiento = t.seguimiento || [];
      estado.tickets.push(t);
      estado.meta.demo = false;
      guardar();
      return t;
    },
    /** Cambia el estado o los datos de un reporte; lo que se escriba en `nota` queda en su seguimiento. */
    actualizarTicket: function (id, cambios, nota) {
      var t = this.ticket(id);
      if (!t) return null;
      var antes = t.estado;
      Object.assign(t, cambios || {});
      if (cambios && cambios.estado === 'resuelto' && antes !== 'resuelto') t.resuelto = t.resuelto || CC.per.hoyISO();
      if (cambios && cambios.estado && cambios.estado !== 'resuelto') t.resuelto = null;
      if (nota || (cambios && cambios.estado && cambios.estado !== antes)) {
        t.seguimiento = t.seguimiento || [];
        t.seguimiento.push({ fecha: new Date().toISOString(), estado: t.estado, cambio: cambios && cambios.estado && cambios.estado !== antes ? cambios.estado : '', texto: nota || '' });
      }
      estado.meta.demo = false;
      guardar();
      return t;
    },
    /** Los tickets que ya tenían en CondoVive (no se repiten si se vuelven a traer). */
    ponerTicketsCondoVive: function (lista) {
      estado.tickets = estado.tickets || [];
      var ya = {};
      estado.tickets.forEach(function (t) { if (t.cvId) ya[t.cvId] = t; });
      var n = 0;
      lista.forEach(function (x) {
        if (ya[x.cvId]) { ya[x.cvId].estado = x.estado; return; }
        estado.meta.folioTicket = (estado.meta.folioTicket || 0) + 1;
        estado.tickets.push(Object.assign({ id: nuevoId('tk'), folio: estado.meta.folioTicket, creado: new Date().toISOString(), seguimiento: [], origen: 'condovive' }, x));
        n++;
      });
      guardar();
      return n;
    },
    /* --- registro de visitas en la caseta --- */
    agregarVisita: function (v) {
      v.id = nuevoId('vis');
      v.registrado = new Date().toISOString();
      estado.visitas.push(v);
      estado.meta.demo = false;
      guardar();
      return v;
    },
    actualizarVisita: function (id, cambios) {
      var l = estado.visitas || [];
      for (var i = 0; i < l.length; i++) {
        if (l[i].id === id) { Object.assign(l[i], cambios); break; }
      }
      estado.meta.demo = false;
      guardar();
    },

    guardarAmenidades: function (lista) {
      estado.amenidades = lista;
      estado.meta.demo = false;
      guardar();
    },

    /* --- cuentas: banco y caja chica --- */
    actualizarCuenta: function (id, cambios) {
      var c = buscar(estado.cuentas, id);
      if (c) { cambiarConHistorial(c, cambios); estado.meta.demo = false; guardar(); }
      return c;
    },
    /** Girado o pagado: informativo, el egreso ya cuenta desde que se giró (js/cheques.js). */
    estadoCheque: function (id, cual, fecha) {
      var g = buscar(estado.gastos, id);
      if (!g || g.estado === 'cancelado') return null;
      cambiarConHistorial(g, { chequeEstado: cual, chequeCobrado: cual === 'pagado' ? fecha : '' });
      guardar();
      return g;
    },
    /** Los que se cancelaron cuando un cheque sin cobrar todavía no era egreso (hasta la 1.1.17). */
    chequesCancelados: function () { return estado.cheques || []; },
    /** Los del reporte de cheques en tránsito del sistema anterior; el que ya estaba no se repite. */
    ponerChequesCondoVive: function (lista) {
      var clave = function (f, n, m) { return [f, n || '', Number(m)].join('|'); }, ya = {}, n = 0;
      estado.gastos.forEach(function (g) { if (g.metodo === 'Cheque') ya[clave(g.fecha, g.referencia, g.monto)] = 1; });
      estado.cheques.forEach(function (c) { ya[clave(c.fecha, c.numero, c.monto)] = 1; });
      lista.forEach(function (c) {
        var k = clave(c.fecha, c.numero, c.monto);
        if (ya[k]) return;
        ya[k] = 1; n++;
        chequeAEgreso(estado, c);
      });
      if (n) guardar();
      return n;
    },

    /* --- cambios a los movimientos que vinieron del sistema anterior (js/corregir.js) --- */
    ajustesHistorico: function () { return estado.ajustesHist || []; },
    /** nuevo = null lo elimina. "antes" es el renglón como se ve ahora: si ya se había corregido, trae su ajuste. */
    ajustarHistorico: function (tipo, antes, nuevo, motivo) {
      var a = antes.ajuste ? buscar(estado.ajustesHist, antes.ajuste) : null;
      if (nuevo) { nuevo = Object.assign({}, nuevo); delete nuevo.ajuste; }
      if (a) { a.previos = (a.previos || []).concat([{ nuevo: a.nuevo, motivo: a.motivo, por: a.por, fecha: a.fecha }]); }
      else { a = { id: nuevoId('ajh'), tipo: tipo, clave: claveHist(antes), antes: Object.assign({}, antes) }; estado.ajustesHist.push(a); }
      a.nuevo = nuevo || null; a.motivo = motivo || ''; a.por = quien(); a.fecha = new Date().toISOString();
      guardar();
      return a;
    },
    /** El renglón vuelve a quedar como vino. */
    restaurarHistorico: function (id) {
      var a = buscar(estado.ajustesHist, id);
      if (!a) return null;
      estado.ajustesHist = estado.ajustesHist.filter(function (x) { return x.id !== id; });
      guardar();
      return a;
    },
    agregarTraspaso: function (t) {
      t.id = nuevoId('tra');
      estado.meta.folioTraspaso = (estado.meta.folioTraspaso || 0) + 1;
      t.folio = estado.meta.folioTraspaso;
      t.periodo = String(t.fecha).slice(0, 7);
      t.registrado = new Date().toISOString();
      estado.traspasos.push(t);
      estado.meta.demo = false;
      guardar();
      return t;
    },
    editarTraspaso: function (id, cambios) {
      var t = buscar(estado.traspasos, id);
      if (!t) return null;
      if (cambios.fecha) cambios.periodo = String(cambios.fecha).slice(0, 7);
      if (cambiarConHistorial(t, cambios)) { estado.meta.demo = false; guardar(); }
      return t;
    },
    cancelarTraspaso: function (id, motivo) {
      var t = buscar(estado.traspasos, id);
      if (!t) return;
      cambiarConHistorial(t, { cancelado: true, motivoCancelacion: motivo || '' });
      estado.meta.demo = false;
      guardar();
    },
    agregarIngreso: function (i) {
      i.id = nuevoId('ing');
      estado.meta.folioIngreso = (estado.meta.folioIngreso || 0) + 1;
      i.folio = estado.meta.folioIngreso;
      i.periodo = String(i.fecha).slice(0, 7);
      i.registrado = new Date().toISOString();
      estado.ingresos.push(i);
      estado.meta.demo = false;
      guardar();
      return i;
    },
    editarIngreso: function (id, cambios) {
      var i = buscar(estado.ingresos, id);
      if (!i || i.cancelado) return null;
      if (cambios.fecha) cambios.periodo = String(cambios.fecha).slice(0, 7);
      if (!cambiarConHistorial(i, cambios)) return null;
      estado.meta.demo = false;
      guardar();
      return i;
    },
    cancelarIngreso: function (id, motivo) {
      var i = buscar(estado.ingresos, id);
      if (!i) return;
      cambiarConHistorial(i, { cancelado: true, motivoCancelacion: motivo || '' });
      estado.meta.demo = false;
      guardar();
    },
    agregarArqueo: function (a) {
      a.id = nuevoId('arq');
      a.registrado = new Date().toISOString();
      estado.arqueos.unshift(a);
      estado.meta.demo = false;
      guardar();
      return a;
    },

    /* --- notas en la bitacora de una unidad --- */
    agregarNota: function (n) {
      n.id = nuevoId('not');
      n.fecha = n.fecha || new Date().toISOString().slice(0, 10);
      estado.notas.unshift(n);
      estado.meta.demo = false;
      guardar();
      return n;
    },
    borrarNota: function (id) {
      estado.notas = estado.notas.filter(function (n) { return n.id !== id; });
      guardar();
    },

    /* --- difusiones enviadas a los residentes --- */
    agregarDifusion: function (d) {
      d.id = nuevoId('dif');
      d.enviada = new Date().toISOString();
      estado.difusiones.unshift(d);
      estado.meta.demo = false;
      guardar();
      return d;
    },
    borrarDifusion: function (id) {
      estado.difusiones = estado.difusiones.filter(function (d) { return d.id !== id; });
      guardar();
    },

    /* --- archivos adjuntos (js/adjuntos.js): aquí solo su nombre y de qué son --- */
    adjuntos: function () { return estado.adjuntos || []; },
    agregarAdjuntos: function (l) {
      var f = new Date().toISOString(), por = quien();
      l = l.map(function (a) { return Object.assign({ id: nuevoId('adj'), fecha: f, por: por }, a); });
      estado.adjuntos = l.concat(estado.adjuntos || []);
      guardar();
      return l;
    },
    borrarAdjunto: function (id) {
      var a = buscar(estado.adjuntos || [], id);
      if (!a) return null;
      estado.adjuntos = estado.adjuntos.filter(function (x) { return x.id !== id; });
      guardar();
      return a;
    },
    /** Cómo se reconoce un renglón del histórico aunque cambie su lugar en la lista o se corrija. */
    claveHistorico: function (x) { var a = x.ajuste && buscar(estado.ajustesHist, x.ajuste); return a ? a.clave : claveHist(x); },

    /* --- a quién se le mandó su estado de cuenta o el estado financiero --- */
    enviosEstado: function () { return estado.enviosEC || []; },
    anotarEnvioEstado: function (e) {
      var f = new Date().toISOString();
      var l = [].concat(e).map(function (x) { return Object.assign({ id: nuevoId('env'), fecha: f }, x); });
      estado.enviosEC = l.concat(estado.enviosEC || []);
      guardar();
      return l;
    },
    listaFinanciero: function () { return estado.listaFinanciero || { marcados: [], otros: [] }; },
    guardarListaFinanciero: function (l) { estado.listaFinanciero = l; guardar(); },

    /* --- expediente del condominio --- */
    agregarDocumento: function (d) {
      d.id = nuevoId('doc');
      estado.documentos.unshift(d);
      estado.meta.demo = false;
      guardar();
      return d;
    },
    borrarDocumento: function (id) {
      var lista = estado.documentos || [];
      for (var i = 0; i < lista.length; i++) {
        if (lista[i].id === id && lista[i].fotoId) CC.Archivos.borrar(lista[i].fotoId);
      }
      estado.documentos = lista.filter(function (d) { return d.id !== id; });
      guardar();
    },

    /* --- reglamento interno --- */
    actualizarReglamento: function (cambios) {
      Object.assign(estado.reglamento, cambios);
      estado.meta.demo = false;
      guardar();
    },
    agregarCapitulo: function (nombre) {
      estado.reglamento.capitulos.push({ nombre: nombre, articulos: [] });
      estado.meta.demo = false;
      guardar();
    },
    borrarCapitulo: function (i) {
      estado.reglamento.capitulos.splice(i, 1);
      guardar();
    },
    guardarCapitulo: function (i, nombre, articulos) {
      var cap = estado.reglamento.capitulos[i];
      if (!cap) return;
      cap.nombre = nombre;
      cap.articulos = articulos;
      estado.meta.demo = false;
      guardar();
    },

    actualizarCondominio: function (cambios) {
      Object.assign(estado.condominio, cambios);
      estado.meta.demo = false;
      guardar();
    },
    actualizarCategorias: function (lista) {
      estado.categorias = lista;
      guardar();
    },

    /* --- mantenimiento --- */
    /** Vacia todo y deja la estructura lista para capturar un condominio real. */
    empezarDeCero: function (datosCondominio) {
      estado = migrar(CC.Seed.vacio(datosCondominio));
      driver.escribir(estado);
      emitir();
    },
    /** Mallorca, 14-dic: "Borrar todo" con contraseña (Ajustes). Sin regla de papel: la contraseña es el candado. */
    borrarTodo: function (datosCondominio) {
      var logo = estado && estado.condominio ? estado.condominio.logo : undefined;
      estado = migrar(CC.Seed.vacio(datosCondominio));
      if (logo !== undefined) estado.condominio.logo = logo;   // el logo se queda, como el nombre
      else ponerLogoDelPerfil(estado);
      driver.escribir(estado);
      emitir();
    },
    restaurarEjemplo: function () {
      estado = migrar(CC.Seed.construir());
      driver.escribir(estado);
      emitir();
    },
    exportar: function () { return JSON.stringify(estado, null, 2); },
    importar: function (texto) {
      var datos = JSON.parse(texto);
      if (!datos || datos.version !== 1 || !Array.isArray(datos.unidades)) {
        throw new Error('El archivo no tiene el formato de Cuota Clara.');
      }
      estado = migrar(datos);
      driver.escribir(estado);
      emitir();
    },
    /* --- usuarios, bitácora, cierre de mes y entrega-recepción --- */
    usuarios: function () { return estado.usuarios || []; },
    usuario: function (id) { return buscar(estado.usuarios, id); },
    agregarUsuario: function (u) {
      u.id = u.id || nuevoId('usr');
      u.activo = true;
      u.creado = new Date().toISOString();
      estado.usuarios.push(u);
      estado.meta.demo = false;
      guardar();
      return u;
    },
    /** Cambiar la contraseña, el papel o dar de baja. Un usuario nunca se borra: queda en la bitácora. */
    actualizarUsuario: function (id, cambios) {
      var u = buscar(estado.usuarios, id);
      if (u) { Object.assign(u, cambios); guardar(); }
      return u;
    },
    bitacora: function () { return estado.bitacora || []; },
    /** Una línea en la bitácora sin más cambio (entrar, salir, bajar el acta de entrega). */
    anotar: function (accion, detalle) {
      if (!estado) return;
      estado.bitacora.push({ fecha: new Date().toISOString(), por: quien(), accion: accion, detalle: detalle || '' });
      driver.escribir(estado);
    },

    cierres: function () { return estado.cierres || []; },
    mesCerrado: function (periodo) { return mesCerrado(periodo); },
    /** El cierre vigente de un mes (null si está abierto). */
    cierre: function (periodo) {
      return (estado.cierres || []).filter(function (c) { return c.periodo === periodo && !c.reabierto; })[0] || null;
    },
    cerrarMes: function (periodo, datos) {
      var c = Object.assign({ id: nuevoId('cie'), periodo: periodo, fecha: new Date().toISOString(), por: quien() }, datos || {});
      estado.cierres.push(c);
      estado.meta.demo = false;
      guardar();
      return c;
    },
    reabrirMes: function (periodo, motivo) {
      var c = this.cierre(periodo);
      if (!c) return null;
      c.reabierto = { fecha: new Date().toISOString(), por: quien(), motivo: motivo || '' };
      guardar();
      return c;
    },
    entregas: function () { return estado.entregas || []; },
    agregarEntrega: function (e) {
      e.id = nuevoId('ent');
      e.fecha = e.fecha || new Date().toISOString();
      e.por = quien();
      estado.entregas.push(e);
      estado.meta.demo = false;
      guardar();
      return e;
    },
    /** Los pasos del arranque que ya se hicieron (Primeros pasos). */
    marcarArranque: function (paso, valor) {
      estado.meta.arranque = estado.meta.arranque || {};
      estado.meta.arranque[paso] = valor === undefined ? new Date().toISOString() : valor;
      guardar();
    },
    nuevoId: nuevoId
  };

  envolver(api);
  return api;
})();
