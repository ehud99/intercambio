// API de la lista de deseos. La página en sí se sirve como archivos estáticos.
//
// Cada petición se identifica con el código del enlace personal. El servidor
// nunca recibe a quién le regala cada uno: eso solo se descifra en el navegador.

const MAX_DESEOS = 20;
const MAX_TEXTO = 200;
const MAX_ENLACE = 1000;
const MAX_FOTO = 350000; // letras en base64, unos 260 KB de imagen
const MAX_CUERPO = MAX_FOTO + 10000;

const json = (datos, status = 200) =>
  Response.json(datos, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (mensaje, status) => json({ error: mensaje }, status);

async function identificar(request, env) {
  const codigo = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!codigo || codigo.length > 64) return null;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo));
  const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return env.DB.prepare('SELECT id, nombre FROM personas WHERE hash = ?').bind(hash).first();
}

async function listar(env, yo) {
  const [personas, deseos] = await env.DB.batch([
    env.DB.prepare('SELECT id, nombre FROM personas'),
    env.DB.prepare(
      `SELECT d.id, d.persona_id, d.texto, d.enlace, f.id AS foto
       FROM deseos d LEFT JOIN fotos f ON f.deseo_id = d.id ORDER BY d.id`),
  ]);
  const listas = new Map(personas.results.map((p) => [p.id, { nombre: p.nombre, deseos: [] }]));
  for (const d of deseos.results) {
    listas.get(d.persona_id)?.deseos.push({ id: d.id, texto: d.texto, enlace: d.enlace, foto: d.foto });
  }
  return json({ yo: yo.nombre, personas: [...listas.values()] });
}

function validarEnlace(valor) {
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

async function agregar(request, env, yo) {
  const cuerpo = await request.text();
  if (cuerpo.length > MAX_CUERPO) return error('El mensaje es demasiado largo.', 413);
  let datos;
  try { datos = JSON.parse(cuerpo); } catch { return error('Petición no válida.', 400); }

  const texto = typeof datos?.texto === 'string' ? datos.texto.trim() : '';
  if (!texto) return error('Escribe qué te gustaría.', 400);
  if (texto.length > MAX_TEXTO) return error(`Máximo ${MAX_TEXTO} letras.`, 400);

  let enlace = null;
  if (datos.enlace) {
    enlace = typeof datos.enlace === 'string' ? validarEnlace(datos.enlace.trim()) : null;
    if (!enlace || enlace.length > MAX_ENLACE) return error('El enlace no es válido.', 400);
  }

  const foto = datos.foto || null;
  // Todo JPEG empieza con los bytes FF D8 FF, que en base64 son "/9j/".
  if (foto && (typeof foto !== 'string' || foto.length > MAX_FOTO || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(foto))) {
    return error('No se pudo usar esa foto. Prueba con otra.', 400);
  }

  // El límite va en la misma consulta para que dos envíos a la vez no lo pasen.
  const consultas = [env.DB.prepare(
    `INSERT INTO deseos (persona_id, texto, enlace)
     SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM deseos WHERE persona_id = ?1) < ?4
     RETURNING id, texto, enlace`
  ).bind(yo.id, texto, enlace, MAX_DESEOS)];
  if (foto) {
    // changes() = 0 si el deseo no entró por el límite: entonces la foto tampoco.
    consultas.push(env.DB.prepare(
      'INSERT INTO fotos (id, deseo_id, datos) SELECT ?, last_insert_rowid(), ? WHERE changes() = 1'
    ).bind(crypto.randomUUID(), foto));
  }
  const [insercion] = await env.DB.batch(consultas);
  const fila = insercion.results[0];
  return fila ? json(fila, 201) : error(`Puedes tener hasta ${MAX_DESEOS} deseos.`, 409);
}

async function borrar(env, yo, id) {
  // Filtrar por persona impide borrar deseos ajenos.
  await env.DB.prepare('DELETE FROM deseos WHERE id = ? AND persona_id = ?').bind(id, yo.id).run();
  return json({ ok: true });
}

// Una etiqueta <img> no puede enviar el código, así que la protección es el UUID.
async function verFoto(env, id) {
  const fila = await env.DB.prepare('SELECT datos FROM fotos WHERE id = ?').bind(id).first();
  if (!fila) return error('No encontrado.', 404);
  return new Response(Uint8Array.from(atob(fila.datos), (c) => c.charCodeAt(0)), {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    try {
      const foto = pathname.match(/^\/api\/fotos\/([0-9a-f-]{36})$/);
      if (foto && request.method === 'GET') return await verFoto(env, foto[1]);

      const yo = await identificar(request, env);
      if (!yo) return error('Enlace no reconocido.', 401);

      if (pathname === '/api/deseos') {
        if (request.method === 'GET') return await listar(env, yo);
        if (request.method === 'POST') return await agregar(request, env, yo);
      }
      const uno = pathname.match(/^\/api\/deseos\/(\d{1,12})$/);
      if (uno && request.method === 'DELETE') return await borrar(env, yo, Number(uno[1]));
      return error('No encontrado.', 404);
    } catch (e) {
      console.error(e);
      return error('Algo falló. Inténtalo de nuevo.', 500);
    }
  },
};
