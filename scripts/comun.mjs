// Funciones compartidas por respaldo.mjs y restaurar.mjs
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const RAIZ = dirname(AQUI);
export const FORMATO = 'dentalcare-respaldo';
export const VERSION = 1;
export const BUCKETS = ['clinical-files', 'branding'];

export const sha256 = (datos) => createHash('sha256').update(datos).digest('hex');
export const id = (nombre) => `"${nombre.replace(/"/g, '""')}"`;

/** Error previsto: se muestra solo el mensaje, sin detalles técnicos. */
export class Aviso extends Error {}

export function leerConfig(archivo = '.env.respaldo') {
  const ruta = join(RAIZ, archivo);
  if (existsSync(ruta)) process.loadEnvFile(ruta);
  const { RESPALDO_DB_URL: db, RESPALDO_SUPABASE_URL: url, RESPALDO_SECRET_KEY: clave } = process.env;
  if (!db || !url || !clave) throw new Aviso(`Faltan datos en ${archivo}. Copia .env.respaldo.example, complétalo y vuelve a intentarlo.`);
  return { db: db.trim(), url: url.trim().replace(/\/+$/, ''), clave: clave.trim() };
}

/** Separa la cadena a mano: las contraseñas con símbolos (@ # /) rompen el analizador de URLs. */
export function leerConexion(cadena) {
  const m = /^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/:]+):(\d+)\/([^?]+)/.exec(cadena);
  if (!m) throw new Aviso('RESPALDO_DB_URL no tiene el formato postgresql://usuario:contraseña@servidor:puerto/postgres');
  const [, user, bruta, host, port, database] = m;
  if (/^\[.*\]$/.test(bruta)) throw new Aviso('Reemplaza [YOUR-PASSWORD] por la contraseña real de la base en RESPALDO_DB_URL.');
  let password = bruta;
  try {
    password = decodeURIComponent(bruta);
  } catch {
    /* la contraseña lleva un % literal */
  }
  const local = host === 'localhost' || host === '127.0.0.1';
  return { user, password, host, port: Number(port), database, ssl: local ? false : { ca: readFileSync(join(AQUI, 'supabase-ca.crt'), 'utf8') } };
}

export async function conectar(cadena) {
  const cliente = new pg.Client({ ...leerConexion(cadena), connectionTimeoutMillis: 20_000 });
  cliente.on('error', () => undefined); // el fallo ya llega por la consulta en curso
  await cliente.connect();
  return cliente;
}

export const crearSupabase = ({ url, clave }) => createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });

/** Columnas en las que se puede escribir (excluye las calculadas por la base). */
export async function columnas(db, esquema, tabla) {
  const { rows } = await db.query(
    `select column_name from information_schema.columns
      where table_schema = $1 and table_name = $2 and is_generated = 'NEVER' order by ordinal_position`,
    [esquema, tabla],
  );
  return rows.map((r) => r.column_name);
}

export function ejecutar(principal) {
  principal().catch((e) => {
    console.error(`\nERROR: ${e.message || e.code || e}`);
    if (!(e instanceof Aviso) && e.detail) console.error(e.detail);
    process.exitCode = 1;
  });
}
