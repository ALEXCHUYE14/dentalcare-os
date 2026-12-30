import { supabase, unwrap } from '../lib/supabase';

/** Todas las tablas del sistema. Si una migración agrega otra, hay que sumarla aquí. */
const TABLES = [
  'tenants_config',
  'profiles',
  'chairs',
  'procedures',
  'patients',
  'appointments',
  'clinical_notes',
  'odontogram_records',
  'treatments',
  'treatment_items',
  'payments',
  'comprobantes_electronicos',
  'clinical_documents',
  'patient_files',
  'lab_orders',
  'expenses',
  'cash_sessions',
  'inventory_items',
  'inventory_movements',
  'audit_log',
] as const;

const PAGE = 1000;
type Row = { id: string | number };

async function readTable(table: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    // Avanza por id y no por posición: si alguien registra algo mientras tanto, no se salta filas
    let q = supabase.from(table).select('*').order('id').limit(PAGE);
    if (rows.length) q = q.gt('id', rows[rows.length - 1].id);
    const page = unwrap<Row[]>(await q);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/**
 * Descarga los datos en un archivo que `scripts/restaurar.mjs` sabe leer.
 * No incluye contraseñas ni las imágenes: eso solo lo guarda el respaldo completo.
 */
export async function downloadBackup(onProgress: (done: number, total: number) => void): Promise<{ patients: number }> {
  const tablas: Record<string, Row[]> = {};
  for (const [i, table] of TABLES.entries()) {
    onProgress(i, TABLES.length);
    tablas[table] = await readTable(table);
  }
  const creado = new Date().toISOString();
  const proyecto = new URL((import.meta.env.VITE_SUPABASE_URL as string).trim()).origin;
  const body = JSON.stringify({ formato: 'dentalcare-respaldo', version: 1, creado, proyecto, tablas });
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `dentalcare-datos-${creado.slice(0, 19).replace(/[T:]/g, '-')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { patients: tablas.patients.length };
}
