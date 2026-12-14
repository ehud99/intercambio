CREATE TABLE IF NOT EXISTS personas (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  hash TEXT NOT NULL UNIQUE -- SHA-256 del código del enlace personal
);

CREATE TABLE IF NOT EXISTS deseos (
  id INTEGER PRIMARY KEY,
  persona_id INTEGER NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
  texto TEXT NOT NULL,
  enlace TEXT,
  creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS deseos_persona ON deseos(persona_id);

-- Foto opcional de cada deseo: JPEG ya reducido por el navegador, en base64.
CREATE TABLE IF NOT EXISTS fotos (
  id TEXT PRIMARY KEY, -- UUID al azar: es lo que protege la dirección de la foto
  deseo_id INTEGER NOT NULL UNIQUE REFERENCES deseos(id) ON DELETE CASCADE,
  datos TEXT NOT NULL
);
