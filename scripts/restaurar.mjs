// Restaura un respaldo hecho con respaldo.mjs o descargado desde Configuración → Respaldo.
// Uso:  npm run restaurar -- "respaldos/respaldo-AAAA-MM-DD_HHMMSS" --simular   (prueba, no guarda nada)
//       npm run restaurar -- "respaldos/respaldo-AAAA-MM-DD_HHMMSS"
//       … --reemplazar   si la base de destino ya tiene pacientes: BORRA lo actual y pone lo del respaldo
// La base se restaura en una sola transacción: o queda completa o no cambia nada.
import { readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Aviso, BUCKETS, FORMATO, VERSION, columnas, conectar, crearSupabase, ejecutar, id, leerConfig, sha256 } from './comun.mjs';

const LOTE = 500;

async function abrir(ruta) {
  const info = await stat(ruta).catch(() => null);
  if (!info) throw new Aviso(`No existe: ${ruta}`);
  const texto = await readFile(info.isDirectory() ? join(ruta, 'datos.json') : ruta, 'utf8').catch(() => {
    throw new Aviso('La carpeta no contiene datos.json.');
  });
  let manifiesto = null;
  if (info.isDirectory()) {
    manifiesto = JSON.parse(
      await readFile(join(ruta, 'manifiesto.json'), 'utf8').catch(() => {
        throw new Aviso('Falta manifiesto.json: el respaldo quedó incompleto.');
      }),
    );
    if (sha256(texto) !== manifiesto.datos_sha256) throw new Aviso('datos.json está dañado o fue modificado (no coincide su huella).');
    for (const a of manifiesto.archivos) {
      if (!BUCKETS.includes(a.bucket) || basename(a.local) !== a.local) throw new Aviso('El manifiesto tiene rutas no válidas.');
      const bytes = await readFile(join(ruta, 'archivos', a.local)).catch(() => null);
      if (!bytes || sha256(bytes) !== a.sha256) throw new Aviso(`Falta o está dañado el archivo ${a.local}.`);
    }
  }
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Aviso('El archivo está dañado o incompleto.');
  }
  if (datos.formato !== FORMATO || !Array.isArray(datos.tablas?.patients)) throw new Aviso('El archivo no es un respaldo de DentalCare OS.');
  if (datos.version !== VERSION) throw new Aviso(`Versión de respaldo no compatible (${datos.version}).`);
  return { datos, manifiesto };
}

async function insertar(db, esquema, tabla, filas, conflicto = '') {
  if (!filas.length) return;
  const destino = await columnas(db, esquema, tabla);
  const { rows } = await db.query('select column_name from information_schema.columns where table_schema = $1 and table_name = $2', [esquema, tabla]);
  const existentes = new Set(rows.map((r) => r.column_name));
  const faltan = Object.keys(filas[0]).filter((c) => !existentes.has(c));
  // En auth manda Supabase: si retira una columna suya no es un dato de la clínica
  if (faltan.length && esquema === 'public') throw new Aviso(`En ${tabla} faltan columnas (${faltan.join(', ')}). Aplica todas las migraciones antes de restaurar.`);
  const cols = destino.filter((c) => c in filas[0]).map(id).join(', ');
  const t = `${id(esquema)}.${id(tabla)}`;
  for (let i = 0; i < filas.length; i += LOTE) {
    await db.query(`insert into ${t} (${cols}) overriding system value select ${cols} from json_populate_recordset(null::${t}, $1::json) ${conflicto}`, [
      JSON.stringify(filas.slice(i, i + LOTE)),
    ]);
  }
}

/** Con los triggers en pausa tampoco se validan las relaciones: se comprueban aquí. */
async function comprobarRelaciones(db) {
  const { rows } = await db.query(`
    select c.conrelid::regclass::text as hija, c.confrelid::regclass::text as madre, a.attname as col, b.attname as ref
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
     where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) = 1`);
  for (const r of rows) {
    const q = await db.query(`select count(*)::int as n from ${r.hija} h where h.${id(r.col)} is not null
      and not exists (select 1 from ${r.madre} m where m.${id(r.ref)} = h.${id(r.col)})`);
    if (!q.rows[0].n) continue;
    if (r.hija.endsWith('profiles')) {
      throw new Aviso(
        `${q.rows[0].n} usuario(s) del respaldo no tienen cuenta de acceso en este proyecto. La copia descargada desde la web no incluye cuentas: usa un respaldo completo (npm run respaldo).`,
      );
    }
    throw new Aviso(`El respaldo es incoherente: ${q.rows[0].n} registro(s) de ${r.hija}.${r.col} apuntan a datos que no existen.`);
  }
}

async function restaurarBase(db, datos, { reemplazar, simular, url }) {
  const tablas = Object.keys(datos.tablas);
  await db.query('begin');
  try {
    const { rows } = await db.query(`select tablename from pg_tables where schemaname = 'public'`);
    const hay = new Set(rows.map((r) => r.tablename));
    const faltan = tablas.filter((t) => !hay.has(t));
    if (faltan.length) throw new Aviso(`Faltan tablas en el destino (${faltan.join(', ')}). Ejecuta schema.sql y todas las migraciones.`);

    const actuales = (await db.query('select count(*)::int as n from public.patients')).rows[0].n;
    if (actuales && !reemplazar) {
      throw new Aviso(`El destino ya tiene ${actuales} paciente(s). Haz primero un respaldo y agrega --reemplazar para sustituir TODO por lo del respaldo.`);
    }

    // Sin triggers: ni auditoría falsa, ni fechas o autores cambiados, ni saldos recalculados
    await db.query('set local session_replication_role = replica');

    if (datos.auth) {
      const choque = await db.query(
        `select u.email from auth.users u join json_populate_recordset(null::auth.users, $1::json) r on lower(r.email) = lower(u.email) and r.id <> u.id`,
        [JSON.stringify(datos.auth.users)],
      );
      if (choque.rows.length) {
        throw new Aviso(`El correo ${choque.rows[0].email} ya está registrado en el destino con otra cuenta. Elimínala en Supabase → Authentication → Users y repite.`);
      }
      await insertar(db, 'auth', 'users', datos.auth.users, 'on conflict (id) do nothing');
      await insertar(db, 'auth', 'identities', datos.auth.identities, 'on conflict do nothing');
    }

    await db.query(`truncate ${tablas.map((t) => `public.${id(t)}`).join(', ')}`);
    for (const t of tablas) await insertar(db, 'public', t, datos.tablas[t]);

    // Cuentas creadas después del respaldo: quedan pendientes, no sin perfil
    await db.query(`insert into public.profiles (id, full_name, email, role, active)
      select u.id, coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)), u.email, 'asistente', false
        from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)`);

    // Logo y QR guardan la dirección completa del proyecto
    if (datos.proyecto && datos.proyecto !== url) {
      await db.query(`update public.tenants_config set logo_url = replace(logo_url, $1, $2), payment_qr_url = replace(payment_qr_url, $1, $2)`, [datos.proyecto, url]);
    }

    // La numeración continúa donde iba
    const ident = await db.query(`select table_name as t, column_name as c from information_schema.columns
      where table_schema = 'public' and is_identity = 'YES' and table_name = any ($1)`, [tablas]);
    for (const { t, c } of ident.rows) {
      await db.query(`select setval(pg_get_serial_sequence($1, $2), coalesce(max(${id(c)}), 1), max(${id(c)}) is not null) from public.${id(t)}`, [`public.${id(t)}`, c]);
    }

    await comprobarRelaciones(db);
    for (const t of tablas) {
      if (t === 'profiles') continue; // puede sumar las cuentas pendientes de arriba
      const n = (await db.query(`select count(*)::int as n from public.${id(t)}`)).rows[0].n;
      if (n !== datos.tablas[t].length) throw new Aviso(`Se esperaban ${datos.tablas[t].length} registros en ${t} y hay ${n}.`);
    }
    if (!(await db.query(`select 1 from public.profiles where role = 'admin' and active`)).rows.length) {
      throw new Aviso('El respaldo no tiene ningún administrador activo.');
    }
    await db.query(simular ? 'rollback' : 'commit');
  } catch (e) {
    await db.query('rollback').catch(() => undefined);
    throw e;
  }
}

ejecutar(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { simular: { type: 'boolean', default: false }, reemplazar: { type: 'boolean', default: false } },
  });
  if (positionals.length !== 1) throw new Aviso('Indica el respaldo:  npm run restaurar -- "carpeta-del-respaldo" --simular');
  const ruta = resolve(positionals[0]);
  const config = leerConfig();
  console.log('Comprobando el respaldo…');
  const { datos, manifiesto } = await abrir(ruta);
  console.log(`Respaldo del ${new Date(datos.creado).toLocaleString('es-PE')} · ${datos.tablas.patients.length} paciente(s)`);
  console.log(`Destino: ${config.url}`);

  const db = await conectar(config.db);
  try {
    await restaurarBase(db, datos, { ...values, url: config.url });
  } finally {
    await db.end();
  }
  if (values.simular) {
    console.log('\nSimulación correcta: el respaldo se puede restaurar. No se guardó ningún cambio.');
    return;
  }
  console.log('Base de datos restaurada.');

  if (!manifiesto) {
    console.log('Esta copia no incluye radiografías ni fotos: solo se restauraron los datos.');
    return;
  }
  const supabase = crearSupabase(config);
  const fallos = [];
  for (const a of manifiesto.archivos) {
    const bytes = await readFile(join(ruta, 'archivos', a.local));
    const { error } = await supabase.storage.from(a.bucket).upload(a.ruta, bytes, { contentType: a.tipo ?? undefined, upsert: true });
    if (error) fallos.push(`${a.bucket}/${a.ruta}: ${error.message}`);
  }
  if (fallos.length) throw new Aviso(`Los datos están restaurados, pero fallaron ${fallos.length} archivo(s). Repite el comando con --reemplazar.\n- ${fallos.slice(0, 10).join('\n- ')}`);
  console.log(`Archivos restaurados: ${manifiesto.archivos.length}\n\nRestauración completa.`);
});
