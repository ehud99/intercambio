// Genera el sorteo y lo guarda cifrado en data.js.
// Uso:  node tools/sortear.mjs <clave-del-panel> [--forzar]
//
// El resultado nunca se imprime ni se guarda en texto plano.
// OJO: volver a sortear cambia TODOS los enlaces; los ya enviados dejan de servir.

import { webcrypto as crypto, randomInt } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const aqui = dirname(fileURLToPath(import.meta.url));
const SALIDA = join(aqui, '..', 'data.js');
const ITER = 150000;
const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';
const LARGO_CODIGO = 10;
const RELLENO = 160; // bytes: todos los mensajes cifrados miden lo mismo

const args = process.argv.slice(2);
const forzar = args.includes('--forzar');
const clavePanel = args.find((a) => !a.startsWith('--'));

if (!clavePanel) {
  console.error('Falta la clave del panel.  Uso: node tools/sortear.mjs <clave> [--forzar]');
  process.exit(1);
}
if (existsSync(SALIDA) && !forzar) {
  console.error('Ya existe un sorteo (data.js). Volver a sortear invalida todos los enlaces enviados.');
  console.error('Si de verdad quieres hacerlo, agrega --forzar');
  process.exit(1);
}

const familias = JSON.parse(readFileSync(join(aqui, 'participantes.json'), 'utf8'));
const personas = Object.entries(familias).flatMap(([f, nombres]) => nombres.map((n) => ({ n, f })));
if (new Set(personas.map((p) => p.n)).size !== personas.length) {
  throw new Error('Hay nombres repetidos en participantes.json');
}

function barajar(lista) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

// para[i] = índice de la persona a la que i le regala.
function sortear() {
  const N = personas.length;
  const tam = {};
  for (const p of personas) tam[p.f] = (tam[p.f] || 0) + 1;
  for (let intento = 0; intento < 100000; intento++) {
    const para = Array(N).fill(-1);
    const tomado = Array(N).fill(false);
    // Las familias más grandes eligen primero (son las más restringidas).
    const orden = barajar([...Array(N).keys()]).sort((a, b) => tam[personas[b].f] - tam[personas[a].f]);
    let ok = true;
    for (const i of orden) {
      const opciones = [];
      for (let j = 0; j < N; j++) {
        if (!tomado[j] && personas[j].f !== personas[i].f && para[j] !== i) opciones.push(j);
      }
      if (!opciones.length) { ok = false; break; }
      const j = opciones[randomInt(opciones.length)];
      para[i] = j;
      tomado[j] = true;
    }
    if (ok) return para;
  }
  throw new Error('No se encontró un sorteo válido con estas reglas.');
}

function validar(para) {
  const recibidos = new Set(para);
  if (recibidos.size !== personas.length) throw new Error('Alguien recibe dos regalos o ninguno');
  para.forEach((j, i) => {
    if (j === i) throw new Error('Alguien se regala a sí mismo');
    if (personas[j].f === personas[i].f) throw new Error('Regalo dentro de la misma familia');
    if (para[j] === i) throw new Error('Regalo cruzado');
  });
}

const b64 = (buf) => Buffer.from(buf).toString('base64');

async function derivar(secreto, sal) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: sal, iterations: ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function cifrar(clave, objeto, relleno) {
  let bytes = Buffer.from(JSON.stringify(objeto), 'utf8');
  if (relleno) {
    if (bytes.length > relleno) throw new Error('Mensaje más largo que el relleno');
    bytes = Buffer.concat([bytes, Buffer.alloc(relleno - bytes.length, ' ')]);
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}

async function descifrar(clave, item) {
  const buf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(item.iv, 'base64') }, clave, Buffer.from(item.ct, 'base64'));
  return JSON.parse(Buffer.from(buf).toString('utf8'));
}

function nuevoCodigo() {
  let c = '';
  for (let i = 0; i < LARGO_CODIGO; i++) c += ALFABETO[randomInt(ALFABETO.length)];
  return c;
}

const para = sortear();
validar(para);

const sal = crypto.getRandomValues(new Uint8Array(16));
const codigos = new Set();
while (codigos.size < personas.length) codigos.add(nuevoCodigo());
const listaCodigos = [...codigos];

const regalos = [];
for (let i = 0; i < personas.length; i++) {
  const clave = await derivar(listaCodigos[i], sal);
  const dest = personas[para[i]];
  const item = await cifrar(clave, { de: personas[i].n, para: dest.n, fam: dest.f }, RELLENO);
  const vuelta = await descifrar(clave, item); // autocomprobación
  if (vuelta.de !== personas[i].n || vuelta.para !== dest.n) throw new Error('Falló la autocomprobación');
  regalos.push(item);
}
barajar(regalos); // la posición no revela de quién es cada uno

const panel = await cifrar(
  await derivar(clavePanel, sal),
  personas.map((p, i) => ({ n: p.n, f: p.f, c: listaCodigos[i] })));

const datos = { v: 1, iter: ITER, sal: b64(sal), panel, regalos };
writeFileSync(SALIDA, '// Generado por tools/sortear.mjs — no editar a mano.\nwindow.SORTEO = ' + JSON.stringify(datos) + ';\n');

console.log(`Sorteo listo: ${personas.length} participantes, reglas verificadas. Se escribió data.js`);
