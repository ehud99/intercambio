(function () {
  'use strict';

  var CFG = window.CONFIG || {};

  // Los enlaces ya enviados apuntan a GitHub Pages, que no puede guardar deseos.
  if (/\.github\.io$/.test(location.hostname) && CFG.sitio && location.hash.length > 1) {
    location.replace(CFG.sitio + location.hash);
    return;
  }

  var DATA = window.SORTEO;
  var $ = function (id) { return document.getElementById(id); };
  var VISTAS = ['v-cargando', 'v-clave', 'v-panel', 'v-regalo', 'v-error'];
  var CLAVE_SESION = 'intercambio.clave';
  var CLAVE_ENVIADOS = 'intercambio.enviados';

  function mostrar(id) {
    VISTAS.forEach(function (v) { $(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  // ---------- Cifrado ----------
  function b64(s) {
    return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); });
  }

  async function derivar(secreto) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64(DATA.sal), iterations: DATA.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }

  async function abrir(clave, item) {
    try {
      var buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(item.iv) }, clave, b64(item.ct));
      return JSON.parse(new TextDecoder().decode(buf));
    } catch (e) {
      return null;
    }
  }

  // ---------- Aviso breve ----------
  var avisoTimer;
  function aviso(texto) {
    var el = $('aviso');
    el.textContent = texto;
    el.hidden = false;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  // ---------- Lista de deseos ----------
  var miCodigo = '';
  var miDestino = '';

  async function api(metodo, ruta, datos) {
    var resp, cuerpo;
    try {
      resp = await fetch('/api/deseos' + ruta, {
        method: metodo,
        headers: { Authorization: 'Bearer ' + miCodigo, 'Content-Type': 'application/json' },
        body: datos ? JSON.stringify(datos) : undefined
      });
      cuerpo = await resp.json();
    } catch (e) {
      throw new Error('No se pudo conectar. Revisa tu internet e inténtalo de nuevo.');
    }
    if (!resp.ok) throw new Error(cuerpo.error || 'Algo falló. Inténtalo de nuevo.');
    return cuerpo;
  }

  function nodo(tag, clase, texto) {
    var el = document.createElement(tag);
    if (clase) el.className = clase;
    if (texto) el.textContent = texto;
    return el;
  }

  function miniatura(d) {
    var b = nodo('button', 'miniatura');
    b.type = 'button';
    b.setAttribute('aria-label', 'Ver foto de ' + d.texto);
    var img = nodo('img');
    img.loading = 'lazy';
    img.alt = '';
    img.src = '/api/fotos/' + d.foto;
    b.appendChild(img);
    b.onclick = function () {
      $('visor-img').src = img.src;
      $('visor-img').alt = d.texto;
      $('visor').showModal();
    };
    return b;
  }
  // Tocar fuera de la foto también la cierra.
  $('visor').onclick = function (ev) { if (ev.target === $('visor')) $('visor').close(); };

  function listaDeseos(deseos, vacio, alBorrar) {
    if (!deseos.length) return nodo('p', 'suave', vacio);
    var ul = nodo('ul', 'deseos');
    deseos.forEach(function (d) {
      var li = nodo('li');
      if (d.foto) li.appendChild(miniatura(d));
      var info = nodo('div', 'deseo');
      info.appendChild(nodo('span', '', d.texto));
      if (d.enlace) {
        var a = nodo('a', '', 'Ver en la tienda');
        a.href = d.enlace;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        info.appendChild(a);
      }
      li.appendChild(info);
      if (alBorrar) {
        var b = nodo('button', 'boton', 'Quitar');
        b.type = 'button';
        b.setAttribute('aria-label', 'Quitar ' + d.texto);
        b.onclick = function () { b.disabled = true; alBorrar(d, b); };
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
    return ul;
  }

  async function quitarDeseo(d, boton) {
    try {
      await api('DELETE', '/' + d.id);
    } catch (e) {
      boton.disabled = false;
      aviso(e.message);
      return;
    }
    await cargarDeseos();
  }

  function pintarDeseos(datos) {
    var de = function (nombre) {
      var p = datos.personas.find(function (x) { return x.nombre === nombre; });
      return p ? p.deseos : [];
    };
    $('d-mios').replaceChildren(listaDeseos(de(datos.yo), 'Todavía no agregaste nada.', quitarDeseo));
    $('d-suyos').replaceChildren(
      nodo('h3', '', 'Su lista de deseos'),
      listaDeseos(de(miDestino), 'Todavía no escribió su lista. Vuelve a mirar en unos días.'));

    var abiertas = {};
    $('d-todos').querySelectorAll('details[open]').forEach(function (el) { abiertas[el.dataset.nombre] = true; });
    var otras = datos.personas
      .filter(function (p) { return p.nombre !== datos.yo && p.deseos.length; })
      .sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
    $('d-todos').replaceChildren.apply($('d-todos'), otras.length ? otras.map(function (p) {
      var det = nodo('details');
      det.dataset.nombre = p.nombre;
      det.open = !!abiertas[p.nombre];
      det.appendChild(nodo('summary', '', p.nombre + ' (' + p.deseos.length + ')'));
      det.appendChild(listaDeseos(p.deseos));
      return det;
    }) : [nodo('p', 'suave', 'Nadie más ha escrito su lista todavía.')]);
  }

  async function cargarDeseos() {
    var codigo = miCodigo;
    try {
      var datos = await api('GET', '');
      if (codigo === miCodigo) pintarDeseos(datos);
    } catch (e) {
      if (codigo !== miCodigo) return;
      ['d-mios', 'd-suyos', 'd-todos'].forEach(function (id) {
        var b = nodo('button', 'boton', 'Reintentar');
        b.type = 'button';
        b.onclick = cargarDeseos;
        $(id).replaceChildren(nodo('p', 'error', e.message), b);
      });
    }
  }

  // ---------- Foto del deseo ----------
  var fotoElegida = null; // JPEG en base64, listo para enviar
  var turnoFoto = 0;

  function errorDeseo(texto) {
    $('d-error').textContent = texto;
    $('d-error').hidden = !texto;
  }

  function ponerFoto(url) {
    fotoElegida = url ? url.slice(url.indexOf(',') + 1) : null;
    if (url) { $('d-previa-img').src = url; } else { $('d-previa-img').removeAttribute('src'); }
    $('d-previa').hidden = !url;
    $('d-elegir').hidden = !!url;
    $('d-foto').value = '';
    $('d-camara').value = '';
  }

  function sinFoto() {
    turnoFoto++;
    ponerFoto(null);
    $('d-agregar').disabled = false;
  }

  // Reduce la foto antes de enviarla. Al redibujarla también se pierde la ubicación GPS.
  async function reducirFoto(archivo) {
    var url = URL.createObjectURL(archivo);
    try {
      var img = new Image();
      img.src = url;
      await img.decode();
      var lado = 1000;
      var calidad = 0.82;
      for (var i = 0; i < 6; i++) {
        var escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
        var lienzo = document.createElement('canvas');
        lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
        lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
        var ctx = lienzo.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        var salida = lienzo.toDataURL('image/jpeg', calidad);
        if (salida.length <= 300000) return salida;
        lado *= 0.8;
        calidad -= 0.06;
      }
      throw new Error('La foto sigue siendo muy pesada');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  $('d-foto').onchange = $('d-camara').onchange = async function (ev) {
    var archivo = ev.target.files[0];
    if (!archivo) return;
    var turno = ++turnoFoto;
    errorDeseo('');
    $('d-agregar').disabled = true;
    try {
      var url = await reducirFoto(archivo);
      if (turno === turnoFoto) ponerFoto(url);
    } catch (e) {
      if (turno === turnoFoto) {
        ponerFoto(null);
        errorDeseo('No se pudo abrir esa foto. Prueba con otra.');
      }
    }
    if (turno === turnoFoto) $('d-agregar').disabled = false;
  };
  $('d-sin-foto').onclick = sinFoto;

  $('form-deseo').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var enlace = $('d-enlace').value.trim();
    if (enlace && !/^https?:\/\//i.test(enlace)) enlace = 'https://' + enlace;
    errorDeseo('');
    $('d-agregar').disabled = true;
    $('d-agregar').textContent = 'Guardando…';
    try {
      await api('POST', '', { texto: $('d-texto').value, enlace: enlace, foto: fotoElegida });
      $('form-deseo').reset();
      ponerFoto(null);
      aviso('Agregado a tu lista');
      await cargarDeseos();
    } catch (e) {
      errorDeseo(e.message);
    }
    $('d-agregar').textContent = 'Agregar';
    $('d-agregar').disabled = false;
  });

  // ---------- Enlace personal ----------
  async function verRegalo(codigo) {
    mostrar('v-cargando');
    codigo = codigo.trim().toLowerCase();
    var clave = await derivar(codigo);
    var regalo = null;
    for (var i = 0; i < DATA.regalos.length && !regalo; i++) {
      regalo = await abrir(clave, DATA.regalos[i]);
    }
    if (!regalo) { mostrar('v-error'); return; }

    $('r-de').textContent = regalo.de;
    $('r-para').textContent = regalo.para;
    $('r-resultado').hidden = true;
    $('r-descubrir').hidden = false;
    $('r-descubrir').onclick = function () {
      $('r-descubrir').hidden = true;
      $('r-resultado').hidden = false;
    };

    $('e-fecha').textContent = CFG.fechaTexto || '';
    $('e-lugar').textContent = CFG.lugar || '';
    if (CFG.mapa) { $('e-mapa').href = CFG.mapa; } else { $('e-mapa').hidden = true; }
    iniciarCuenta();
    miCodigo = codigo;
    miDestino = regalo.para;
    ['d-mios', 'd-suyos', 'd-todos'].forEach(function (id) { $(id).replaceChildren(nodo('p', 'suave', 'Cargando…')); });
    errorDeseo('');
    sinFoto();
    mostrar('v-regalo');
    cargarDeseos();
  }

  var cuentaTimer;
  function iniciarCuenta() {
    var meta = new Date(CFG.fecha).getTime();
    function dos(n) { return n < 10 ? '0' + n : String(n); }
    function tic() {
      var falta = meta - Date.now();
      if (isNaN(meta)) { $('cuenta').hidden = true; return; }
      if (falta <= 0) {
        $('cuenta').hidden = true;
        $('llego').hidden = false;
        clearInterval(cuentaTimer);
        return;
      }
      var s = Math.floor(falta / 1000);
      $('c-d').textContent = Math.floor(s / 86400);
      $('c-h').textContent = dos(Math.floor(s % 86400 / 3600));
      $('c-m').textContent = dos(Math.floor(s % 3600 / 60));
      $('c-s').textContent = dos(s % 60);
    }
    clearInterval(cuentaTimer);
    tic();
    cuentaTimer = setInterval(tic, 1000);
  }

  // ---------- Panel ----------
  function leerEnviados() {
    try { return JSON.parse(localStorage.getItem(CLAVE_ENVIADOS)) || {}; } catch (e) { return {}; }
  }
  function guardarEnviados(obj) {
    try { localStorage.setItem(CLAVE_ENVIADOS, JSON.stringify(obj)); } catch (e) { /* sin almacenamiento */ }
  }

  function enlaceDe(codigo) {
    return (CFG.sitio || location.origin + location.pathname) + '#' + codigo;
  }

  function mensajeDe(persona) {
    return '🎄 ' + (CFG.titulo || 'Intercambio de Regalos') + ' 🎁\n\n' +
      'Este es el enlace secreto de ' + persona.n + '. Ábrelo para ver a quién le toca regalar ' +
      '(¡no lo compartas con nadie!):\n\n' + enlaceDe(persona.c);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = texto;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    aviso('Enlace copiado');
  }

  function pintarPanel(personas) {
    var enviados = leerEnviados();
    var lista = $('lista');
    lista.textContent = '';
    var ordenadas = personas.slice().sort(function (a, b) { return a.n.localeCompare(b.n, 'es'); });

    function actualizarConteo() {
      var n = personas.filter(function (p) { return enviados[p.c]; }).length;
      $('enviados').textContent = n;
      $('total').textContent = personas.length;
    }

    var caja = document.createElement('div');
    caja.className = 'tarjeta familia';
    {
      ordenadas.forEach(function (p) {
        var fila = document.createElement('div');
        fila.className = 'fila';

        var quien = document.createElement('span');
        quien.className = 'quien';
        quien.textContent = p.n;

        var bCopiar = document.createElement('button');
        bCopiar.type = 'button';
        bCopiar.className = 'boton';
        bCopiar.textContent = 'Copiar';
        bCopiar.setAttribute('aria-label', 'Copiar enlace de ' + p.n);
        bCopiar.onclick = function () { copiar(enlaceDe(p.c)); };

        var bWsp = document.createElement('button');
        bWsp.type = 'button';
        bWsp.className = 'boton verde';
        bWsp.textContent = 'WhatsApp';
        bWsp.setAttribute('aria-label', 'Enviar por WhatsApp el enlace de ' + p.n);

        var marca = document.createElement('label');
        var check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = !!enviados[p.c];
        check.setAttribute('aria-label', 'Enviado a ' + p.n);
        marca.appendChild(check);
        marca.appendChild(document.createTextNode('Enviado'));

        function marcar(valor) {
          if (valor) { enviados[p.c] = 1; } else { delete enviados[p.c]; }
          check.checked = valor;
          fila.classList.toggle('enviado', valor);
          guardarEnviados(enviados);
          actualizarConteo();
        }
        check.onchange = function () { marcar(check.checked); };
        bWsp.onclick = function () { abrirModal(p, function () { marcar(true); }); };
        fila.classList.toggle('enviado', check.checked);

        fila.appendChild(quien);
        fila.appendChild(bCopiar);
        fila.appendChild(bWsp);
        fila.appendChild(marca);
        caja.appendChild(fila);
      });
      lista.appendChild(caja);
    }
    actualizarConteo();
  }

  // ---------- Modal de WhatsApp ----------
  var modalActual = null;

  function abrirModal(persona, alEnviar) {
    modalActual = { persona: persona, alEnviar: alEnviar };
    $('m-nombre').textContent = persona.n;
    $('m-prefijo').value = CFG.prefijoPais || '';
    $('m-numero').value = '';
    $('m-error').hidden = true;
    $('modal').showModal();
    $('m-numero').focus();
  }

  $('m-cancelar').onclick = function () { $('modal').close(); };

  $('form-wsp').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var prefijo = $('m-prefijo').value.replace(/\D/g, '');
    var numero = $('m-numero').value.replace(/\D/g, '');
    if (numero.length < 6) { $('m-error').hidden = false; return; }
    var url = 'https://wa.me/' + prefijo + numero + '?text=' + encodeURIComponent(mensajeDe(modalActual.persona));
    window.open(url, '_blank', 'noopener');
    modalActual.alEnviar();
    $('modal').close();
  });

  // ---------- Entrada al panel ----------
  async function entrarPanel(clave) {
    var personas = await abrir(await derivar(clave), DATA.panel);
    if (!personas) return false;
    try { sessionStorage.setItem(CLAVE_SESION, clave); } catch (e) { /* sin almacenamiento */ }
    pintarPanel(personas);
    mostrar('v-panel');
    return true;
  }

  $('form-clave').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    $('clave-error').hidden = true;
    var ok = await entrarPanel($('clave').value.trim());
    if (!ok) {
      $('clave-error').hidden = false;
      $('clave').value = '';
      $('clave').focus();
    }
  });

  // ---------- Arranque ----------
  async function arrancar() {
    $('titulo').textContent = CFG.titulo || 'Intercambio de Regalos';
    $('subtitulo').textContent = CFG.subtitulo || '';
    document.title = CFG.titulo || document.title;

    if (!DATA || !window.crypto || !crypto.subtle) { mostrar('v-error'); return; }

    var codigo = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (codigo) { await verRegalo(codigo); return; }

    var guardada = null;
    try { guardada = sessionStorage.getItem(CLAVE_SESION); } catch (e) { /* sin almacenamiento */ }
    if (guardada && await entrarPanel(guardada)) return;
    mostrar('v-clave');
    $('clave').focus();
  }

  window.addEventListener('hashchange', arrancar);
  arrancar();
})();
