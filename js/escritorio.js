/* escritorio.js — cuando el sistema corre como programa instalado.
 *
 * En el programa de escritorio la base de datos vive en un archivo de
 * Documentos\Cuota Clara (con un respaldo por día), no escondida en el
 * navegador. Aquí se conecta ese archivo y se avisa cuando hay una versión
 * nueva lista para instalar. En un navegador normal este archivo no hace nada.
 */
window.CC = window.CC || {};

(function () {
  var E = window.escritorio;
  if (!E) return;

  var pendiente = null, temporizador = null;
  // Si el archivo existe pero no se pudo leer, no se escribe nada encima (el programa
  // ya lo revisa al abrir; esto es por si acaso)
  var noTocar = false;

  /* Guardar es inmediato para quien usa el sistema; al disco va un instante
     después, para no escribir el archivo diez veces en un segundo. */
  CC.Store.preferirDriver({
    nombre: 'archivo',
    disponible: function () { return true; },
    leer: function () {
      var t = E.leerSync();
      if (!t) return null;
      try { return JSON.parse(t); } catch (e) {
        noTocar = true;
        window.alert('El archivo de datos no se pudo leer. Cierre Cuota Clara y vuelva a abrirlo; ' +
          'si sigue igual, comuníquese con Vonoa Web. No se guardará nada mientras tanto.');
        return null;
      }
    },
    escribir: function (datos) {
      if (noTocar) return false;
      pendiente = JSON.stringify(datos);
      clearTimeout(temporizador);
      temporizador = setTimeout(function () {
        var t = pendiente;
        pendiente = null;
        E.escribir(t);
      }, 400);
      return true;
    },
    borrar: function () { return false; }
  });

  // Si cierran la ventana justo después de capturar, se guarda antes de salir
  window.addEventListener('beforeunload', function () {
    if (pendiente) { E.escribirSync(pendiente); pendiente = null; }
  });

  /* Versión nueva. Llega sola; con el botón «Actualizar programa» se ve el avance,
     se instala sin preguntar nada y el programa se vuelve a abrir. */
  function instalar() {
    if (pendiente) { E.escribirSync(pendiente); pendiente = null; }
    return Promise.resolve(E.instalarActualizacion());
  }
  function caja() { return document.getElementById('actCaja'); }
  function fallo() {
    var c = caja();
    if (!c) return;
    c.innerHTML = '<p>No se pudo actualizar. Revisa el internet e inténtalo otra vez.</p><p class="field__hint">El programa sigue funcionando igual y tus datos no se tocaron.</p>' +
      '<div class="formrow"><button type="button" class="btn" id="actOtra">Intentar otra vez</button></div>';
    c.querySelector('#actOtra').onclick = buscar;
  }
  function avance(p) {
    var c = caja();
    if (!c) return;
    if (!c.querySelector('progress')) {
      c.innerHTML = '<p>Descargando la versión nueva… <strong id="actPor"></strong></p><progress class="correo__barra" id="actBarra" max="100" value="0" aria-label="Avance de la descarga"></progress>' +
        '<p class="field__hint">Al terminar se instala y el programa se vuelve a abrir solo. Tus datos no se tocan. Si cierras esta ventana, sigue bajando y te avisa.</p>';
    }
    c.querySelector('#actBarra').value = p;
    c.querySelector('#actPor').textContent = p + ' %';
  }
  function ponerInstalando(v) {
    var c = caja();
    if (!c) return;
    c.innerHTML = '<p><strong>Instalando la versión ' + CC.ui.esc(v) + '…</strong> El programa se cierra y se vuelve a abrir solo en un momento.</p>';
    setTimeout(function () { if (caja()) instalar(); else avisoLista(v); }, 1500);
  }
  function buscar() {
    var c = caja();
    if (!c) return;
    c.innerHTML = '<p>Buscando una versión nueva…</p>';
    E.buscarActualizacion().then(function (r) {
      c = caja();
      if (!c) return;
      if (r && r.estado === 'lista') { ponerInstalando(r.version); return; }
      if (r && r.estado === 'bajando') { if (!c.querySelector('progress') && !/Instalando/.test(c.textContent)) avance(0); return; }
      if (r && r.estado === 'alDia') { c.innerHTML = '<p class="vistaenv__listo">Ya tienes la versión más reciente (' + CC.ui.esc(E.version) + ').</p>'; return; }
      fallo();
    }).catch(fallo);
  }
  function actualizar() {
    CC.ui.modal('Actualizar programa', '<div class="vistaenv" id="actCaja" aria-live="polite"></div>');
    buscar();
  }
  function avisoLista(v) {
    var aviso = document.getElementById('avisoActualizacion');
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.id = 'avisoActualizacion';
      aviso.className = 'actualizacion';
      document.body.appendChild(aviso);
    }
    aviso.innerHTML = '<span><strong>Hay una versión nueva del sistema (' + CC.ui.esc(v) + ').</strong> ' +
      'Tus datos no se tocan.</span>' +
      '<button type="button" class="btn btn--sm" id="bActualizar">Reiniciar y actualizar</button>' +
      '<button type="button" class="iconbtn" id="bLuego" title="Después">' + CC.ui.icono('cerrar', 'i--sm') + '</button>';
    document.getElementById('bActualizar').onclick = function () { this.disabled = true; this.textContent = 'Instalando…'; instalar(); };
    document.getElementById('bLuego').onclick = function () { aviso.remove(); };
  }
  E.alActualizacionLista(function (info) { if (caja()) ponerInstalando(info.version); else avisoLista(info.version); });
  if (E.alAvanceActualizacion) E.alAvanceActualizacion(function (p) { avance(p.porciento); });
  if (E.alErrorActualizacion) E.alErrorActualizacion(fallo);
  // Al volver el internet se busca de inmediato
  window.addEventListener('online', function () { E.buscarActualizacion().then(function (r) { if (r && r.estado === 'lista' && !caja()) avisoLista(r.version); }); });
  // Avisa que esta versión abrió bien; si no, el programa regresa solo a la anterior
  if (E.abrio) window.addEventListener('load', function () { setTimeout(function () { if (CC.vistas && CC.Store && document.getElementById('main')) E.abrio(); }, 500); });
  // Si se acaba de actualizar, que lo sepan
  try {
    var antes = localStorage.getItem('cc-version');
    if (antes && antes !== E.version) window.addEventListener('load', function () { CC.ui.toast('Programa actualizado a la versión ' + E.version, 'good'); });
    localStorage.setItem('cc-version', E.version);
  } catch (e) { /* sin memoria del navegador */ }
  var bAct = document.getElementById('bActPrograma');
  if (bAct) {
    bAct.hidden = false;
    bAct.querySelector('small').textContent = 'Versión ' + E.version;
    bAct.onclick = actualizar;
  }

  // Recibos, reportes y respaldos van a Documentos\Cuota Clara\Documentos: que se sepa dónde quedó
  if (E.alDocumentoGuardado) {
    E.alDocumentoGuardado(function (ruta) {
      var partes = String(ruta || '').split(/[\\/]/);
      var i = partes.indexOf('Cuota Clara');
      CC.ui.toast('Guardado en ' + (i >= 0 ? 'Documentos\\' + partes.slice(i).join('\\') : ruta), 'good');
    });
  }

  CC.Escritorio = {
    version: E.version,
    abrirCarpeta: function () { return E.abrirCarpeta(); },
    rutas: function () { return E.rutas(); },
    actualizar: actualizar
  };
})();
