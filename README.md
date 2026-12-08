# Intercambio

Página estática para un intercambio de regalos familiar. Funciona en GitHub Pages, sin servidor.

## Cómo funciona

- **Panel** (`/intercambio/`): pide una clave y muestra la lista de participantes con su enlace secreto, para copiarlo o enviarlo por WhatsApp. El panel no muestra a quién le toca regalar cada uno.
- **Enlace personal** (`/intercambio/#codigo`): cada participante abre el suyo y ve a quién le toca regalar, la cuenta regresiva y cómo llegar.
- El sorteo está en `data.js`, cifrado. Cada resultado solo se puede abrir con el código de su enlace, y los códigos no están en el repositorio en texto plano.

La clave del panel es una protección simple para evitar spoilers, no seguridad real.

## Reglas del sorteo

- Nadie le regala a alguien de su misma familia.
- No hay regalos cruzados (si A le regala a B, B no le regala a A).

## Archivos

| Archivo | Para qué |
| --- | --- |
| `config.js` | Fecha, lugar, enlace del mapa y textos. Se puede editar sin volver a sortear. |
| `data.js` | Sorteo cifrado (generado). No editar a mano. |
| `tools/participantes.json` | Participantes agrupados por familia. |
| `tools/sortear.mjs` | Genera un sorteo nuevo. |

## Volver a sortear

Solo si cambia la lista de participantes. **Cambia todos los enlaces**: los que ya se enviaron dejan de funcionar.

```
node tools/sortear.mjs <clave-del-panel> --forzar
```

## Publicar

Settings → Pages → Deploy from a branch → `main` / `/ (root)`.
