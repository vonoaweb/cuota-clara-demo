/* model.js — reglas del condominio.
 *
 * Aquí vive toda la aritmética: indiviso, cuotas, antigüedad de saldos,
 * recargos, caja y fondo de reserva. Las vistas solo preguntan y pintan;
 * ninguna hace cuentas por su cuenta.
 */
window.CC = window.CC || {};

CC.Model = (function () {

  function suma(lista, campo) {
    var t = 0;
    for (var i = 0; i < lista.length; i++) t += Number(lista[i][campo]) || 0;
    return t;
  }

  /* ---------- Índice por casa ----------
     Con 150 casas y cuatro periodos hay cientos de cargos y pagos. Recorrer
     las listas completas para cada casa se vuelve lento, así que se agrupan
     una sola vez y el índice se tira cuando algo cambia. */
  var _idx = null;

  function indice() {
    if (_idx) return _idx;
    var cargos = {}, pagos = {};

    CC.Store.cargos().forEach(function (c) {
      (cargos[c.unidadId] = cargos[c.unidadId] || []).push(c);
    });
    CC.Store.pagos().forEach(function (p) {
      (pagos[p.unidadId] = pagos[p.unidadId] || []).push(p);
    });

    // El orden importa: los pagos se aplican a los cargos más viejos primero
    Object.keys(cargos).forEach(function (k) {
      cargos[k].sort(function (a, b) {
        if (a.periodo !== b.periodo) return a.periodo < b.periodo ? -1 : 1;
        return a.tipo === 'cuota' ? -1 : 1;
      });
    });
    Object.keys(pagos).forEach(function (k) {
      pagos[k].sort(function (a, b) { return (a.fecha || '') < (b.fecha || '') ? -1 : 1; });
    });

    _idx = { cargos: cargos, pagos: pagos };
    return _idx;
  }

  if (CC.Store && CC.Store.alCambiar) {
    CC.Store.alCambiar(function () { _idx = null; });
  }

  /* ---------- Casas, indiviso y cuota ---------- */

  function totalM2() {
    var u = CC.Store.unidades(), t = 0;
    for (var i = 0; i < u.length; i++) t += Number(u[i].m2) || 0;
    return t;
  }

  /** Porcentaje de indiviso como fraccion (0.0597 = 5.97%). */
  function indiviso(unidad) {
    var t = totalM2();
    if (!t) return 0;
    return (Number(unidad.m2) || 0) / t;
  }

  /** Cuota mensual: la captura manual manda; si no, se prorratea por indiviso. */
  function cuota(unidad) {
    if (unidad.cuotaOverride !== null && unidad.cuotaOverride !== undefined && unidad.cuotaOverride !== '') {
      return Number(unidad.cuotaOverride) || 0;
    }
    return Math.round(indiviso(unidad) * (Number(CC.Store.condominio().presupuestoMensual) || 0));
  }

  /** Suma de las cuotas de todas las casas: el ingreso esperado del mes. */
  function cuotaTotal() {
    return CC.Store.unidades().reduce(function (a, u) { return a + cuota(u); }, 0);
  }

  /** Los egresos que cuentan: los cancelados conservan su folio pero no suman. */
  function gastosVigentes() {
    return CC.Store.gastos().filter(function (g) { return g.estado !== 'cancelado'; });
  }

  /* ---------- Periodos ---------- */

  /** Todos los periodos con movimiento, más el mes en curso, del más nuevo al más viejo. */
  function periodos() {
    var set = {};
    CC.Store.cargos().forEach(function (c) { set[c.periodo] = 1; });
    CC.Store.gastos().forEach(function (g) { set[g.periodo] = 1; });
    CC.Store.pagos().forEach(function (p) { set[p.periodo] = 1; set[CC.per.de(p.fecha)] = 1; });
    // los meses que trajeron de CondoVive, para poder ver su reporte anual
    var h = CC.Store.historial && CC.Store.historial();
    if (h) Object.keys(h.meses || {}).forEach(function (per) { set[per] = 1; });
    set[CC.per.hoy()] = 1;
    return Object.keys(set).sort().reverse();
  }

  /* ---------- Estado de cuenta por unidad ---------- */

  /**
   * Reparto unificado de pagos a cargos de una unidad:
   * - Si un pago trae `pago.aplica = [{ cargoId, monto }]` (Mallorca P1), cada parte abona
   *   exactamente a ese concepto/cargo (lo que sobre queda a favor, sin tocar otros conceptos).
   * - Los pagos viejos sin `aplica` se aplican a lo más viejo primero (FIFO).
   */
  function repartirUnidad(cargosLista, pagosLista, despues) {
    var cargos = (cargosLista || []).slice().sort(ordenCargos);
    var pagos = (pagosLista || []).slice().sort(function (a, b) {
      return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.folio || 0) - (b.folio || 0);
    });
    var mapaCargo = {}, restos = {}, cubierto = {}, fechas = {};
    cargos.forEach(function (c) {
      mapaCargo[c.id] = c;
      restos[c.id] = Number(c.monto) || 0;
      cubierto[c.id] = 0;
    });
    var porPago = {}, aFavorTotal = 0, apartadoTotal = 0;
    pagos.forEach(function (p) {
      var bolsa = Number(p.monto) || 0, lineasP = [], apartado = 0;
      if (Array.isArray(p.aplica) && p.aplica.length) {
        p.aplica.forEach(function (a) {
          if (bolsa <= 0.005 || !a || !a.cargoId) return;
          var c = mapaCargo[a.cargoId];
          // mes adelantado que todavía no toca: ese dinero se aparta, no tapa lo que se debe hoy
          if (!c && despues && despues[a.cargoId] > 0.005) {
            var aparta = Math.min(bolsa, Number(a.monto) > 0 ? Number(a.monto) : bolsa, despues[a.cargoId]);
            apartado = Math.round((apartado + aparta) * 100) / 100;
            bolsa = Math.max(0, Math.round((bolsa - aparta) * 100) / 100);
            return;
          }
          if (!c || !(restos[c.id] > 0.005)) return;
          var pide = Number(a.monto) > 0 ? Number(a.monto) : bolsa;
          var toma = Math.min(bolsa, pide, restos[c.id]);
          if (toma <= 0.005) return;
          restos[c.id] = Math.max(0, Math.round((restos[c.id] - toma) * 100) / 100);
          cubierto[c.id] = Math.round((cubierto[c.id] + toma) * 100) / 100;
          bolsa = Math.max(0, Math.round((bolsa - toma) * 100) / 100);
          lineasP.push({
            cargo: c, concepto: c.concepto, periodo: c.periodo, monto: toma,
            tipo: c.tipo, cargoId: c.id,
            completo: toma >= (Number(c.monto) || 0) - 0.005,
            liquida: restos[c.id] <= 0.005
          });
          if (restos[c.id] <= 0.005 && !fechas[c.id]) fechas[c.id] = p.fecha;
        });
      } else {
        for (var i = 0; i < cargos.length && bolsa > 0.005; i++) {
          var c = cargos[i];
          if (!(restos[c.id] > 0.005)) continue;
          var toma = Math.min(bolsa, restos[c.id]);
          restos[c.id] = Math.max(0, Math.round((restos[c.id] - toma) * 100) / 100);
          cubierto[c.id] = Math.round((cubierto[c.id] + toma) * 100) / 100;
          bolsa = Math.max(0, Math.round((bolsa - toma) * 100) / 100);
          lineasP.push({
            cargo: c, concepto: c.concepto, periodo: c.periodo, monto: toma,
            tipo: c.tipo, cargoId: c.id,
            completo: toma >= (Number(c.monto) || 0) - 0.005,
            liquida: restos[c.id] <= 0.005
          });
          if (restos[c.id] <= 0.005 && !fechas[c.id]) fechas[c.id] = p.fecha;
        }
      }
      porPago[p.id] = { pago: p, lineas: lineasP, aFavor: bolsa, apartado: apartado };
    });
    // Lo que sobró de un pago sin concepto marcado cubre lo más viejo que siga pendiente
    pagos.forEach(function (p) {
      var pp = porPago[p.id];
      for (var i = 0; i < cargos.length && pp.aFavor > 0.005; i++) {
        var c = cargos[i];
        if (!(restos[c.id] > 0.005)) continue;
        var toma = Math.min(pp.aFavor, restos[c.id]);
        restos[c.id] = Math.max(0, Math.round((restos[c.id] - toma) * 100) / 100);
        cubierto[c.id] = Math.round((cubierto[c.id] + toma) * 100) / 100;
        pp.aFavor = Math.max(0, Math.round((pp.aFavor - toma) * 100) / 100);
        var previa = pp.lineas.filter(function (l) { return l.cargoId === c.id; })[0];
        if (previa) {
          previa.monto = Math.round((previa.monto + toma) * 100) / 100;
          previa.completo = previa.monto >= (Number(c.monto) || 0) - 0.005;
          previa.liquida = restos[c.id] <= 0.005;
        } else {
          pp.lineas.push({ cargo: c, concepto: c.concepto, periodo: c.periodo, monto: toma, tipo: c.tipo, cargoId: c.id,
            completo: toma >= (Number(c.monto) || 0) - 0.005, liquida: restos[c.id] <= 0.005 });
        }
        if (restos[c.id] <= 0.005 && !fechas[c.id]) fechas[c.id] = p.fecha;
      }
      pp.aFavor = Math.round((pp.aFavor + pp.apartado) * 100) / 100;
      aFavorTotal = Math.round((aFavorTotal + pp.aFavor) * 100) / 100;
      apartadoTotal = Math.round((apartadoTotal + pp.apartado) * 100) / 100;
    });
    var lineasCargo = cargos.map(function (c) {
      return { cargo: c, cubierto: cubierto[c.id] || 0, pendiente: restos[c.id] || 0 };
    });
    var deuda = Math.round(lineasCargo.reduce(function (a, l) { return a + l.pendiente; }, 0) * 100) / 100;
    // Si debe algo, los meses adelantados no se lo descuentan; si no debe, todo lo adelantado es a favor
    var saldo = deuda > 0.005 ? deuda : (aFavorTotal > 0.005 ? -aFavorTotal : 0);
    return { lineasCargo: lineasCargo, porPago: porPago, fechas: fechas, aFavor: aFavorTotal, apartado: apartadoTotal, saldo: saldo };
  }

  /** Los cargos de una casa posteriores a un mes: { id: monto }. */
  function cargosDespues(lista, tope) {
    var d = {};
    (lista || []).forEach(function (c) { if (c.periodo > tope) d[c.id] = Number(c.monto) || 0; });
    return d;
  }

  /**
   * Aplica los pagos a los cargos: respeta la asignación explícita por concepto (`pago.aplica`)
   * y los pagos anteriores sin asignación siguen cubriendo lo más viejo primero.
   */
  function aplicacion(unidadId, hasta) {
    var tope = hasta || CC.per.hoy();
    var ix = indice();

    // Ya vienen ordenados del índice: solo hay que recortar al periodo.
    // Un pago recibido en este periodo (por fecha) cuenta aquí aunque cubra meses futuros: queda como saldo a favor.
    var cargos = (ix.cargos[unidadId] || []).filter(function (c) { return c.periodo <= tope; });
    var pagos = (ix.pagos[unidadId] || []).filter(function (p) { return CC.per.de(p.fecha) <= tope || p.periodo <= tope; });
    var rep = repartirUnidad(cargos, pagos, cargosDespues(ix.cargos[unidadId], tope));

    return {
      lineas: rep.lineasCargo,
      pagos: pagos,
      cargado: suma(cargos, 'monto'),
      pagado: suma(pagos, 'monto'),
      saldo: rep.saldo,
      aFavor: rep.aFavor,
      apartado: rep.apartado
    };
  }

  /** Resumen de cobranza de una unidad: saldo, antigüedad, recargo y estado. */
  function situacion(unidadId, hasta) {
    var tope = hasta || CC.per.hoy();
    var ap = aplicacion(unidadId, tope);
    var cond = CC.Store.condominio();
    var hoyISO = CC.per.hoyISO();

    var vencidos = ap.lineas.filter(function (l) {
      return l.pendiente > 0.005 && String(l.cargo.fechaVence) <= hoyISO;
    });

    var mesesSet = {};
    vencidos.forEach(function (l) { mesesSet[l.cargo.periodo] = 1; });
    var mesesVencidos = Object.keys(mesesSet).length;
    var masViejo = Object.keys(mesesSet).sort()[0] || null;

    var tasa = cond.recargoModo === 'porcentaje' || !cond.recargoModo ? (Number(cond.tasaMoraMensual) || 0) / 100 : 0;
    var recargo = vencidos.reduce(function (a, l) {
      var meses = Math.max(0, CC.per.dif(l.cargo.periodo, tope));
      return a + l.pendiente * tasa * meses;
    }, 0);

    var montoVencido = vencidos.reduce(function (a, l) { return a + l.pendiente; }, 0);
    var venceMasViejo = vencidos.reduce(function (a, l) {
      return !a || l.cargo.fechaVence < a ? l.cargo.fechaVence : a;
    }, null);
    var todos = indice().pagos[unidadId] || [];
    var ultimo = todos.length ? todos[todos.length - 1] : null;

    var estado = 'corriente';
    if (ap.saldo > 0.005) estado = mesesVencidos >= 2 ? 'moroso' : (mesesVencidos === 1 ? 'vencido' : 'corriente');

    return {
      saldo: ap.saldo,
      aFavor: ap.aFavor,
      apartado: ap.apartado,
      cargado: ap.cargado,
      pagado: ap.pagado,
      vencido: montoVencido,
      mesesVencidos: mesesVencidos,
      desde: masViejo,
      venceMasViejo: venceMasViejo,
      ultimoPago: ultimo,
      recargo: Math.round(recargo * 100) / 100,
      estado: estado,
      lineas: ap.lineas,
      pagos: ap.pagos
    };
  }

  var ETIQUETA_ESTADO = {
    corriente: { texto: 'Al corriente', clase: 'pill--good' },
    vencido: { texto: 'Vencido', clase: 'pill--warn' },
    moroso: { texto: 'Moroso', clase: 'pill--crit' }
  };

  /** Todas las casas con su situación, listas para tabla. */
  function padron(hasta) {
    return CC.Store.unidades().map(function (u) {
      var s = situacion(u.id, hasta);
      return {
        unidad: u,
        cuota: cuota(u),
        indiviso: indiviso(u),
        situacion: s
      };
    }).sort(ordenCasas);
  }

  /** Ordena por calle y luego por número: "Fresnos 2" antes que "Fresnos 10". */
  function ordenCasas(a, b) {
    var ua = a.unidad || a, ub = b.unidad || b;
    var ca = ua.calle || '', cb = ub.calle || '';
    if (ca !== cb) return ca < cb ? -1 : 1;
    var na = Number(ua.numero), nb = Number(ub.numero);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
    return (ua.clave || '') < (ub.clave || '') ? -1 : 1;
  }

  /* ---------- Resumen financiero del periodo ---------- */

  function resumen(periodo) {
    var p = periodo || CC.per.hoy();

    // lo esperado son las cuotas del mes; los recargos se cobran, pero no se presupuestan
    var cargosP = CC.Store.cargos().filter(function (c) { return c.periodo === p && c.tipo !== 'recargo'; });
    var pagosP = CC.Store.pagos().filter(function (x) { return CC.per.de(x.fecha) === p || (!x.fecha && x.periodo === p); });
    var gastosP = gastosVigentes().filter(function (g) { return g.periodo === p; });

    var esperado = suma(cargosP, 'monto');
    var cobrado = suma(pagosP, 'monto');
    var egresos = suma(gastosP, 'monto');
    var egresosPagados = suma(gastosP.filter(function (g) { return g.estado === 'pagado'; }), 'monto');

    var pad = padron(p);
    var morosos = pad.filter(function (r) { return r.situacion.estado !== 'corriente'; });
    var carteraVencida = pad.reduce(function (a, r) { return a + Math.max(0, r.situacion.vencido); }, 0);
    var porCobrarMes = Math.round(pad.reduce(function (a, r) {
      return a + r.situacion.lineas.filter(function (l) { return l.cargo.periodo === p && l.cargo.tipo !== 'recargo'; })
        .reduce(function (b, l) { return b + l.pendiente; }, 0);
    }, 0) * 100) / 100;
    var cubiertoMes = Math.max(0, Math.round((esperado - porCobrarMes) * 100) / 100);

    return {
      periodo: p,
      esperado: esperado,
      cobrado: cobrado,
      porCobrar: porCobrarMes,
      cobranzaPct: esperado > 0 ? cubiertoMes / esperado : 0,
      egresos: egresos,
      egresosPagados: egresosPagados,
      egresosPendientes: egresos - egresosPagados,
      resultado: cobrado - egresosPagados,
      resultadoDevengado: esperado - egresos,
      presupuestoEgresos: CC.Store.categorias().reduce(function (a, c) { return a + (Number(c.presupuesto) || 0); }, 0),
      morosos: morosos.length,
      carteraVencida: carteraVencida,
      unidades: pad.length
    };
  }

  /** Dinero del condominio al cierre del periodo: banco más caja chica. */
  function caja(hasta) {
    var fin = CC.per.vence(hasta || CC.per.hoy(), 31);
    return CC.Store.cuentas().reduce(function (a, c) { return a + saldoCuenta(c.id, fin); }, 0);
  }

  /** Parte del saldo en caja que corresponde al fondo de reserva. */
  function fondoReserva(hasta) {
    var tope = hasta || CC.per.hoy();
    var pct = (Number(CC.Store.condominio().fondoReservaPct) || 0) / 100;
    var cobrado = suma(CC.Store.pagos().filter(function (p) { return p.periodo <= tope; }), 'monto');
    return cobrado * pct;
  }

  /** Egresos del periodo agrupados por categoria, contra su presupuesto. */
  function porCategoria(periodo) {
    var p = periodo || CC.per.hoy();
    var mapa = {};
    CC.Store.categorias().forEach(function (c) {
      mapa[c.nombre] = { categoria: c.nombre, monto: 0, presupuesto: Number(c.presupuesto) || 0, pendiente: 0 };
    });
    gastosVigentes().filter(function (g) { return g.periodo === p; }).forEach(function (g) {
      if (!mapa[g.categoria]) mapa[g.categoria] = { categoria: g.categoria, monto: 0, presupuesto: 0, pendiente: 0 };
      mapa[g.categoria].monto += Number(g.monto) || 0;
      if (g.estado !== 'pagado') mapa[g.categoria].pendiente += Number(g.monto) || 0;
    });
    return Object.keys(mapa).map(function (k) { return mapa[k]; })
      .filter(function (x) { return x.monto > 0 || x.presupuesto > 0; })
      .sort(function (a, b) { return b.monto - a.monto; });
  }

  /** Serie mensual de ingresos y egresos, para la grafica de reportes. */
  function serie(hasta, n) {
    return CC.per.ultimos(hasta || CC.per.hoy(), n || 6).map(function (p) {
      if (esHistorico(p)) {
        var h = resultadosMes(p, null);
        return { periodo: p, ingresos: h.totalIngresos, egresos: h.totalEgresos, esperado: 0, historico: true };
      }
      var r = resumen(p);
      return { periodo: p, ingresos: r.cobrado, egresos: r.egresos, esperado: r.esperado };
    });
  }

  /* ---------- Generacion de cuotas del mes ---------- */

  /** Casas a las que todavía no se les ha generado la cuota del periodo. */
  function faltanCuota(periodo) {
    var conCuota = {};
    CC.Store.cargos().forEach(function (c) {
      if (c.periodo === periodo && c.tipo === 'cuota') conCuota[c.unidadId] = 1;
    });
    return CC.Store.unidades().filter(function (u) { return !conCuota[u.id]; });
  }

  /** Construye (sin guardar) los cargos de cuota faltantes del periodo. */
  function proyectarCuotas(periodo) {
    var cond = CC.Store.condominio();
    var vence = CC.per.vence(periodo, cond.diaVencimiento);
    return faltanCuota(periodo).map(function (u) {
      return {
        unidadId: u.id, periodo: periodo, tipo: 'cuota',
        concepto: 'Cuota de mantenimiento ' + CC.fmt.periodo(periodo),
        monto: cuota(u), fechaVence: vence
      };
    });
  }

  /* ---------- Texto de recordatorio para WhatsApp ---------- */

  function recordatorio(unidadId, periodo) {
    var u = CC.Store.unidad(unidadId);
    var s = situacion(unidadId, periodo);
    var c = CC.Store.condominio();
    var quien = (u.inquilino || u.propietario || '').split(' ')[0];
    var total = s.saldo + s.recargo;

    var l = [];
    l.push('Hola ' + quien + ', le escribimos de la administración de ' + c.nombre + '.');
    l.push('');
    l.push('Estado de cuenta de la casa ' + u.clave + ' al ' + CC.fmt.fecha(CC.per.hoyISO()) + ':');
    l.push('• Saldo pendiente: ' + CC.fmt.money2(s.saldo));
    if (s.mesesVencidos > 0) {
      l.push('• Meses vencidos: ' + s.mesesVencidos + ' (desde ' + CC.fmt.periodo(s.desde) + ')');
    }
    if (s.recargo > 0) {
      l.push('• Recargo por mora (' + c.tasaMoraMensual + '% mensual): ' + CC.fmt.money2(s.recargo));
      l.push('• Total a pagar: ' + CC.fmt.money2(total));
    }
    l.push('');
    if (c.cuenta) {
      l.push('Puede pagar por transferencia a: ' + c.cuenta);
      l.push('Al hacerlo, por favor envíenos el comprobante para aplicarlo el mismo día.');
    }
    l.push('');
    l.push('Gracias, ' + (c.administrador || 'Administración') + '.');
    return l.join('\n');
  }

  /* ---------- Recibo de cada pago ---------- */

  /** Cómo se repartió cada pago de una casa entre sus cargos (respetando concepto marcado). */
  function repartoPagos(unidadId) {
    var ix = indice();
    return repartirUnidad(ix.cargos[unidadId] || [], ix.pagos[unidadId] || []).porPago;
  }

  /** Todo lo que lleva el recibo de un pago: a qué se aplicó y cómo quedó la casa. */
  function datosRecibo(pagoId) {
    var p = CC.Store.pago(pagoId);
    if (!p) return null;
    var ix = indice();
    var rep = repartoPagos(p.unidadId)[p.id] || { lineas: [], aFavor: 0 };
    var tope = p.periodo > CC.per.de(p.fecha) ? p.periodo : CC.per.de(p.fecha);
    var hastaEste = [], lista = ix.pagos[p.unidadId] || [];
    for (var i = 0; i < lista.length; i++) {
      hastaEste.push(lista[i]);
      if (lista[i].id === p.id) break;
    }
    var quedo = repartirUnidad((ix.cargos[p.unidadId] || []).filter(function (c) { return c.periodo <= tope; }), hastaEste,
      cargosDespues(ix.cargos[p.unidadId], tope));
    // un mes adelantado ya pagado no es dinero "a favor": en el recibo solo lo es lo que no se aplicó a nada
    var saldoDespues = quedo.saldo < 0 ? -Math.max(0, Math.round((quedo.aFavor - quedo.apartado) * 100) / 100) : quedo.saldo;
    var cv = p.convenioId ? CC.Store.convenio(p.convenioId) : null;
    return {
      pago: p,
      unidad: CC.Store.unidad(p.unidadId),
      lineas: rep.lineas,
      aFavor: rep.aFavor,
      saldoDespues: saldoDespues || 0,
      convenio: cv ? estadoConvenio(cv) : null
    };
  }

  /* ---------- Convenios de pago en parcialidades ---------- */

  /** Fechas y montos de cada parcialidad. La última absorbe los centavos. */
  function planConvenio(cv) {
    var n = Math.max(1, Number(cv.parcialidades) || 1);
    var monto = Number(cv.monto) || 0, plan = [];
    for (var i = 0; i < n; i++) {
      plan.push({
        n: i + 1,
        fecha: cv.cada === 'quincena' ? CC.per.masDias(cv.primera, 15 * i) : CC.per.masMeses(cv.primera, i),
        monto: i === n - 1 ? Math.round(((Number(cv.adeudo) || 0) - monto * (n - 1)) * 100) / 100 : monto
      });
    }
    return plan;
  }

  /** Cuántas parcialidades van cubiertas con los pagos marcados para el convenio. */
  function estadoConvenio(cv) {
    var plan = planConvenio(cv), hoy = CC.per.hoyISO();
    var pagos = (indice().pagos[cv.unidadId] || []).filter(function (p) { return p.convenioId === cv.id; });
    var pagado = suma(pagos, 'monto'), acum = 0, pagadas = 0, atrasadas = 0, siguiente = null;
    plan.forEach(function (x) {
      acum += x.monto;
      x.cubierta = pagado >= acum - 0.005;
      x.vencida = !x.cubierta && x.fecha < hoy;
      if (x.cubierta) pagadas++;
      else {
        if (!siguiente) siguiente = x;
        if (x.vencida) atrasadas++;
      }
    });
    var estado = cv.estado === 'cancelado' ? 'cancelado'
      : pagadas === plan.length ? 'cumplido' : atrasadas ? 'atrasado' : 'al dia';
    return {
      convenio: cv, plan: plan, pagos: pagos, pagado: pagado,
      pagadas: pagadas, atrasadas: atrasadas, siguiente: siguiente,
      resta: Math.max(0, (Number(cv.adeudo) || 0) - pagado),
      estado: estado
    };
  }

  /** El convenio vigente de una casa (ni cancelado ni cumplido), o null. */
  function convenioDe(unidadId) {
    var lista = CC.Store.convenios();
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].unidadId !== unidadId || lista[i].estado === 'cancelado') continue;
      var e = estadoConvenio(lista[i]);
      if (e.estado !== 'cumplido') return e;
    }
    return null;
  }

  var ETIQUETA_CONVENIO = {
    'al dia': { texto: 'Al día', clase: 'pill--good' },
    atrasado: { texto: 'Atrasado', clase: 'pill--crit' },
    cumplido: { texto: 'Cumplido', clase: 'pill--good' },
    cancelado: { texto: 'Cancelado', clase: 'pill--mute' }
  };

  /* ---------- Adeudos y avisos ---------- */

  /** Casas con algo vencido, de la que dejó de pagar hace más tiempo a la más reciente. */
  function deudores(periodo) {
    return padron(periodo).filter(function (x) { return x.situacion.vencido > 0.005; })
      .sort(function (a, b) {
        var da = a.situacion.venceMasViejo || '', db = b.situacion.venceMasViejo || '';
        if (da !== db) return da < db ? -1 : 1;
        return b.situacion.saldo - a.situacion.saldo;
      });
  }

  function avisosDe(unidadId) {
    return CC.Store.avisosAdeudo().filter(function (a) { return a.unidadId === unidadId; })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
  }

  function ultimoAviso(unidadId) { return avisosDe(unidadId)[0] || null; }

  /**
   * A quién le toca aviso hoy: debe algo vencido desde hace más de los días de
   * gracia, no está al día en un convenio y no se le avisó en los últimos días.
   */
  function porAvisar(periodo) {
    var c = CC.Store.condominio();
    var gracia = Number(c.avisoDiasTras);
    if (isNaN(gracia)) gracia = 3;
    var cada = Number(c.avisoRepetirDias) || 7;
    var hoy = CC.per.hoyISO();
    return deudores(periodo).filter(function (x) {
      var s = x.situacion;
      if (!s.venceMasViejo || CC.per.masDias(s.venceMasViejo, gracia) > hoy) return false;
      var cv = convenioDe(x.unidad.id);
      if (cv && cv.estado === 'al dia') return false;
      var ult = ultimoAviso(x.unidad.id);
      return !ult || CC.per.diasEntre(ult.fecha, hoy) >= cada;
    });
  }

  /** El mensaje de adeudo de una casa, con su saldo real. Sirve para WhatsApp y correo. */
  function avisoAdeudo(unidadId, periodo) {
    var u = CC.Store.unidad(unidadId);
    var s = situacion(unidadId, periodo);
    var c = CC.Store.condominio();
    var cv = convenioDe(unidadId);
    var quien = (u.inquilino || u.propietario || '').split(' ')[0];
    var hoy = CC.per.hoyISO();

    var l = [];
    l.push('Hola ' + quien + ', buen día. Le escribimos de la administración de ' + c.nombre + '.');
    l.push('');
    if (cv && cv.siguiente) {
      l.push('Le recordamos la parcialidad ' + cv.siguiente.n + ' de ' + cv.plan.length +
        ' de su convenio de pago de la casa ' + u.clave + ': ' + CC.fmt.money2(cv.siguiente.monto) +
        ', con fecha del ' + CC.fmt.fecha(cv.siguiente.fecha) + '.');
      l.push('Lleva ' + cv.pagadas + ' de ' + cv.plan.length + ' parcialidades cubiertas.');
    } else {
      l.push('Según nuestros registros, la casa ' + u.clave + ' tiene pendiente:');
      l.push('');
      pendientesPorMes(unidadId, periodo).forEach(function (m) {
        l.push('• ' + CC.fmt.periodo(m.periodo) + ': ' + CC.fmt.money2(m.total) +
          (m.partes.length > 1 ? ' (' + m.partes.map(function (x) {
            return x.etiqueta + ' ' + CC.fmt.money2(x.monto);
          }).join(' + ') + ')' : ''));
      });
      l.push('');
      l.push('Total al ' + CC.fmt.fecha(hoy) + ': ' + CC.fmt.money2(s.saldo));
      if (s.ultimoPago) {
        l.push('Último pago registrado: ' + CC.fmt.fecha(s.ultimoPago.fecha) + ', por ' + CC.fmt.money2(s.ultimoPago.monto));
      }
    }
    l.push('');
    if (c.cuenta) {
      l.push('Puede pagar por transferencia a: ' + c.cuenta);
      l.push('Al pagar, mándenos su comprobante y le enviamos su recibo.');
    }
    if (!cv && s.mesesVencidos >= 2) {
      l.push('Si le ayuda, podemos hacer un convenio para pagarlo en parcialidades.');
    }
    l.push('Si ya pagó, por favor ignore este mensaje y disculpe la molestia.');
    l.push('');
    l.push('Atentamente, ' + (c.administrador || 'la administración') + '.');
    return l.join('\n');
  }

  function asuntoAviso(unidadId) {
    var u = CC.Store.unidad(unidadId);
    return 'Aviso de adeudo · Casa ' + (u ? u.clave : '') + ' · ' + CC.Store.condominio().nombre;
  }

  /* ---------- Caja chica ---------- */

  /** Movimientos en orden, cada uno con el saldo que dejó. */
  function cajaChica() {
    var movs = CC.Store.cajaChica().slice().sort(function (a, b) {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      return (a.folio || 0) - (b.folio || 0);
    });
    var saldo = 0;
    var filas = movs.map(function (m) {
      saldo += (m.tipo === 'egreso' ? -1 : 1) * (Number(m.monto) || 0);
      return { mov: m, saldo: Math.round(saldo * 100) / 100 };
    });
    return {
      filas: filas,
      saldo: Math.round(saldo * 100) / 100,
      fondo: Number(CC.Store.condominio().fondoCajaChica) || 0
    };
  }

  /* ---------- Reservas de áreas comunes ---------- */

  function aMin(hhmm) { var a = String(hhmm || '0:0').split(':'); return Number(a[0]) * 60 + Number(a[1] || 0); }
  function aHora(min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }

  /** Horas en que se puede empezar a jugar: de la apertura a una hora antes del cierre. */
  function horasDe(a) {
    var out = [];
    for (var m = aMin(a.abre || '07:00'); m + 60 <= aMin(a.cierra || '22:00'); m += 60) out.push(aHora(m));
    return out;
  }

  /** Reservas confirmadas de un día (y de un área, si se indica), en orden de hora. */
  function reservasDel(fecha, amenidadId) {
    return CC.Store.reservas().filter(function (r) {
      return r.estado !== 'cancelada' && r.fecha === fecha && (!amenidadId || r.amenidadId === amenidadId);
    }).sort(function (a, b) { return a.hora < b.hora ? -1 : 1; });
  }

  /** La reserva que ocupa esa hora en esa área, o null. */
  function ocupada(amenidadId, fecha, hora) {
    var m = aMin(hora);
    var l = reservasDel(fecha, amenidadId);
    for (var i = 0; i < l.length; i++) {
      var ini = aMin(l[i].hora), fin = ini + 60 * (Number(l[i].horas) || 1);
      if (m >= ini && m < fin) return l[i];
    }
    return null;
  }

  /**
   * Revisa una reserva contra las reglas del área. Devuelve el motivo por el que
   * no se puede, en palabras para el vecino, o null si se puede.
   */
  function validarReserva(r) {
    var a = CC.Store.amenidad(r.amenidadId);
    if (!a) return 'Elige la cancha.';
    var u = CC.Store.unidad(r.unidadId);
    if (!u) return 'Elige la casa.';
    var horas = Number(r.horas) || 1;
    var ini = aMin(r.hora), fin = ini + 60 * horas;
    if (ini < aMin(a.abre || '07:00') || fin > aMin(a.cierra || '22:00')) {
      return a.nombre + ' abre de ' + (a.abre || '07:00') + ' a ' + (a.cierra || '22:00') + '.';
    }
    var hoy = CC.per.hoyISO();
    if (r.fecha < hoy) return 'Esa fecha ya pasó.';
    var dias = Number(a.anticipacionDias) || 7;
    if (CC.per.diasEntre(hoy, r.fecha) > dias) return 'Se aparta con máximo ' + dias + ' días de anticipación.';
    for (var m = ini; m < fin; m += 60) {
      var o = ocupada(a.id, r.fecha, aHora(m));
      if (o && o.id !== r.id) {
        var ou = CC.Store.unidad(o.unidadId);
        return 'A las ' + aHora(m) + ' ya está apartada' + (ou ? ' por ' + ou.clave : '') + '.';
      }
    }
    var max = Number(a.maxHorasDia) || 2;
    var yaTiene = reservasDel(r.fecha).filter(function (x) {
      return x.unidadId === r.unidadId && x.id !== r.id && (CC.Store.amenidad(x.amenidadId) || {}).tipo === a.tipo;
    }).reduce(function (t, x) { return t + (Number(x.horas) || 1); }, 0);
    if (yaTiene + horas > max) {
      return 'La casa ' + u.clave + ' ya tiene ' + yaTiene + (yaTiene === 1 ? ' hora' : ' horas') +
        ' ese día; el máximo es ' + max + '.';
    }
    var bloqueo = Number(a.mesesBloqueo) || 0;
    if (bloqueo) {
      var s = situacion(u.id);
      var cvb = convenioDe(u.id);
      if (s.mesesVencidos >= bloqueo && !(cvb && cvb.estado === 'al dia')) {
        return 'La casa ' + u.clave + ' debe ' + s.mesesVencidos + ' meses (' + CC.fmt.money2(s.saldo) +
          '). El reglamento no deja apartar con ' + bloqueo + ' meses o más de adeudo.';
      }
    }
    return null;
  }

  /** Lo que la casa tiene apartado de hoy en adelante. */
  function proximasReservas(unidadId) {
    var hoy = CC.per.hoyISO();
    return CC.Store.reservas().filter(function (r) {
      return r.estado !== 'cancelada' && r.unidadId === unidadId && r.fecha >= hoy;
    }).sort(function (a, b) { return (a.fecha + a.hora) < (b.fecha + b.hora) ? -1 : 1; });
  }

  /** Mensaje de confirmación para mandarle al vecino. */
  function textoReserva(reservaId) {
    var r = CC.Store.reserva(reservaId);
    if (!r) return '';
    var u = CC.Store.unidad(r.unidadId) || {}, a = CC.Store.amenidad(r.amenidadId) || {};
    var c = CC.Store.condominio();
    var quien = (u.inquilino || u.propietario || '').split(' ')[0];
    var fin = aHora(aMin(r.hora) + 60 * (Number(r.horas) || 1));
    var dia = new Date(r.fecha + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long' });
    return [
      'Hola ' + quien + ', quedó apartada su ' + (a.nombre || 'cancha').toLowerCase() + ':',
      '',
      dia.charAt(0).toUpperCase() + dia.slice(1) + ' ' + CC.fmt.fechaLarga(r.fecha) + ', de ' + r.hora + ' a ' + fin + ' h.',
      'Casa ' + u.clave + '.',
      (Number(a.costo) || Number(a.deposito))
        ? 'Renta: ' + CC.fmt.money2(Number(a.costo) || 0) + (Number(a.deposito) ? ' · depósito en garantía: ' + CC.fmt.money2(a.deposito) + ' (se devuelve si el área queda en orden)' : '')
        : null,
      '',
      'Si no van a poder ir, avísenos para liberarla.',
      'Gracias, ' + (c.administrador || 'la administración') + ', ' + c.nombre + '.'
    ].filter(function (x) { return x !== null; }).join('\n');
  }

  /* ---------- Pagos adelantados y anualidad ---------- */

  /**
   * Hasta qué mes tiene cubiertas sus cuotas una casa, contando las que pagó
   * por adelantado. null si debe algo o no tiene cuotas.
   */
  function pagadoHasta(unidadId) {
    var ap = aplicacion(unidadId, '9999-12');
    var ultimo = null;
    for (var i = 0; i < ap.lineas.length; i++) {
      var l = ap.lineas[i];
      if (l.pendiente > 0.005) break;
      if (l.cargo.tipo === 'cuota') ultimo = l.cargo.periodo;
    }
    var u = CC.Store.unidad(unidadId), c = u ? cuota(u) : 0;
    if (!ultimo) {
      // pago a favor sin cuotas futuras creadas todavía: alcanza para los meses siguientes
      if (!(ap.saldo > 0.005) && c > 0 && ap.aFavor >= c - 0.005) {
        var ini = CC.Store.condominio().inicio || '';
        var base = ini && ini > CC.per.hoy() ? CC.per.suma(ini, -1) : CC.per.hoy();
        return CC.per.suma(base, Math.floor((ap.aFavor + 0.005) / c));
      }
      return null;
    }
    // lo que sobra a favor alcanza para más meses
    if (c > 0 && ap.aFavor >= c - 0.005) ultimo = CC.per.suma(ultimo, Math.floor((ap.aFavor + 0.005) / c));
    return ultimo;
  }

  /**
   * Cuotas de los próximos n meses que la casa todavía no tiene generadas, para
   * pagarlas por adelantado. Nunca genera meses anteriores al inicio de Cuota Clara
   * (salvo si se indica explícitamente `desdePeriodo`).
   */
  function proyectarAdelanto(unidadId, n, gratis, desdePeriodo) {
    var u = CC.Store.unidad(unidadId);
    if (!u || !(n > 0)) return [];
    var cond = CC.Store.condominio();
    var tiene = {};
    (indice().cargos[unidadId] || []).forEach(function (c) { if (c.tipo === 'cuota') tiene[c.periodo] = 1; });
    var inicioCC = cond.inicio || '';
    var p = desdePeriodo || CC.per.hoy();
    if (!desdePeriodo && inicioCC && p < inicioCC) p = inicioCC;
    var lista = [];
    while (lista.length < n) {
      if (!tiene[p]) lista.push(p);
      p = CC.per.suma(p, 1);
    }
    var monto = cuota(u);
    return lista.map(function (per, i) {
      var bonificada = i >= n - (gratis || 0);
      return {
        unidadId: u.id, periodo: per, tipo: 'cuota',
        concepto: 'Cuota de mantenimiento ' + CC.fmt.periodo(per) + (bonificada ? ' — bonificada por pago anual' : ''),
        monto: bonificada ? 0 : monto,
        fechaVence: CC.per.vence(per, cond.diaVencimiento)
      };
    });
  }

  /* ---------- Visitas ---------- */

  function visitasDel(fecha) {
    return CC.Store.visitas().filter(function (v) { return v.fecha === fecha; })
      .sort(function (a, b) { return (a.entrada || a.horaAprox || '99') < (b.entrada || b.horaAprox || '99') ? -1 : 1; });
  }
  function visitasDentro() {
    return CC.Store.visitas().filter(function (v) { return v.estado === 'dentro'; });
  }
  function visitasEsperadas(desde) {
    var hoy = desde || CC.per.hoyISO();
    return CC.Store.visitas().filter(function (v) { return v.estado === 'esperada' && v.fecha >= hoy; })
      .sort(function (a, b) { return (a.fecha + (a.horaAprox || '')) < (b.fecha + (b.horaAprox || '')) ? -1 : 1; });
  }
  function visitasDe(unidadId) {
    return CC.Store.visitas().filter(function (v) { return v.unidadId === unidadId; })
      .sort(function (a, b) { return (a.fecha + (a.entrada || '')) < (b.fecha + (b.entrada || '')) ? 1 : -1; });
  }

  /** Cuota de mantenimiento por tipo de casa, para verla de un vistazo. */
  function cuotasPorTipo() {
    var grupos = {};
    CC.Store.unidades().forEach(function (u) {
      var k = u.prototipo || 'Sin tipo';
      var c = cuota(u);
      if (!grupos[k]) grupos[k] = { tipo: k, m2: u.m2, casas: 0, total: 0, min: c, max: c };
      var g = grupos[k];
      g.casas++;
      g.total += c;
      g.min = Math.min(g.min, c);
      g.max = Math.max(g.max, c);
    });
    return Object.keys(grupos).sort().map(function (k) { return grupos[k]; });
  }


  /* ---------- Recargos por pago tardío ---------- */

  function tramos() {
    return (CC.Store.condominio().recargoTramos || [])
      .map(function (t) { return { dia: Number(t.dia) || 0, monto: Number(t.monto) || 0 }; })
      .filter(function (t) { return t.dia >= 1 && t.monto > 0; })
      .sort(function (a, b) { return a.dia - b.dia; });
  }

  /** La regla de recargos en palabras, para los avisos y el portal del vecino. */
  function textoRecargo() {
    var c = CC.Store.condominio();
    if (c.recargoModo === 'ninguno') return 'no se cobran recargos';
    if (c.recargoModo === 'tramos') {
      var t = tramos();
      if (!t.length) return 'no se cobran recargos';
      return 'si se paga después del día ' + (t[0].dia - 1) + ' hay recargo: ' + t.map(function (x, i) {
        return 'del día ' + x.dia + (t[i + 1] ? ' al ' + (t[i + 1].dia - 1) : ' en adelante') + ', ' + CC.fmt.money(x.monto);
      }).join('; ');
    }
    return 'se genera un recargo de ' + (Number(c.tasaMoraMensual) || 0) + '% mensual sobre el saldo vencido';
  }

  /** Recargo de una cuota según el día en que quedó pagada (o hoy, si sigue pendiente). */
  function recargoPara(cuota, fechaCubierta) {
    var t = tramos();
    if (!t.length) return 0;
    var ref = fechaCubierta || CC.per.hoyISO();
    var perRef = CC.per.de(ref);
    if (perRef < cuota.periodo) return 0;                 // la pagó antes de su mes
    var dia = perRef > cuota.periodo ? 99 : Number(ref.slice(8, 10));
    var monto = 0;
    t.forEach(function (x) { if (dia >= x.dia) monto = x.monto; });
    return monto;
  }

  function ordenCargos(a, b) {
    if (a.periodo !== b.periodo) return a.periodo < b.periodo ? -1 : 1;
    if (a.tipo === 'cuota' && b.tipo !== 'cuota') return -1;
    if (b.tipo === 'cuota' && a.tipo !== 'cuota') return 1;
    return 0;
  }

  /**
   * Fecha en que quedó pagado cada cargo de una casa (los pagos cubren lo más
   * viejo primero). Lo que sigue pendiente no aparece.
   */
  function coberturas(unidadId, cargosLista, pagosLista) {
    var cargos = cargosLista || indice().cargos[unidadId] || [];
    var pagos = pagosLista || indice().pagos[unidadId] || [];
    return repartirUnidad(cargos, pagos).fechas;
  }

  /** Cuándo se creó un registro, por su id (lleva la hora en base 36), o 0 si no se sabe. */
  function creadoEn(id) {
    var m = /_([0-9a-z]{8})[0-9a-z]{5}$/.exec(String(id || ''));
    return m ? parseInt(m[1], 36) : 0;
  }

  /**
   * Un convenio que se está cumpliendo parte la cuenta de la casa en dos: lo que
   * ya se debía al firmarlo se paga con las parcialidades (y mientras se cumpla
   * ya no le crecen recargos), y las cuotas nuevas con los demás pagos. Si no, el
   * pago de la cuota del mes se iría a lo viejo y la cuota quedaría "pagada
   * tarde", con recargo, y el convenio dice que no.
   * Regresa qué cargos son de antes y los pagos que van a lo nuevo.
   */
  function partirPorConvenio(cv, lista, pagos) {
    var perCv = CC.per.de(cv.fecha), tCv = Date.parse(cv.registrado) || 0;
    var deAntes = {};
    lista.forEach(function (c) { if (c.periodo <= perCv && !(tCv && creadoEn(c.id) > tCv)) deAntes[c.id] = 1; });
    var registradoAntes = function (p) {
      return tCv && p.registrado ? Date.parse(p.registrado) < tCv : p.fecha < cv.fecha;
    };
    return {
      deAntes: deAntes,
      pagosNuevos: (pagos || []).filter(function (p) { return p.convenioId !== cv.id && !registradoAntes(p); })
    };
  }

  /**
   * Los recargos que faltan o que cambiaron. Uno por cuota, nunca dos: así no
   * pasa lo de cargar el mismo recargo dos veces. Si una persona lo corrigió o
   * lo condonó, el sistema ya no lo toca.
   */
  function recargosPendientes() {
    var crear = [], actualizar = [];
    if (CC.Store.condominio().recargoModo !== 'tramos' || !tramos().length) {
      return { crear: crear, actualizar: actualizar };
    }
    var hoyP = CC.per.hoy();
    var ix = indice();
    CC.Store.unidades().forEach(function (u) {
      var lista = (ix.cargos[u.id] || []).slice();
      var deCuota = {};
      lista.forEach(function (c) { if (c.tipo === 'recargo' && c.de) deCuota[c.de] = c; });
      var cv = convenioDe(u.id);
      var parte = cv && cv.estado === 'al dia' ? partirPorConvenio(cv.convenio, lista, ix.pagos[u.id]) : null;
      lista.filter(function (c) { return c.tipo === 'cuota' && Number(c.monto) > 0 && c.periodo <= hoyP; })
        .sort(ordenCargos)
        .forEach(function (cu) {
          var ex = deCuota[cu.id];
          if (ex && (ex.condonado || ex.manual)) return;
          if (cu.origen === 'condovive') return;            // sus recargos ya vienen de CondoVive
          if (parte && parte.deAntes[cu.id]) return;     // es de antes del convenio: mientras se cumpla, no se mueve
          // el recargo de un mes mueve la fecha en que se cubren los siguientes
          var cubierta = parte
            ? coberturas(u.id, lista.filter(function (c) { return !parte.deAntes[c.id]; }), parte.pagosNuevos)[cu.id]
            : coberturas(u.id, lista)[cu.id];
          var monto = recargoPara(cu, cubierta || null);
          if (ex) {
            if (Math.abs((Number(ex.monto) || 0) - monto) > 0.005) {
              actualizar.push({ id: ex.id, monto: monto });
              lista[lista.indexOf(ex)] = Object.assign({}, ex, { monto: monto });
            }
          } else if (monto > 0) {
            var n = {
              id: CC.Store.nuevoId('rcg'), unidadId: u.id, periodo: cu.periodo, tipo: 'recargo',
              de: cu.id, auto: true, concepto: 'Recargo por pago tardío ' + CC.fmt.periodo(cu.periodo),
              monto: monto, fechaVence: cu.fechaVence
            };
            crear.push(n);
            lista.push(n);
          }
        });
    });
    return { crear: crear, actualizar: actualizar };
  }

  var aplicando = false;
  /** Pone al día los recargos. Se llama al abrir y cada vez que cambian los datos. */
  function aplicarRecargos() {
    if (aplicando) return 0;
    aplicando = true;
    try {
      var r = recargosPendientes();
      return CC.Store.sincronizarRecargos(r.crear, r.actualizar);
    } finally { aplicando = false; }
  }

  /** Lo que debe una casa, mes por mes: la cuota, su recargo y lo demás. */
  function pendientesPorMes(unidadId, hasta) {
    var s = situacion(unidadId, hasta);
    var meses = {};
    s.lineas.forEach(function (l) {
      if (l.pendiente <= 0.005) return;
      var p = l.cargo.periodo;
      if (!meses[p]) meses[p] = { periodo: p, total: 0, partes: [], cargos: [] };
      var t = l.cargo.tipo;
      meses[p].partes.push({
        cargoId: l.cargo.id,
        etiqueta: t === 'cuota' ? 'cuota' : t === 'recargo' ? 'recargo' : t === 'extraordinaria' ? 'extraordinaria'
          : t === 'multa' ? 'multa' : t === 'casaclub' ? 'casa club' : t === 'inicial' ? 'saldo anterior' : 'otro cargo',
        monto: l.pendiente, concepto: l.cargo.concepto, tipo: t
      });
      meses[p].cargos.push(l.cargo.id);
      meses[p].total += l.pendiente;
    });
    return Object.keys(meses).sort().map(function (p) { return meses[p]; });
  }

  /* ---------- Banco y caja chica ---------- */

  function folio4(n) { return String(n || 0).padStart(4, '0'); }
  function nombreCuenta(id) { var c = CC.Store.cuenta(id); return c ? c.nombre : id; }

  /**
   * Todo lo que entró y salió de una cuenta, en orden, con el saldo que fue
   * dejando. Es lo que se compara contra el estado de cuenta del banco.
   */
  function movimientosCuenta(cuentaId) {
    var movs = [];
    var claves = {}, refs = {};
    var usrPorId = {};
    CC.Store.unidades().forEach(function (u) { claves[u.id] = u.clave; refs[u.id] = u.referencia || ''; usrPorId[u.id] = u.propietario || u.inquilino || ''; });

    var repPorUnidad = {};
    CC.Store.pagos().forEach(function (p) {
      if ((p.cuenta || 'banco') !== cuentaId) return;
      if (p.enCondoVive) return;     // adelanto cobrado en CondoVive: ya está en el saldo con que empezaron
      if (!repPorUnidad[p.unidadId]) repPorUnidad[p.unidadId] = repartoPagos(p.unidadId);
      var rep = repPorUnidad[p.unidadId][p.id];
      var det = rep && rep.lineas.length
        ? rep.lineas.map(function (l) { return l.concepto; }).slice(0, 2).join(', ') + (rep.lineas.length > 2 ? '…' : '')
        : (p.nota || 'Saldo a favor / Pago adelantado');
      var usr = usrPorId[p.unidadId] || '';
      movs.push({
        fecha: p.fecha, tipo: 'cuota', id: p.id, folio: 'P-' + folio4(p.folio),
        concepto: 'Casa ' + (claves[p.unidadId] || '—') + (usr ? ' · ' + usr : '') + (det ? ' — ' + det : ''),
        categoria: p.metodo || '',
        referencia: p.referencia || '', entra: Number(p.monto) || 0, sale: 0,
        // lo que el banco suele escribir en su concepto, para reconocer el pago
        claves: [p.referencia, refs[p.unidadId], 'casa ' + (claves[p.unidadId] || '')]
      });
    });
    CC.Store.ingresos().forEach(function (i) {
      if (i.cancelado || i.cuenta !== cuentaId) return;
      movs.push({
        fecha: i.fecha, tipo: 'ingreso', id: i.id, folio: 'I-' + folio4(i.folio),
        concepto: i.concepto + (i.nombre ? ' · ' + i.nombre : ''), referencia: i.referencia || '',
        entra: Number(i.monto) || 0, sale: 0
      });
    });
    gastosVigentes().forEach(function (g) {
      if (g.estado !== 'pagado' || (g.cuenta || 'banco') !== cuentaId) return;
      movs.push({
        fecha: g.fechaPago || g.fecha, tipo: 'egreso', id: g.id, folio: 'E-' + folio4(g.folioE),
        concepto: g.concepto + (g.proveedor ? ' · ' + g.proveedor : ''), categoria: g.categoria,
        referencia: g.referencia || g.folio || '', entra: 0, sale: Number(g.monto) || 0,
        claves: [g.referencia, g.folio]
      });
    });
    CC.Store.traspasos().forEach(function (t) {
      if (t.cancelado) return;
      if (t.de === cuentaId) {
        movs.push({
          fecha: t.fecha, tipo: 'traspaso', id: t.id, folio: 'T-' + folio4(t.folio),
          concepto: 'Traspaso a ' + nombreCuenta(t.a), referencia: t.referencia || '', entra: 0, sale: Number(t.monto) || 0
        });
      }
      if (t.a === cuentaId) {
        movs.push({
          fecha: t.fecha, tipo: 'traspaso', id: t.id, folio: 'T-' + folio4(t.folio),
          concepto: 'Traspaso de ' + nombreCuenta(t.de), referencia: t.referencia || '', entra: Number(t.monto) || 0, sale: 0
        });
      }
    });

    // Por fecha; el mismo día, primero lo que entra
    movs.sort(function (a, b) {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      return (a.sale > 0 ? 1 : 0) - (b.sale > 0 ? 1 : 0);
    });
    var c = CC.Store.cuenta(cuentaId);
    var saldo = c ? Number(c.saldoInicial) || 0 : 0;
    movs.forEach(function (m) {
      saldo += m.entra - m.sale;
      m.saldo = Math.round(saldo * 100) / 100;
    });
    return movs;
  }

  /** Lo que debe haber en la cuenta a una fecha (o hoy). */
  function saldoCuenta(cuentaId, hastaFecha) {
    var c = CC.Store.cuenta(cuentaId);
    var s = c ? Number(c.saldoInicial) || 0 : 0;
    movimientosCuenta(cuentaId).forEach(function (m) {
      if (!hastaFecha || m.fecha <= hastaFecha) s += m.entra - m.sale;
    });
    return Math.round(s * 100) / 100;
  }

  /** El mes de una cuenta como en el estado de cuenta del banco: saldo inicial, movimientos y saldo final. */
  function estadoCuentaBanco(cuentaId, periodo) {
    var c = CC.Store.cuenta(cuentaId);
    var inicial = c ? Number(c.saldoInicial) || 0 : 0;
    var filas = [];
    movimientosCuenta(cuentaId).forEach(function (m) {
      var p = m.fecha.slice(0, 7);
      if (p < periodo) inicial = m.saldo;
      else if (p === periodo) filas.push(m);
    });
    var entradas = suma(filas, 'entra'), salidas = suma(filas, 'sale');
    return {
      inicial: inicial, filas: filas, entradas: entradas, salidas: salidas,
      final: Math.round((inicial + entradas - salidas) * 100) / 100
    };
  }


  /* ---------- Reportes como los de CondoVive (Mallorca, 13-nov-2026) ----------
     "Que me acumule cuánto fueron de TAG, de recargos, de mantenimiento"; "ver bancos y
     efectivo por separado"; "desglose por concepto"; "mensual y acumulado". */

  var NOMBRE_CONCEPTO = {
    cuota: 'Mantenimiento', recargo: 'Recargos', extraordinaria: 'Cuota extraordinaria', inicial: 'Adeudo anterior',
    casaclub: 'Renta de casa club', terraza: 'Renta de terraza', limpiezaterraza: 'Limpieza de terraza',
    pasto: 'Corte de pasto', tag: 'TAG', multa: 'Multas', areas: 'Áreas comunes'
  };
  /** Cómo se llama en los reportes lo que se cobró con un cargo. */
  function conceptoDe(c) {
    return NOMBRE_CONCEPTO[c.tipo] || c.concepto || 'Otros cargos';
  }

  /**
   * A qué se fue cada pago: se aplica a lo más viejo primero (como el saldo de la casa) y
   * cada parte queda con su concepto. Lo que sobra es pago adelantado.
   */
  function aplicacionDePagos() {
    var ix = indice(), lineas = [];
    var claves = {};
    CC.Store.unidades().forEach(function (u) { claves[u.id] = u.clave; });
    CC.Store.unidades().forEach(function (u) {
      var cargos = (ix.cargos[u.id] || []).filter(function (c) { return Number(c.monto) > 0; });
      var pagos = ix.pagos[u.id] || [];
      var rep = repartirUnidad(cargos, pagos);
      pagos.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.folio || 0) - (b.folio || 0); })
        .forEach(function (p) {
          var rp = rep.porPago[p.id];
          if (!rp) return;
          rp.lineas.forEach(function (l) {
            lineas.push({ pago: p, casa: claves[u.id], concepto: conceptoDe(l.cargo), periodoCargo: l.cargo.periodo, monto: l.monto, cargoId: l.cargo.id });
          });
          if (rp.aFavor > 0.005) {
            lineas.push({ pago: p, casa: claves[u.id], concepto: 'Pagos adelantados', periodoCargo: null, monto: rp.aFavor });
          }
        });
    });
    return lineas;
  }

  /**
   * Los recargos de desde..hasta ('AAAA-MM'), casa por casa (Mallorca, dic-2026: "ver los
   * recargos y ponerlo de cada quien"). De cada uno: monto, cuánto ya se pagó (con la misma
   * aplicación de pagos que los reportes), si lo puso el sistema o una persona, y si se condonó.
   */
  function recargosDetalle(desde, hasta) {
    var pagado = {};
    aplicacionDePagos().forEach(function (l) { if (l.cargoId) pagado[l.cargoId] = (pagado[l.cargoId] || 0) + l.monto; });
    var porCasa = {};
    CC.Store.cargos().forEach(function (c) {
      if (c.tipo !== 'recargo' || !c.periodo || c.periodo < desde || c.periodo > hasta) return;
      var monto = Number(c.monto) || 0;
      if (monto <= 0.005 && !c.condonado) return;
      var p = Math.min(monto, Math.round((pagado[c.id] || 0) * 100) / 100);
      var r = porCasa[c.unidadId] || (porCasa[c.unidadId] = { unidadId: c.unidadId, lista: [], total: 0, pagado: 0, pendiente: 0, condonados: 0 });
      r.lista.push({ cargo: c, monto: monto, pagado: p, pendiente: Math.max(0, monto - p), condonado: !!c.condonado, auto: !!c.auto && !c.manual });
      r.total += monto; r.pagado += p; r.pendiente += Math.max(0, monto - p);
      if (c.condonado) r.condonados++;
    });
    Object.keys(porCasa).forEach(function (k) {
      porCasa[k].lista.sort(function (a, b) { return a.cargo.periodo < b.cargo.periodo ? -1 : 1; });
    });
    return porCasa;
  }

  function enRango(fecha, desde, hasta) {
    var per = String(fecha || '').slice(0, 7);
    return per >= desde && per <= hasta;
  }

  /**
   * El estado de resultados de un periodo (desde..hasta, 'AAAA-MM') y de una cuenta
   * ('banco', 'caja' o null para todas): ingresos por concepto, egresos por grupo y
   * categoría (con cada movimiento para el desglose), resumen financiero y bancario.
   */
  function estadoResultados(desde, hasta, cuentaId) {
    var ok = function (cta) { return !cuentaId || (cta || 'banco') === cuentaId; };
    var usrPorId = {}, clavePorId = {};
    CC.Store.unidades().forEach(function (u) { usrPorId[u.id] = u.propietario || u.inquilino || ''; clavePorId[u.id] = u.clave; });
    var ing = {}, totalIng = 0;
    function sumaIng(concepto, mov) {
      var f = ing[concepto] || (ing[concepto] = { concepto: concepto, total: 0, movs: [] });
      f.total += mov.monto; f.movs.push(mov); totalIng += mov.monto;
    }
    // Pagos adelantados (cargos futuros > hasta o saldo a favor): se juntan en 1 solo renglón por pago en el mes en que entró el dinero
    var adelPorPago = {};
    aplicacionDePagos().forEach(function (l) {
      if (!enRango(l.pago.fecha, desde, hasta) || !ok(l.pago.cuenta) || l.pago.enCondoVive) return;
      var usr = usrPorId[l.pago.unidadId] || '';
      var esAdel = !l.periodoCargo || l.periodoCargo > hasta;
      if (esAdel) {
        var pid = l.pago.id;
        if (!adelPorPago[pid]) {
          adelPorPago[pid] = {
            fecha: l.pago.fecha, folio: 'P-' + folio4(l.pago.folio), casa: l.casa, usuario: usr,
            quien: 'Casa ' + l.casa + (usr ? ' · ' + usr : ''),
            detalle: l.pago.nota || 'Saldo a favor / pago adelantado', forma: l.pago.metodo || '', cuenta: l.pago.cuenta || 'banco', monto: 0
          };
        }
        adelPorPago[pid].monto = Math.round((adelPorPago[pid].monto + l.monto) * 100) / 100;
        return;
      }
      sumaIng(l.concepto, { fecha: l.pago.fecha, folio: 'P-' + folio4(l.pago.folio), casa: l.casa, usuario: usr,
        quien: 'Casa ' + l.casa + (usr ? ' · ' + usr : ''),
        detalle: CC.fmt.periodo(l.periodoCargo), forma: l.pago.metodo || '', cuenta: l.pago.cuenta || 'banco', monto: l.monto });
    });
    Object.keys(adelPorPago).forEach(function (pid) { sumaIng('Pagos adelantados', adelPorPago[pid]); });
    CC.Store.ingresos().forEach(function (i) {
      if (i.cancelado || !enRango(i.fecha, desde, hasta) || !ok(i.cuenta)) return;
      var cl = i.unidadId ? (clavePorId[i.unidadId] || '') : '';
      var usr = i.nombre || (i.unidadId ? (usrPorId[i.unidadId] || '') : '');
      sumaIng(i.concepto || 'Otros ingresos', { fecha: i.fecha, folio: 'I-' + folio4(i.folio), casa: cl, usuario: usr,
        quien: cl ? 'Casa ' + cl + (usr ? ' · ' + usr : '') : usr, detalle: '',
        forma: i.metodo || '', cuenta: i.cuenta || 'banco', monto: Number(i.monto) || 0 });
    });

    var grupos = { fijo: {}, variable: {}, otro: {} }, totales = { fijo: 0, variable: 0, otro: 0 }, totalEgr = 0;
    var grupoDe = {};
    CC.Store.categorias().forEach(function (c) { grupoDe[c.nombre] = c.grupo || 'variable'; });
    gastosVigentes().forEach(function (g) {
      var f = g.fechaPago || g.fecha;
      if (g.estado !== 'pagado' || !enRango(f, desde, hasta) || !ok(g.cuenta)) return;
      var gr = grupos[grupoDe[g.categoria]] ? grupoDe[g.categoria] : 'otro';
      var c = grupos[gr][g.categoria] || (grupos[gr][g.categoria] = { concepto: g.categoria, total: 0, movs: [] });
      var m = Number(g.monto) || 0;
      c.total += m; totales[gr] += m; totalEgr += m;
      c.movs.push({ fecha: f, folio: 'E-' + folio4(g.folioE), quien: g.proveedor || '', detalle: g.concepto, forma: g.metodo || '',
        cuenta: g.cuenta || 'banco', monto: m });
    });
    var ordenar = function (o) {
      return Object.keys(o).map(function (k) { o[k].movs.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }); return o[k]; })
        .sort(function (a, b) { return b.total - a.total; });
    };

    // Bancos: cada cuenta (o la escogida), del primer al último mes
    var cuentas = CC.Store.cuentas().filter(function (c) { return ok(c.id); }).map(function (c) {
      var ini = estadoCuentaBanco(c.id, desde).inicial, fin = estadoCuentaBanco(c.id, hasta).final, ent = 0, sal = 0;
      for (var per = desde; per <= hasta; per = CC.per.suma(per, 1)) {
        var e = estadoCuentaBanco(c.id, per); ent += e.entradas; sal += e.salidas;
      }
      return { id: c.id, nombre: c.nombre, inicial: ini, entradas: ent, salidas: sal, flujo: ent - sal, final: fin };
    });
    var saldoInicial = cuentas.reduce(function (a, c) { return a + c.inicial; }, 0);
    var saldoFinal = cuentas.reduce(function (a, c) { return a + c.final; }, 0);

    return {
      desde: desde, hasta: hasta, cuenta: cuentaId || null,
      ingresos: ordenar(ing), totalIngresos: totalIng,
      fijos: ordenar(grupos.fijo), variables: ordenar(grupos.variable), otros: ordenar(grupos.otro),
      totalFijos: totales.fijo, totalVariables: totales.variable, totalOtros: totales.otro, totalEgresos: totalEgr,
      financiero: { inicial: saldoInicial, ingresos: totalIng, egresos: totalEgr, flujo: totalIng - totalEgr, final: saldoFinal,
        traspasos: Math.round((saldoFinal - saldoInicial - (totalIng - totalEgr)) * 100) / 100 },
      bancos: cuentas
    };
  }

  /* ---------- Estado de resultados completo: CondoVive + Cuota Clara (Mallorca, 21-dic-2026) ----------
   * Fernando: "no se muestra bien": el reporte mensual de diciembre 2026 salía en $0 porque solo veía lo
   * capturado aquí. Los meses de antes de empezar (condominio.inicio) salen del estado de resultados de
   * CondoVive tal cual (mismos conceptos y mismos totales); el desglose de cada concepto sale de sus
   * listas de ingresos y egresos. Desde el mes de inicio, de lo capturado aquí. CondoVive no separa banco
   * y caja en su estado de resultados: en esos meses el filtro de cuenta no aplica (se avisa).
   */
  function mesDeHistorial(per) {
    var h = CC.Store.historial && CC.Store.historial();
    var m = h && h.meses && h.meses[per];
    if (!m) return null;
    var inicio = CC.Store.condominio().inicio;
    return inicio && per >= inicio ? null : m;
  }
  /** ¿Es un mes de antes de empezar a usar el programa, con su estado de resultados guardado? */
  function esHistorico(per) { return !!mesDeHistorial(per); }

  /**
   * Un mes histórico con la misma forma que estadoResultados. Con cuentaId, solo lo de esa cuenta: sale de
   * sus movimientos (el estado de resultados anterior viene con banco y caja juntos). Si no hay
   * movimientos con qué separarlo, da el total y lo dice en "juntas".
   */
  function resultadosMesCV(per, m, cuentaId) {
    var mv = movsHist(), juntas = !!cuentaId && !mv;
    if (juntas) cuentaId = null;
    var usrPorClave = {}, porConcepto = {}, porCategoria = {};
    CC.Store.unidades().forEach(function (u) { usrPorClave[String(u.clave)] = u.propietario || u.inquilino || ''; });
    var toca = function (x) { return String(x.fecha).slice(0, 7) === per && (!cuentaId || (x.cuenta || 'banco') === cuentaId); };
    var pon = function (mapa, nombre, mov) {
      var k = String(nombre).toLowerCase(), f = mapa[k] || (mapa[k] = { concepto: nombre, total: 0, movs: [] });
      f.total = Math.round((f.total + mov.monto) * 100) / 100; f.movs.push(mov);
    };
    ((mv && mv.ingresos) || []).filter(toca).forEach(function (x) {
      var usr = usrPorClave[String(x.casa)] || '';
      // un pago puede traer mantenimiento y recargos: a cada concepto, lo suyo
      desglosarIngreso(x.concepto, x.monto).forEach(function (k) {
        pon(porConcepto, k.concepto, { fecha: x.fecha, folio: x.folio, casa: x.casa, usuario: usr, quien: 'Casa ' + x.casa + (usr ? ' · ' + usr : ''),
          detalle: x.concepto, forma: x.forma, cuenta: x.cuenta || 'banco', monto: k.monto });
      });
    });
    ((mv && mv.egresos) || []).filter(toca).forEach(function (x) {
      pon(porCategoria, x.categoria || 'Otros gastos', { fecha: x.fecha, folio: x.folio, quien: x.proveedor, detalle: x.concepto, forma: x.forma,
        cuenta: x.cuenta || 'banco', monto: Number(x.monto) || 0 });
    });
    var orden = function (l) { return l.sort(function (a, b) { return b.total - a.total; }); };
    var valores = function (o) { return Object.keys(o).map(function (k) { return o[k]; }); };
    function lista(o, movs) {
      return Object.keys(o || {}).filter(function (k) { return Math.abs(o[k]) > 0.005; }).map(function (k) {
        var f = movs[k.toLowerCase()];
        return { concepto: k, total: o[k], movs: f ? f.movs : [] };
      });
    }
    var ing, fij, vari, otr;
    if (cuentaId) {
      var grupo = {};
      CC.Store.categorias().forEach(function (c) { grupo[String(c.nombre).toLowerCase()] = c.grupo || 'variable'; });
      [['fijos', 'fijo'], ['variables', 'variable'], ['otros', 'otro']].forEach(function (g) {
        Object.keys(m[g[0]] || {}).forEach(function (k) { grupo[k.toLowerCase()] = g[1]; });
      });
      var de = function (g) {
        return orden(valores(porCategoria).filter(function (f) {
          var x = grupo[f.concepto.toLowerCase()]; return (x === 'fijo' || x === 'variable' ? x : 'otro') === g;
        }));
      };
      ing = orden(valores(porConcepto)); fij = de('fijo'); vari = de('variable'); otr = de('otro');
    } else {
      ing = lista(m.ingresos, porConcepto); fij = lista(m.fijos, porCategoria); vari = lista(m.variables, porCategoria); otr = lista(m.otros, porCategoria);
    }
    var sum = function (l) { return Math.round(l.reduce(function (a, x) { return a + x.total; }, 0) * 100) / 100; };
    var ti = sum(ing), tf = sum(fij), tv = sum(vari), to = sum(otr), te = tf + tv + to, ini, fin, tras = 0;
    if (cuentaId) {
      var rc = resumenCuentaMes(cuentaId, per, true);
      ini = rc.inicial; fin = rc.final; tras = Math.round((rc.totalTraspasosEntran - rc.totalTraspasosSalen) * 100) / 100;
    } else {
      ini = Number(m.inicial) || 0; fin = m.final === null || m.final === undefined ? ini + ti - te : Number(m.final);
    }
    return { desde: per, hasta: per, ingresos: ing, fijos: fij, variables: vari, otros: otr, totalIngresos: ti,
      totalFijos: tf, totalVariables: tv, totalOtros: to, totalEgresos: te,
      financiero: { inicial: ini, ingresos: ti, egresos: te, flujo: ti - te, final: fin, traspasos: tras }, bancos: [], condovive: true, juntas: juntas };
  }
  /** Un mes: del histórico si es de antes de empezar, si no de lo capturado aquí. */
  function resultadosMes(per, cuentaId) {
    var m = mesDeHistorial(per);
    return m ? resultadosMesHist(per, m, cuentaId) : estadoResultados(per, per, cuentaId);
  }
  function resultadosMesHist(per, m, cuentaId) {
    var r = resultadosMesCV(per, m, cuentaId);
    return conPropios(r, per, r.juntas ? null : cuentaId);
  }
  /** Lo capturado aquí con fecha anterior a ese mes (sin el saldo con que se empezó). */
  function propiosAntes(per, cuentaId) {
    return Math.round(CC.Store.cuentas().filter(function (c) { return !cuentaId || c.id === cuentaId; }).reduce(function (a, c) {
      return a + estadoCuentaBanco(c.id, per).inicial - (Number(c.saldoInicial) || 0);
    }, 0) * 100) / 100;
  }
  /**
   * A un mes histórico se le suma lo que capturaron aquí con fecha de ese mes. Sin esto, un ingreso con fecha de
   * diciembre salía en Ingresos y egresos pero no en los reportes, y enero no empezaba con el cierre de diciembre.
   */
  function conPropios(r, per, cuentaId) {
    var p = estadoResultados(per, per, cuentaId || null), antes = propiosAntes(per, cuentaId), r2 = function (n) { return Math.round(n * 100) / 100; };
    var cambio = r2(p.financiero.final - p.financiero.inicial);
    if (!p.totalIngresos && !p.totalEgresos && Math.abs(antes) < 0.005 && Math.abs(cambio) < 0.005) return r;
    var o = Object.assign({}, r), GR = ['fijos', 'variables', 'otros'];
    ['ingresos'].concat(GR).forEach(function (k) { o[k] = (r[k] || []).map(function (f) { return Object.assign({}, f, { movs: (f.movs || []).slice() }); }); });
    var meter = function (listas, k, f) {
      var ya = null;
      listas.forEach(function (l) { o[l].forEach(function (x) { if (x.concepto.toLowerCase() === f.concepto.toLowerCase()) ya = ya || x; }); });
      if (ya) { ya.total = r2(ya.total + f.total); ya.movs = ya.movs.concat(f.movs).sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; }); }
      else o[k].push(f);
    };
    p.ingresos.forEach(function (f) { meter(['ingresos'], 'ingresos', f); });
    GR.forEach(function (k) { p[k].forEach(function (f) { meter(GR, k, f); }); });
    var tot = function (k) { return r2(suma(o[k], 'total')); };
    o.totalIngresos = r2(r.totalIngresos + p.totalIngresos); o.totalEgresos = r2(r.totalEgresos + p.totalEgresos);
    o.totalFijos = tot('fijos'); o.totalVariables = tot('variables'); o.totalOtros = tot('otros');
    var f = r.financiero, mas = function (n, x) { return n === null || n === undefined ? n : r2(n + x); };
    o.financiero = { inicial: mas(f.inicial, antes), ingresos: o.totalIngresos, egresos: o.totalEgresos, flujo: r2(o.totalIngresos - o.totalEgresos),
      final: mas(f.final, antes + cambio), traspasos: r2((f.traspasos || 0) + p.financiero.traspasos) };
    return o;
  }
  /* ---------- Resumen de cuenta (Mallorca, 22-dic-2026: "un resumen que lo puedan ver") ----------
   * De una cuenta y un mes: saldo inicial, ingresos y egresos por concepto, traspasos, flujo y saldo final.
   * Los meses anteriores salen del histórico; desde el mes de inicio, de lo capturado aquí.
   */
  var CABEZA_INGRESO = [[/^mantenimiento/i, 'Mantenimiento'], [/^recargos?/i, 'Recargos'], [/^tags?\b/i, 'TAG'],
    [/^renta de terraza/i, 'Renta de terraza'], [/^limpieza de terraza/i, 'Limpieza de terraza'], [/^multas?/i, 'Multas'],
    [/^corte de pasto/i, 'Corte de pasto'], [/^[áa]reas comunes/i, 'Áreas comunes'], [/^extraordinarias?/i, 'Cuota extraordinaria'],
    [/^otros ingresos/i, 'Otros ingresos']];
  var RE_CABEZAS = 'mantenimiento|recargos|tag|renta de terraza|limpieza de terraza|multas|corte de pasto|[áa]reas comunes|extraordinarias|otros ingresos';
  /** Los pedazos del texto de un pago, cada uno con su importe; sin separar los repetidos. null si no se pudo dividir. */
  function piezasIngreso(texto, monto) {
    var t = String(texto || '').replace(/\s+/g, ' ').trim(), total = Math.round((Number(monto) || 0) * 100);
    var nombre = function (s) {
      var h = CABEZA_INGRESO.filter(function (x) { return x[0].test(s); })[0];
      return h ? h[1] : 'Otros ingresos';
    };
    // Dónde puede terminar un concepto: en un número al que le sigue otro concepto o el final del texto
    var cortes = [], m, re = new RegExp('\\s\\$?(\\d[\\d,]*(?:\\.\\d+)?)(?=\\s+(?:' + RE_CABEZAS + ')\\b|$)', 'gi');
    while ((m = re.exec(t))) cortes.push({ ini: m.index, fin: m.index + m[0].length, c: Math.round(Number(m[1].replace(/,/g, '')) * 100) });
    // "TAG 1 TAG 150.59": el 1 es parte del nombre. Se escoge la división que suma lo que se pagó
    var pasos = 0;
    function dividir(k, desde, resta) {
      if (k === cortes.length) return desde >= t.length && resta === 0 ? [] : null;
      if (++pasos > 4000) return null;
      var x = cortes[k], sigue = x.c <= resta ? dividir(k + 1, x.fin, resta - x.c) : null;
      if (sigue) return [{ texto: t.slice(desde, x.ini).trim(), concepto: nombre(t.slice(desde, x.ini).trim()), monto: x.c }].concat(sigue);
      return dividir(k + 1, desde, resta);
    }
    var partes = cortes.length ? dividir(0, 0, total) : null;
    return { texto: t, concepto: nombre(t), total: total, partes: partes && partes.length ? partes : null };
  }
  /** "Mantenimiento Abril 2025 1,500 RECARGOS … 50" → [{Mantenimiento, 1500}, {Recargos, 50}]. */
  function desglosarIngreso(texto, monto) {
    var z = piezasIngreso(texto, monto), partes = z.partes;
    if (!partes) return [{ concepto: z.concepto, monto: z.total / 100 }];
    var orden = [], mapa = {};
    partes.forEach(function (p) {
      if (!mapa[p.concepto]) { mapa[p.concepto] = { concepto: p.concepto, monto: 0 }; orden.push(p.concepto); }
      mapa[p.concepto].monto = Math.round((mapa[p.concepto].monto * 100) + p.monto) / 100;
    });
    return orden.map(function (x) { return mapa[x]; });
  }

  function movsHist() {
    var mv = (CC.Store.movimientosCondoVive && CC.Store.movimientosCondoVive()) || null;
    return mv && ((mv.ingresos || []).length || (mv.egresos || []).length) ? mv : null;
  }
  /** Lo que se movió en una cuenta en los meses históricos que cumplan ok(mes). */
  function flujoHist(mv, cuentaId, ok) {
    var de = function (l) { return (l || []).filter(function (x) { return (x.cuenta || 'banco') === cuentaId && ok(String(x.fecha).slice(0, 7)); }); };
    var tr = (mv.traspasos || []).filter(function (t) { return ok(String(t.fecha).slice(0, 7)); });
    return suma(de(mv.ingresos), 'monto') - suma(de(mv.egresos), 'monto') +
      suma(tr.filter(function (t) { return t.a === cuentaId; }), 'monto') - suma(tr.filter(function (t) { return t.de === cuentaId; }), 'monto');
  }
  /** Con cuánto empezó una cuenta un mes histórico; null si no hay de dónde saberlo. */
  function inicialHist(mv, c, per) {
    var inicio = CC.Store.condominio().inicio || '9999-99', ini = null;
    var apertura = (mv.saldos || {})[c.id];
    if (apertura) ini = Number(apertura.inicial) + flujoHist(mv, c.id, function (p) { return p < per; });
    else {
      // sin el saldo de apertura se cuenta hacia atrás desde el saldo con que arrancó aquí, si ese saldo es el del cierre
      var h = CC.Store.historial && CC.Store.historial(), cierre = h && h.meses && h.meses[CC.per.suma(inicio, -1)];
      if (cierre && cierre.final !== null && Math.abs(suma(CC.Store.cuentas(), 'saldoInicial') - cierre.final) < 0.02) {
        ini = (Number(c.saldoInicial) || 0) - flujoHist(mv, c.id, function (p) { return p >= per && p < inicio; });
      }
    }
    return ini === null ? null : Math.round(ini * 100) / 100;
  }

  function resumenCuentaMes(cuentaId, per, soloHist) {
    var c = CC.Store.cuenta(cuentaId) || { id: cuentaId, nombre: cuentaId };
    var inicio = CC.Store.condominio().inicio || '', mv = movsHist(), hist = !!(mv && inicio && per < inicio);
    var ing = {}, egr = {}, entran = [], salen = [], inicial, aviso = '';
    var mas = function (o, k, v) { o[k] = Math.round(((o[k] || 0) + v) * 100) / 100; };
    if (hist) {
      mv.ingresos.forEach(function (x) {
        if ((x.cuenta || 'banco') !== cuentaId || String(x.fecha).slice(0, 7) !== per) return;
        desglosarIngreso(x.concepto, x.monto).forEach(function (k) { mas(ing, k.concepto, k.monto); });
      });
      mv.egresos.forEach(function (x) {
        if ((x.cuenta || 'banco') !== cuentaId || String(x.fecha).slice(0, 7) !== per) return;
        mas(egr, x.categoria || 'Otros gastos', Number(x.monto) || 0);
      });
      (mv.traspasos || []).forEach(function (t) {
        if (String(t.fecha).slice(0, 7) !== per) return;
        var f = { concepto: CC.fmt.fechaCorta(t.fecha) + (t.concepto ? ' · ' + t.concepto : ''), total: Number(t.monto) || 0 };
        if (t.a === cuentaId) entran.push(f); else if (t.de === cuentaId) salen.push(f);
      });
      inicial = inicialHist(mv, c, per);
      if (!mv.traspasos) {
        aviso = 'Los traspasos entre banco y caja de los meses anteriores todavía no están cargados: si hubo alguno, el saldo inicial puede variar. ' +
          'Se cargan en Primeros pasos → Traer todo, con los archivos de Cuenta Banco y Cuenta Caja Chica.';
      }
    }
    // lo capturado aquí, también si trae fecha de un mes histórico
    if (!hist || !soloHist) {
      aplicacionDePagos().forEach(function (l) {
        if (l.pago.enCondoVive || (l.pago.cuenta || 'banco') !== cuentaId || CC.per.de(l.pago.fecha) !== per) return;
        var con = (!l.periodoCargo || l.periodoCargo > per) ? 'Pagos adelantados' : l.concepto;
        mas(ing, con, l.monto);
      });
      var e = estadoCuentaBanco(cuentaId, per);
      e.filas.forEach(function (m) {
        if (m.tipo === 'traspaso') (m.entra ? entran : salen).push({ concepto: CC.fmt.fechaCorta(m.fecha) + ' · ' + m.concepto, total: m.entra || m.sale });
        else if (m.tipo === 'egreso') mas(egr, m.categoria || 'Otros gastos', m.sale);
        else if (m.tipo === 'ingreso') { var i0 = CC.Store.ingreso(m.id); mas(ing, (i0 && i0.concepto) || 'Otros ingresos', m.entra); }
      });
      if (!hist) inicial = e.inicial;
      else if (inicial !== null) inicial = Math.round((inicial + propiosAntes(per, cuentaId)) * 100) / 100;
    }
    var lista = function (o) {
      return Object.keys(o).map(function (k) { return { concepto: k, total: o[k] }; }).sort(function (a, b) { return b.total - a.total; });
    };
    var r2 = function (n) { return Math.round(n * 100) / 100; };
    var li = lista(ing), le = lista(egr), ti = r2(suma(li, 'total')), te = r2(suma(le, 'total')), tin = r2(suma(entran, 'total')), tout = r2(suma(salen, 'total'));
    var flujo = r2(ti + tin - te - tout);
    return { id: cuentaId, nombre: c.nombre, periodo: per, historico: hist, inicial: inicial, ingresos: li, egresos: le,
      traspasosEntran: entran, traspasosSalen: salen, totalIngresos: ti, totalEgresos: te, totalTraspasosEntran: tin, totalTraspasosSalen: tout,
      entradas: r2(ti + tin), salidas: r2(te + tout), flujo: flujo, final: inicial === null ? null : r2(inicial + flujo), aviso: aviso };
  }

  /** El resumen de una cuenta de un mes a otro (o de un solo mes). */
  function resumenCuenta(cuentaId, desde, hasta) {
    hasta = hasta || desde;
    if (hasta <= desde) return resumenCuentaMes(cuentaId, desde);
    var partes = [], r2 = function (n) { return Math.round(n * 100) / 100; };
    for (var p = desde; p <= hasta; p = CC.per.suma(p, 1)) partes.push(resumenCuentaMes(cuentaId, p));
    var junta = function (clave) {
      var o = {};
      partes.forEach(function (r) { r[clave].forEach(function (f) { o[f.concepto] = r2((o[f.concepto] || 0) + f.total); }); });
      return Object.keys(o).map(function (k) { return { concepto: k, total: o[k] }; }).sort(function (a, b) { return b.total - a.total; });
    };
    var todos = function (clave) { return partes.reduce(function (a, r) { return a.concat(r[clave]); }, []); };
    var tot = function (clave) { return r2(suma(partes, clave)); };
    return { id: cuentaId, nombre: partes[0].nombre, periodo: desde, hasta: hasta, historico: partes[0].historico, inicial: partes[0].inicial,
      ingresos: junta('ingresos'), egresos: junta('egresos'), traspasosEntran: todos('traspasosEntran'), traspasosSalen: todos('traspasosSalen'),
      totalIngresos: tot('totalIngresos'), totalEgresos: tot('totalEgresos'), totalTraspasosEntran: tot('totalTraspasosEntran'),
      totalTraspasosSalen: tot('totalTraspasosSalen'), entradas: tot('entradas'), salidas: tot('salidas'), flujo: tot('flujo'),
      final: partes[partes.length - 1].final, aviso: partes[0].aviso };
  }

  /** Los cheques girados y sin cobrar al terminar ese día. Lo cancelado no cuenta. */
  function chequesEnCirculacion(fecha, cuentaId) {
    return CC.Cheques.delPeriodo('0000', fecha, cuentaId).filter(function (c) { return c.sinCobrar; });
  }

  /** Cada cuenta de un mes a otro. Vacío si de alguna no se sabe el saldo. */
  function resumenCuentas(desde, hasta, cuentaId) {
    var out = CC.Store.cuentas().filter(function (c) { return !cuentaId || c.id === cuentaId; })
      .map(function (c) { return resumenCuenta(c.id, desde, hasta); });
    return out.some(function (b) { return b.inicial === null || b.final === null; }) ? [] : out;
  }

  /** De un mes a otro, juntando conceptos. Lleva qué meses salieron de CondoVive. */
  function resultadosCompletos(desde, hasta, cuentaId) {
    var meses = [];
    for (var p = desde; p <= hasta; p = CC.per.suma(p, 1)) meses.push(p);
    var deCV = meses.filter(function (per) { return mesDeHistorial(per); });
    if (!deCV.length) { var r0 = estadoResultados(desde, hasta, cuentaId); r0.mesesCV = []; return r0; }
    var partes = meses.map(function (per) { return resultadosMes(per, cuentaId); });
    function juntar(clave) {
      var orden = [], mapa = {};
      partes.forEach(function (r) {
        (r[clave] || []).forEach(function (f) {
          var k = f.concepto.toLowerCase();
          if (!mapa[k]) { mapa[k] = { concepto: f.concepto, total: 0, movs: [] }; orden.push(k); }
          mapa[k].total += f.total; mapa[k].movs = mapa[k].movs.concat(f.movs);
        });
      });
      return orden.map(function (k) { return mapa[k]; }).sort(function (a, b) { return b.total - a.total; });
    }
    var sumar = function (c) { return partes.reduce(function (a, r) { return a + (r[c] || 0); }, 0); };
    var reales = meses.filter(function (per) { return !mesDeHistorial(per); });
    var ti = sumar('totalIngresos'), te = sumar('totalEgresos');
    var ini = partes[0].financiero.inicial, fin = partes[partes.length - 1].financiero.final;
    var sinSaldo = ini === null || fin === null;
    return {
      desde: desde, hasta: hasta, cuenta: cuentaId || null, juntas: partes.some(function (r) { return r.juntas; }),
      ingresos: juntar('ingresos'), totalIngresos: ti,
      fijos: juntar('fijos'), variables: juntar('variables'), otros: juntar('otros'),
      totalFijos: sumar('totalFijos'), totalVariables: sumar('totalVariables'), totalOtros: sumar('totalOtros'), totalEgresos: te,
      financiero: { inicial: ini, ingresos: ti, egresos: te, flujo: ti - te, final: fin,
        traspasos: sinSaldo ? 0 : Math.round((fin - ini - (ti - te)) * 100) / 100 },
      bancos: resumenCuentas(desde, hasta, cuentaId),
      mesesCV: deCV, mesesAqui: reales
    };
  }

  /** Tabla de cobranza del año: lo que pagó cada casa de cada mes (de un concepto, o de todo si no se dice). */
  function tablaCobranza(anio, concepto) {
    var meses = [];
    for (var m = 1; m <= 12; m++) meses.push(anio + '-' + String(m).padStart(2, '0'));
    var porCasa = {};
    aplicacionDePagos().forEach(function (l) {
      if (!l.periodoCargo || l.periodoCargo.slice(0, 4) !== String(anio)) return;
      if (concepto && l.concepto !== concepto) return;
      var f = porCasa[l.pago.unidadId] || (porCasa[l.pago.unidadId] = {});
      f[l.periodoCargo] = (f[l.periodoCargo] || 0) + l.monto;
    });
    var cargosMes = {};
    CC.Store.cargos().forEach(function (c) {
      if (String(c.periodo).slice(0, 4) !== String(anio) || !(Number(c.monto) > 0)) return;
      if (concepto && conceptoDe(c) !== concepto) return;
      var k = c.unidadId + '|' + c.periodo;
      cargosMes[k] = (cargosMes[k] || 0) + Number(c.monto);
    });
    var filas = CC.Store.unidades().slice().sort(ordenCasas).map(function (u) {
      var pagado = porCasa[u.id] || {};
      var celdas = meses.map(function (per) {
        var debe = cargosMes[u.id + '|' + per] || 0, pago = pagado[per] || 0;
        return { periodo: per, cargo: debe, pagado: pago, estado: !debe ? 'nada' : pago >= debe - 0.005 ? 'pagado' : pago > 0 ? 'parcial' : 'debe' };
      });
      return { unidad: u, celdas: celdas, total: celdas.reduce(function (a, c) { return a + c.pagado; }, 0), saldo: situacion(u.id).saldo };
    });
    var totalesMes = meses.map(function (per, i) { return filas.reduce(function (a, f) { return a + f.celdas[i].pagado; }, 0); });
    return { meses: meses, filas: filas, totalesMes: totalesMes, total: totalesMes.reduce(function (a, b) { return a + b; }, 0) };
  }

  /* ---------- Reportes ---------- */

  /**
   * Egresos del año por categoría y mes: el reporte que se va acumulando mes con
   * mes. Agrupado en fijos, variables y otros.
   */
  function egresosDelAnio(anio, cuentaId) {
    var hasta = CC.per.hoy(), meses = [];
    for (var m = 1; m <= 12; m++) {
      var per = anio + '-' + String(m).padStart(2, '0');
      if (per <= hasta) meses.push(per);
    }
    var cats = {};
    CC.Store.categorias().forEach(function (c) {
      cats[c.nombre] = { categoria: c.nombre, grupo: c.grupo || 'variable', porMes: {}, total: 0, presupuesto: Number(c.presupuesto) || 0 };
    });
    gastosVigentes().forEach(function (g) {
      if (String(g.periodo).slice(0, 4) !== String(anio)) return;
      if (cuentaId && (g.cuenta || 'banco') !== cuentaId) return;
      var f = cats[g.categoria] || (cats[g.categoria] = { categoria: g.categoria, grupo: 'otro', porMes: {}, total: 0, presupuesto: 0 });
      f.porMes[g.periodo] = (f.porMes[g.periodo] || 0) + (Number(g.monto) || 0);
      f.total += Number(g.monto) || 0;
    });
    // los meses de antes de empezar salen del estado de resultados anterior
    var porNombre = {};
    Object.keys(cats).forEach(function (k) { porNombre[k.toLowerCase()] = cats[k]; });
    meses.filter(esHistorico).forEach(function (per) {
      var h = resultadosMesCV(per, mesDeHistorial(per), cuentaId || null);   // lo capturado aquí ya se sumó arriba
      [['fijos', 'fijo'], ['variables', 'variable'], ['otros', 'otro']].forEach(function (g) {
        h[g[0]].forEach(function (x) {
          var f = porNombre[x.concepto.toLowerCase()];
          if (!f) { f = porNombre[x.concepto.toLowerCase()] = cats[x.concepto] = { categoria: x.concepto, grupo: g[1], porMes: {}, total: 0, presupuesto: 0 }; }
          f.porMes[per] = (f.porMes[per] || 0) + x.total; f.total += x.total;
        });
      });
    });
    var ordenGrupo = { fijo: 0, variable: 1, otro: 2 };
    var filas = Object.keys(cats).map(function (k) { return cats[k]; }).filter(function (f) { return f.total > 0; });
    filas.sort(function (a, b) {
      var ga = ordenGrupo[a.grupo] === undefined ? 2 : ordenGrupo[a.grupo];
      var gb = ordenGrupo[b.grupo] === undefined ? 2 : ordenGrupo[b.grupo];
      return (ga - gb) || (b.total - a.total);
    });
    var porMes = {};
    meses.forEach(function (per) {
      porMes[per] = filas.reduce(function (a, f) { return a + (f.porMes[per] || 0); }, 0);
    });
    return { anio: anio, meses: meses, filas: filas, porMes: porMes, total: suma(filas, 'total') };
  }

  /**
   * Lo que entró en el mes por cuotas, dicho por concepto: cuotas del mes, lo
   * recuperado de meses atrasados (mes por mes), adelantos, recargos y otros.
   */
  function ingresosDelMes(periodo) {
    var r = {
      cuotasDelMes: 0, recuperado: {}, recuperadoTotal: 0, adelantado: 0, recargos: 0,
      otrosCargos: 0, aFavor: 0, otrosIngresos: 0, pagos: 0, total: 0
    };
    var porCasa = {};
    CC.Store.pagos().forEach(function (p) {
      if (CC.per.de(p.fecha) === periodo) (porCasa[p.unidadId] = porCasa[p.unidadId] || []).push(p.id);
    });
    Object.keys(porCasa).forEach(function (uid) {
      var rep = repartoPagos(uid);
      porCasa[uid].forEach(function (pid) {
        var x = rep[pid];
        if (!x) return;
        r.pagos++;
        x.lineas.forEach(function (l) {
          if (l.tipo === 'recargo') r.recargos += l.monto;
          else if (l.periodo < periodo) {
            r.recuperado[l.periodo] = (r.recuperado[l.periodo] || 0) + l.monto;
            r.recuperadoTotal += l.monto;
          } else if (l.periodo > periodo) r.adelantado += l.monto;
          else if (l.tipo === 'cuota') r.cuotasDelMes += l.monto;
          else r.otrosCargos += l.monto;
        });
        r.aFavor += x.aFavor;
      });
    });
    CC.Store.ingresos().forEach(function (i) {
      if (!i.cancelado && CC.per.de(i.fecha) === periodo) r.otrosIngresos += Number(i.monto) || 0;
    });
    r.total = r.cuotasDelMes + r.recuperadoTotal + r.adelantado + r.recargos + r.otrosCargos + r.aFavor + r.otrosIngresos;
    return r;
  }

  /** Casa por casa, lo que quedó pendiente de cada uno de los últimos meses. */
  function historicoAdeudos(hasta, n) {
    var tope = hasta || CC.per.hoy();
    var meses = CC.per.ultimos(tope, n || 6);
    var filas = padron(tope).map(function (x) {
      var porMes = {}, anterior = 0;
      x.situacion.lineas.forEach(function (l) {
        if (l.pendiente <= 0.005) return;
        if (l.cargo.periodo < meses[0]) anterior += l.pendiente;
        else porMes[l.cargo.periodo] = (porMes[l.cargo.periodo] || 0) + l.pendiente;
      });
      return { unidad: x.unidad, porMes: porMes, anterior: anterior, saldo: x.situacion.saldo };
    });
    return { meses: meses, filas: filas };
  }

  /** Estado de cuenta de una casa entre dos meses, con su saldo de arranque. */
  function estadoCuentaCasa(unidadId, desde, hasta) {
    var movs = [];
    (indice().cargos[unidadId] || []).forEach(function (c) {
      if (c.periodo > hasta) return;
      movs.push({
        fecha: c.fechaVence || (c.periodo + '-01'), concepto: c.concepto + (c.condonado ? ' (condonado)' : ''),
        cargo: Number(c.monto) || 0, abono: 0
      });
    });
    (indice().pagos[unidadId] || []).forEach(function (p) {
      if (CC.per.de(p.fecha) > hasta && p.periodo > hasta) return;
      movs.push({
        fecha: p.fecha,
        concepto: 'Pago recibido · folio ' + (p.folioCV ? String(p.folioCV) : 'P-' + folio4(p.folio)) + (p.metodo ? ' · ' + p.metodo : '') +
          (!p.folioCV && p.referencia ? ' · ref. ' + p.referencia : ''),
        cargo: 0, abono: Number(p.monto) || 0
      });
    });
    movs.sort(function (a, b) {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      return b.cargo - a.cargo;
    });
    // Debe algo y además pagó meses que no han llegado: ese dinero ya tiene destino, no baja lo que debe
    var sit = aplicacion(unidadId, hasta), neto = movs.reduce(function (a, m) { return a + m.cargo - m.abono; }, 0);
    var apartado = Math.round((sit.saldo - neto) * 100) / 100;
    if (sit.saldo > 0.005 && apartado > 0.005) {
      movs.push({ fecha: hasta + '-28', concepto: 'Apartado para los meses que pagó por adelantado', cargo: apartado, abono: 0 });
    }
    var inicial = 0, filas = [];
    movs.forEach(function (m) {
      if (m.fecha.slice(0, 7) < desde) inicial += m.cargo - m.abono;
      else filas.push(m);
    });
    var saldo = inicial;
    filas.forEach(function (m) { saldo += m.cargo - m.abono; m.saldo = Math.round(saldo * 100) / 100; });
    return {
      inicial: Math.round(inicial * 100) / 100, filas: filas, final: Math.round(saldo * 100) / 100,
      pendientes: pendientesPorMes(unidadId, hasta)
    };
  }


  return {
    gastosVigentes: gastosVigentes,
    textoRecargo: textoRecargo,
    pendientesPorMes: pendientesPorMes,
    coberturas: coberturas,
    recargosPendientes: recargosPendientes,
    aplicarRecargos: aplicarRecargos,
    movimientosCuenta: movimientosCuenta,
    saldoCuenta: saldoCuenta,
    estadoCuentaBanco: estadoCuentaBanco,
    egresosDelAnio: egresosDelAnio,
    estadoResultados: estadoResultados,
    recargosDetalle: recargosDetalle,
    tablaCobranza: tablaCobranza,
    conceptoDe: conceptoDe,
    ingresosDelMes: ingresosDelMes,
    historicoAdeudos: historicoAdeudos,
    estadoCuentaCasa: estadoCuentaCasa,
    resumenCuenta: resumenCuenta,
    resumenCuentas: resumenCuentas,
    chequesEnCirculacion: chequesEnCirculacion,
    piezasIngreso: piezasIngreso,
    esHistorico: esHistorico,
    resultadosMesHist: resultadosMesHist,
    conPropios: conPropios,
    propiosAntes: propiosAntes,
    desglosarIngreso: desglosarIngreso,
    pagadoHasta: pagadoHasta,
    proyectarAdelanto: proyectarAdelanto,
    visitasDel: visitasDel,
    visitasDentro: visitasDentro,
    visitasEsperadas: visitasEsperadas,
    visitasDe: visitasDe,
    horasDe: horasDe,
    reservasDel: reservasDel,
    ocupada: ocupada,
    validarReserva: validarReserva,
    proximasReservas: proximasReservas,
    textoReserva: textoReserva,
    aMin: aMin,
    aHora: aHora,
    repartoPagos: repartoPagos,
    datosRecibo: datosRecibo,
    planConvenio: planConvenio,
    estadoConvenio: estadoConvenio,
    convenioDe: convenioDe,
    ETIQUETA_CONVENIO: ETIQUETA_CONVENIO,
    deudores: deudores,
    avisosDe: avisosDe,
    ultimoAviso: ultimoAviso,
    porAvisar: porAvisar,
    avisoAdeudo: avisoAdeudo,
    asuntoAviso: asuntoAviso,
    cajaChica: cajaChica,
    cuotasPorTipo: cuotasPorTipo,
    totalM2: totalM2,
    indiviso: indiviso,
    cuota: cuota,
    cuotaTotal: cuotaTotal,
    periodos: periodos,
    resultadosMes: resultadosMes, resultadosCompletos: resultadosCompletos,
    aplicacion: aplicacion,
    situacion: situacion,
    padron: padron,
    resumen: resumen,
    caja: caja,
    fondoReserva: fondoReserva,
    porCategoria: porCategoria,
    serie: serie,
    faltanCuota: faltanCuota,
    proyectarCuotas: proyectarCuotas,
    ordenCasas: ordenCasas,
    recordatorio: recordatorio,
    ETIQUETA_ESTADO: ETIQUETA_ESTADO,
    suma: suma
  };
})();
