// Registra en la base de datos a los participantes del sorteo actual (data.js).
// Uso:  node tools/sembrar.mjs --local | --remote
//
// Pide la clave del panel. Solo guarda el nombre y el hash de cada código.
// Se puede repetir: conserva los deseos de quienes siguen en la lista.

import { webcrypto as crypto, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = process.argv[2];
if (destino !== '--local' && destino !== '--remote') {
  console.error('Uso: node tools/sembrar.mjs --local | --remote');
  process.exit(1);
}

const fuente = readFileSync(join(raiz, 'data.js'), 'utf8');
const datos = JSON.parse(fuente.slice(fuente.indexOf('{'), fuente.lastIndexOf('}') + 1));

let clave = process.env.CLAVE_PANEL;
if (!clave) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  clave = (await rl.question('Clave del panel: ')).trim();
  rl.close();
}

const b64 = (s) => Buffer.from(s, 'base64');
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
const llave = await crypto.subtle.deriveKey(
  { name: 'PBKDF2', salt: b64(datos.sal), iterations: datos.iter, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);

let personas;
try {
  const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(datos.panel.iv) }, llave, b64(datos.panel.ct));
  personas = JSON.parse(Buffer.from(buf).toString('utf8'));
} catch {
  console.error('Clave incorrecta.');
  process.exit(1);
}

const sql = (s) => `'${s.replaceAll("'", "''")}'`;
const hash = (s) => createHash('sha256').update(s).digest('hex');
const lineas = [
  readFileSync(join(raiz, 'worker', 'esquema.sql'), 'utf8'),
  `DELETE FROM personas WHERE nombre NOT IN (${personas.map((p) => sql(p.n)).join(', ')});`,
  ...personas.map((p) => `INSERT INTO personas (nombre, hash) VALUES (${sql(p.n)}, ${sql(hash(p.c))}) ` +
    'ON CONFLICT(nombre) DO UPDATE SET hash = excluded.hash;'),
];

const archivo = join(raiz, '.wrangler', 'sembrar.sql');
mkdirSync(dirname(archivo), { recursive: true });
writeFileSync(archivo, lineas.join('\n'));
const r = spawnSync(`npx --yes wrangler@4 d1 execute intercambio ${destino} --yes --file=.wrangler/sembrar.sql`,
  { cwd: raiz, shell: true, stdio: 'inherit' });
rmSync(archivo, { force: true });
if (r.status !== 0) process.exit(1);
console.log(`Listo: ${personas.length} participantes registrados.`);
