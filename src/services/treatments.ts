import { supabase, toAppError, unwrap } from '../lib/supabase';
import type {
  Payment,
  PaymentMethod,
  Procedure,
  Treatment,
  TreatmentHeaderInput,
  TreatmentHistoryItem,
  TreatmentItem,
  TreatmentStatus,
} from '../types';

const PATIENT_FIELDS = 'id,first_name,last_name,phone,document_number,email,address';
const T_SELECT = `*, patient:patients(${PATIENT_FIELDS}), doctor:profiles!treatments_doctor_id_fkey(id,full_name)`;

export interface TreatmentQuery {
  patientId?: string;
  status?: TreatmentStatus | '';
  search?: string;
  page?: number;
  pageSize?: number;
}

export async function listTreatments({ patientId, status, search = '', page = 1, pageSize = 15 }: TreatmentQuery = {}) {
  const term = search.replace(/[,()%*\\:]/g, ' ').trim();
  const select = term ? T_SELECT.replace('patient:patients(', 'patient:patients!inner(') : T_SELECT;
  let q = supabase.from('treatments').select(select, { count: 'exact' }).order('created_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  if (status) q = q.eq('status', status);
  if (term) {
    for (const w of term.split(/\s+/)) {
      q = q.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%,document_number.ilike.%${w}%`, {
        referencedTable: 'patients',
      });
    }
  }
  const from = (page - 1) * pageSize;
  const { data, error, count } = await q.range(from, from + pageSize - 1);
  if (error) throw toAppError(error);
  return { rows: (data ?? []) as unknown as Treatment[], total: count ?? 0 };
}

export async function getTreatment(id: string): Promise<Treatment> {
  return unwrap<Treatment>(
    await supabase
      .from('treatments')
      .select(`${T_SELECT}, items:treatment_items(*), payments(*, receiver:profiles!payments_received_by_fkey(full_name))`)
      .eq('id', id)
      .order('sort_order', { referencedTable: 'treatment_items' })
      .order('paid_at', { referencedTable: 'payments' })
      .single(),
  );
}

/** Crea o actualiza el presupuesto con sus ítems en una sola transacción: o se guarda todo o nada. */
export async function saveTreatment(header: TreatmentHeaderInput, items: TreatmentItem[], id?: string): Promise<string> {
  return unwrap<string>(
    await supabase.rpc('save_treatment', {
      p_header: header,
      p_items: items.map((i) => ({
        id: i.id ?? null,
        tooth_number: i.tooth_number,
        description: i.description.trim(),
        quantity: i.quantity,
        unit_price: i.unit_price,
      })),
      p_id: id ?? null,
    }),
  );
}

export async function setTreatmentStatus(id: string, status: TreatmentStatus): Promise<void> {
  // .single(): si los permisos impiden el cambio no hay fila y se informa, en vez de fallar en silencio
  unwrap(await supabase.from('treatments').update({ status }).eq('id', id).select('id').single());
}

export async function toggleItemDone(itemId: string, done: boolean): Promise<void> {
  unwrap(await supabase.from('treatment_items').update({ done }).eq('id', itemId).select('id').single());
}

/** Procedimientos realizados y pendientes de todos los planes del paciente. */
export async function getTreatmentHistory(patientId: string): Promise<TreatmentHistoryItem[]> {
  return unwrap<TreatmentHistoryItem[]>(await supabase.rpc('get_treatment_history', { p_patient: patientId }));
}

export interface PaymentInput {
  treatment_id: string;
  patient_id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
}

export async function addPayment(input: PaymentInput): Promise<Payment> {
  return unwrap<Payment>(
    await supabase
      .from('payments')
      .insert(input)
      .select('*, receiver:profiles!payments_received_by_fkey(full_name)')
      .single(),
  );
}

export async function deletePayment(id: string): Promise<void> {
  const { error } = await supabase.from('payments').delete().eq('id', id);
  if (error) throw toAppError(error);
}

export async function listPayments({ from, to, method }: { from: Date; to: Date; method?: PaymentMethod | '' }) {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error('Indica las fechas “Desde” y “Hasta”.');
  // La API entrega como máximo 1000 filas por petición: sin paginar, los totales saldrían incompletos
  const PAGE = 1000;
  const all: Payment[] = [];
  for (;;) {
    let q = supabase
      .from('payments')
      .select('*, patient:patients(id,first_name,last_name), treatment:treatments(id,number,title)')
      .gte('paid_at', from.toISOString())
      .lt('paid_at', to.toISOString())
      .order('paid_at', { ascending: false })
      .order('number', { ascending: false });
    if (method) q = q.eq('method', method);
    const rows = unwrap<Payment[]>(await q.range(all.length, all.length + PAGE - 1));
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

// ----- Catálogo de procedimientos -----
export async function listProcedures(includeInactive = false): Promise<Procedure[]> {
  let q = supabase.from('procedures').select('*').order('category').order('name');
  if (!includeInactive) q = q.eq('active', true);
  return unwrap<Procedure[]>(await q);
}

export async function saveProcedure(p: Partial<Procedure> & { name: string }): Promise<Procedure> {
  const payload = { name: p.name.trim(), category: p.category?.trim() || null, default_price: p.default_price ?? 0, active: p.active ?? true };
  if (p.id) return unwrap<Procedure>(await supabase.from('procedures').update(payload).eq('id', p.id).select().single());
  return unwrap<Procedure>(await supabase.from('procedures').insert(payload).select().single());
}

export async function deleteProcedure(id: string): Promise<void> {
  const { error } = await supabase.from('procedures').delete().eq('id', id);
  if (error) throw toAppError(error);
}
