/* ══════════════════════════════════════════════════════════════════
   FACTURACIÓN ELECTRÓNICA SUNAT (MAFC Facturación)
   ══════════════════════════════════════════════════════════════════
   La app NUNCA habla directo con MAFC Facturación ni conoce su API key: todo
   pasa por la Edge Function `emitir-comprobante` (supabase/functions/), que
   valida la sesión y lee el monto del pago en la base de datos.

   Se activa por instalación con  VITE_FACTURACION_ELECTRONICA=1  (.env.local y Vercel).
   Sin ella, el sistema funciona exactamente como antes.
   ══════════════════════════════════════════════════════════════════ */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as supabaseTipado } from '../lib/supabase';
import type { Tone } from '../utils/constants';

// La tabla no está en los tipos generados: cliente sin tipar solo en este módulo.
const supabase = supabaseTipado as unknown as SupabaseClient;

export const FACTURACION_ACTIVA = String(import.meta.env.VITE_FACTURACION_ELECTRONICA ?? '') === '1';

export type TipoComprobante = 'boleta' | 'factura';
export type TipoDocCliente = 'DNI' | 'RUC' | 'CE' | 'PASAPORTE';

export interface ComprobanteElectronico {
  id: string;
  payment_id: string | null;
  payment_number: number | null;
  api_id: string;
  tipo_doc: '01' | '03';
  numero: string;
  estado: string;
  sunat_codigo: string | null;
  sunat_descripcion: string | null;
  cliente_tipo_doc: string | null;
  cliente_numero: string | null;
  cliente_nombre: string | null;
  total: number | string;
  enlace_pdf: string | null;
  enlace_ticket: string | null;
  anulacion: { estado?: string; motivo?: string; descripcion?: string | null } | null;
  emitido_por_nombre: string | null;
  created_at: string;
}

export const NOMBRE_TIPO: Record<string, string> = { '01': 'Factura', '03': 'Boleta' };

export const ESTADOS: Record<string, { label: string; tone: Tone }> = {
  pendiente: { label: 'Enviando a SUNAT', tone: 'amber' },
  aceptado: { label: 'Aceptado por SUNAT', tone: 'teal' },
  observado: { label: 'Aceptado con observaciones', tone: 'teal' },
  rechazado: { label: 'Rechazado por SUNAT', tone: 'rose' },
  error: { label: 'Error al enviar', tone: 'rose' },
  anulado: { label: 'Anulado ante SUNAT', tone: 'slate' },
};

/** Vigente en SUNAT y sin baja pedida: impide borrar el pago. */
export function comprobanteVigente(c: ComprobanteElectronico | null | undefined): boolean {
  if (!c || ['anulado', 'rechazado', 'error'].includes(c.estado)) return false;
  return !['pendiente', 'en_proceso', 'aceptado'].includes(c.anulacion?.estado ?? '');
}

export function anulacionEnCurso(c: ComprobanteElectronico | null | undefined): boolean {
  return ['pendiente', 'en_proceso'].includes(c?.anulacion?.estado ?? '');
}

async function invocar(body: Record<string, unknown>): Promise<ComprobanteElectronico | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const limite = new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new Error('El servicio de facturación no respondió (revisa internet).')), 35000);
    });
    const { data, error } = await Promise.race([supabase.functions.invoke('emitir-comprobante', { body }), limite]);
    if (error) {
      let mensaje = error.message;
      try {
        const cuerpo = await (error as { context?: Response }).context?.json?.();
        if (cuerpo?.mensaje) mensaje = cuerpo.mensaje;
      } catch {
        /* sin cuerpo */
      }
      if (/Failed to send a request|FunctionsFetchError/i.test(mensaje)) {
        mensaje = 'No se pudo llamar a la función de facturación (¿está desplegada?).';
      }
      throw new Error(mensaje);
    }
    if (!data?.ok) throw new Error(data?.mensaje || 'No se pudo completar la operación');
    return (data.comprobante ?? null) as ComprobanteElectronico | null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function emitirComprobante(
  paymentId: string,
  tipo: TipoComprobante,
  cliente: { tipo: TipoDocCliente; numero: string; razon_social: string } | null,
) {
  return invocar({ accion: 'emitir', payment_id: paymentId, tipo, cliente });
}

export function consultarComprobante(paymentId: string) {
  return invocar({ accion: 'consultar', payment_id: paymentId });
}

export function anularComprobante(paymentId: string, motivo = 'Anulación del pago') {
  return invocar({ accion: 'anular', payment_id: paymentId, motivo });
}

/** Comprobantes de varios pagos → { [payment_id]: comprobante } */
export async function comprobantesDePagos(paymentIds: string[]): Promise<Record<string, ComprobanteElectronico>> {
  const ids = [...new Set(paymentIds.filter(Boolean))];
  if (!FACTURACION_ACTIVA || !ids.length) return {};
  const { data, error } = await supabase.from('comprobantes_electronicos').select('*').in('payment_id', ids);
  if (error) return {}; // migración aún no ejecutada: se comporta como "sin comprobantes"
  const out: Record<string, ComprobanteElectronico> = {};
  for (const c of (data ?? []) as ComprobanteElectronico[]) if (c.payment_id) out[c.payment_id] = c;
  return out;
}

/** Documento del paciente para prellenar la boleta. */
export async function documentoPaciente(patientId: string) {
  const { data } = await supabase
    .from('patients')
    .select('document_type, document_number, first_name, last_name, email')
    .eq('id', patientId)
    .maybeSingle();
  return data as
    | { document_type: string | null; document_number: string | null; first_name: string; last_name: string; email: string | null }
    | null;
}

export function enlaceWhatsapp(c: ComprobanteElectronico, telefono?: string | null): string {
  const texto = `${NOMBRE_TIPO[c.tipo_doc] ?? 'Comprobante'} electrónica ${c.numero} · S/ ${Number(c.total).toFixed(2)}\n${c.enlace_pdf ?? ''}`;
  const num = String(telefono ?? '').replace(/\D/g, '');
  const destino = /^9\d{8}$/.test(num) ? `51${num}` : '';
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}
