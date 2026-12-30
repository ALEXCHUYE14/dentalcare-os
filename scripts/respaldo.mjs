// Respaldo completo: base de datos + cuentas de acceso + radiografías, fotos y logo.
// Uso:  npm run respaldo            (guarda en la carpeta respaldos/)
//       npm run respaldo -- --destino="E:\Respaldos"
// Solo lee del sistema: no modifica nada en Supabase.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Aviso, BUCKETS, FORMATO, RAIZ, VERSION, conectar, crearSupabase, ejecutar, id, leerConfig, sha256 } from './comun.mjs';

const PARALELO = 4;

async function leerBase(db) {
  await db.query('begin transaction isolation level repeatable read read only'); // foto única y coherente
  try {
    const filas = async (tabla) => (await db.query(`select coalesce(json_agg(t), '[]')::text as j from ${tabla} t`)).rows[0].j;
    const { rows } = await db.query(`select tablename from pg_tables where schemaname = 'public' order by tablename`);
    if (!rows.some((r) => r.tablename === 'patients')) throw new Aviso('Esa base de datos no es de DentalCare OS (no existe la tabla de pacientes).');
    const tablas = [];
    const conteo = {};
    for (const { tablename } of rows) {
      const j = await filas(`public.${id(tablename)}`);
      conteo[tablename] = JSON.parse(j).length;
      tablas.push(`${JSON.stringify(tablename)}:${j}`);
    }
    const usuarios = await filas('auth.users');
    const identidades = await filas('auth.identities');
    const archivos = (
      await db.query(
        `select bucket_id as bucket, name as ruta, metadata ->> 'mimetype' as tipo from storage.objects
          where bucket_id = any ($1) order by bucket_id, name`,
        [BUCKETS],
      )
    ).rows;
    return { tablas: `{${tablas.join(',\n')}}`, auth: `{"users":${usuarios},"identities":${identidades}}`, archivos, conteo };
  } finally {
    await db.query('rollback');
  }
}

async function bajarArchivos(supabase, archivos, carpeta) {
  const fallos = [];
  let siguiente = 0;
  await mkdir(carpeta, { recursive: true });
  await Promise.all(
    Array.from({ length: PARALELO }, async () => {
      while (siguiente < archivos.length) {
        const i = siguiente++;
        const a = archivos[i];
        // Nombre local propio: la ruta original va en el manifiesto y nunca decide dónde se escribe
        const local = `${String(i + 1).padStart(6, '0')}-${a.ruta.split('/').pop().replace(/[^\w.-]/g, '_').slice(-80)}`;
        const { data, error } = await supabase.storage.from(a.bucket).download(a.ruta);
        if (error || !data) {
          fallos.push(`${a.bucket}/${a.ruta}: ${error?.message ?? 'sin contenido'}`);
          continue;
        }
        const bytes = Buffer.from(await data.arrayBuffer());
        await writeFile(join(carpeta, local), bytes);
        Object.assign(a, { local, bytes: bytes.length, sha256: sha256(bytes) });
      }
    }),
  );
  return fallos;
}

ejecutar(async () => {
  const { values } = parseArgs({ options: { destino: { type: 'string' } } });
  const config = leerConfig();
  const creado = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const nombre = `respaldo-${creado.getFullYear()}-${p(creado.getMonth() + 1)}-${p(creado.getDate())}_${p(creado.getHours())}${p(creado.getMinutes())}${p(creado.getSeconds())}`;
  const destino = join(resolve(values.destino ?? join(RAIZ, 'respaldos')), nombre);
  const temporal = `${destino}.incompleto`;

  console.log('Leyendo la base de datos…');
  const db = await conectar(config.db);
  let base;
  try {
    base = await leerBase(db);
  } finally {
    await db.end();
  }

  await mkdir(temporal, { recursive: true });
  const datos = `{"formato":"${FORMATO}","version":${VERSION},"creado":"${creado.toISOString()}","proyecto":${JSON.stringify(config.url)},\n"tablas":${base.tablas},\n"auth":${base.auth}}`;
  await writeFile(join(temporal, 'datos.json'), datos);

  console.log(`Descargando ${base.archivos.length} archivo(s)…`);
  const fallos = await bajarArchivos(crearSupabase(config), base.archivos, join(temporal, 'archivos'));
  if (fallos.length) {
    throw new Aviso(`No se pudieron descargar ${fallos.length} archivo(s). El respaldo quedó INCOMPLETO en ${temporal}\n- ${fallos.slice(0, 10).join('\n- ')}`);
  }
  await writeFile(
    join(temporal, 'manifiesto.json'),
    JSON.stringify({ formato: FORMATO, version: VERSION, creado: creado.toISOString(), proyecto: config.url, datos_sha256: sha256(datos), conteo: base.conteo, archivos: base.archivos }, null, 2),
  );
  await rename(temporal, destino);

  console.log(`\nRespaldo completo en: ${destino}`);
  console.log(`Pacientes: ${base.conteo.patients} · Presupuestos: ${base.conteo.treatments} · Pagos: ${base.conteo.payments} · Archivos: ${base.archivos.length}`);
  console.log('Contiene datos de salud: guárdalo en un lugar seguro y con una segunda copia fuera de este equipo.');
});
