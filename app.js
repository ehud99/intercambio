(function () {
  'use strict';

  var CFG = window.CONFIG || {};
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

  // ---------- Enlace personal ----------
  async function verRegalo(codigo) {
    mostrar('v-cargando');
    var clave = await derivar(codigo.trim().toLowerCase());
    var regalo = null;
    for (var i = 0; i < DATA.regalos.length && !regalo; i++) {
      regalo = await abrir(clave, DATA.regalos[i]);
    }
    if (!regalo) { mostrar('v-error'); return; }

    $('r-de').textContent = regalo.de;
    $('r-para').textContent = regalo.para;
    $('r-fam').textContent = 'Familia ' + regalo.fam;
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
    mostrar('v-regalo');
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
    return location.origin + location.pathname + '#' + codigo;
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
    var grupos = {};
    var orden = [];
    personas.forEach(function (p) {
      if (!grupos[p.f]) { grupos[p.f] = []; orden.push(p.f); }
      grupos[p.f].push(p);
    });

    function actualizarConteo() {
      var n = personas.filter(function (p) { return enviados[p.c]; }).length;
      $('enviados').textContent = n;
      $('total').textContent = personas.length;
    }

    orden.forEach(function (fam) {
      var caja = document.createElement('div');
      caja.className = 'tarjeta familia';
      var h = document.createElement('h3');
      h.textContent = 'Familia ' + fam;
      caja.appendChild(h);

      grupos[fam].forEach(function (p) {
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
    });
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
