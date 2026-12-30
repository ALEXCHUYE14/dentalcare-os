// ══════════════════════════════════════════════════════════════════
// Edge Function: emitir-comprobante  (DentalCare OS)
// Abono / pago  ──>  MAFC Facturación  ──>  SUNAT
// ══════════════════════════════════════════════════════════════════
// POST { accion: 'emitir', payment_id, tipo: 'boleta'|'factura', cliente?: { tipo, numero, razon_social, email } }
// POST { accion: 'consultar', payment_id }
// POST { accion: 'anular', payment_id, motivo }        (solo admin)
//
// Seguridad:
//   · Solo personal con sesión y perfil ACTIVO. Emiten: admin y recepcionista
//     (los mismos que pueden cobrar). Anula ante SUNAT: solo admin.
//   · La API key de MAFC Facturación vive solo aquí, como secreto.
//   · El monto sale del pago registrado en la base de datos, nunca del navegador.
//   · Un pago = un comprobante.
//
// Secretos: MAFC_API_URL, MAFC_API_KEY (+ opcionales MAFC_SERIE_BOLETA / MAFC_SERIE_FACTURA)
// Desplegar: npx supabase functions deploy emitir-comprobante --no-verify-jwt
//   (--no-verify-jwt: la función valida ella misma la sesión, más abajo)
// ══════════════════════════════════════════════════════════════════

import { createClient } from 'npm:@supabase/supabase-js@2'
import { armarLineas, validarCliente } from './items.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const DIAS_MAXIMOS = 3

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const falla = (mensaje: string, status = 422) => json({ ok: false, mensaje }, status)
const env = (k: string, def = '') => (Deno.env.get(k) ?? def).trim()

const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

interface Usuario { id: string; nombre: string; rol: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return falla('Método no permitido', 405)

  const usuario = await usuarioDeLaSesion(req)
  if (!usuario) return falla('Inicia sesión para emitir comprobantes.', 401)

  const apiUrl = env('MAFC_API_URL').replace(/\/+$/, '')
  const apiKey = env('MAFC_API_KEY')
  if (!apiUrl || !apiKey) return falla('Falta configurar MAFC_API_URL y MAFC_API_KEY en los secretos de la Edge Function.', 500)

  let body: Record<string, any>
  try { body = await req.json() } catch { return falla('Petición inválida') }

  const pagoId = String(body.payment_id ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(pagoId)) return falla('Pago inválido')

  try {
    if (usuario.rol === 'asistente') return falla('Tu rol no tiene acceso a la información financiera.', 403)
    if (body.accion === 'consultar') return await consultar(pagoId, apiUrl, apiKey)
    if (body.accion === 'anular') return await anular(pagoId, body, usuario, apiUrl, apiKey)
    if (!['admin', 'recepcionista'].includes(usuario.rol)) return falla('Solo administración o recepción pueden emitir comprobantes.', 403)
    return await emitir(pagoId, body, usuario, apiUrl, apiKey)
  } catch (e) {
    console.error('emitir-comprobante:', e)
    return falla(e instanceof Error ? e.message : 'Error inesperado', 500)
  }
})

async function usuarioDeLaSesion(req: Request): Promise<Usuario | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token || token.split('.').length !== 3) return null
  const { data, error } = await db.auth.getUser(token)
  if (error || !data?.user) return null
  const { data: perfil } = await db.from('profiles').select('id, full_name, role, active').eq('id', data.user.id).maybeSingle()
  if (!perfil || !perfil.active) return null
  return { id: perfil.id, nombre: perfil.full_name || 'Usuario', rol: String(perfil.role) }
}

async function emitir(pagoId: string, body: Record<string, any>, usuario: Usuario, apiUrl: string, apiKey: string) {
  const { data: existente } = await db.from('comprobantes_electronicos').select('*').eq('payment_id', pagoId).maybeSingle()
  if (existente) return json({ ok: true, comprobante: existente, ya_existia: true })

  const { data: pago, error } = await db
    .from('payments')
    .select('id, number, amount, paid_at, treatment_id, patient_id')
    .eq('id', pagoId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el pago: ${error.message}`)
  if (!pago) return falla('El pago no existe.', 404)

  const dias = (Date.now() - new Date(pago.paid_at).getTime()) / 86_400_000
  if (dias > DIAS_MAXIMOS) return falla(`El pago tiene más de ${DIAS_MAXIMOS} días; emite el comprobante desde MAFC Facturación.`, 409)

  const { data: presupuesto } = await db
    .from('treatments')
    .select('id, number, title, total, discount, status')
    .eq('id', pago.treatment_id)
    .maybeSingle()
  if (!presupuesto) return falla('El presupuesto del pago no existe.', 404)
  if (presupuesto.status === 'anulado') return falla('El presupuesto está anulado.', 409)

  const [{ data: items }, { count }] = await Promise.all([
    db.from('treatment_items').select('description, tooth_number, quantity, unit_price').eq('treatment_id', presupuesto.id).order('sort_order'),
    db.from('payments').select('id', { count: 'exact', head: true }).eq('treatment_id', presupuesto.id),
  ])

  const tipo = body.tipo === 'factura' ? 'factura' : 'boleta'
  const total = Number(pago.amount) || 0
  let cliente, lineas
  try {
    cliente = validarCliente(tipo, body.cliente, total)
    lineas = armarLineas({
      monto: pago.amount,
      pagoNumero: Number(pago.number),
      pagosDelPresupuesto: count ?? 1,
      presupuesto,
      items: items ?? [],
    })
  } catch (e) {
    return falla(e instanceof Error ? e.message : String(e))
  }

  const payload: Record<string, unknown> = {
    tipo_doc: tipo === 'factura' ? '01' : '03',
    serie: tipo === 'factura' ? env('MAFC_SERIE_FACTURA', 'F001') : env('MAFC_SERIE_BOLETA', 'B001'),
    moneda: 'PEN',
    items: lineas,
  }
  if (cliente) payload.cliente = cliente

  const r = await llamarApi(`${apiUrl}/comprobantes`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `pago-${pagoId}` },
    body: JSON.stringify(payload),
  })
  if (!r.ok) return falla(r.mensaje, r.status >= 500 ? 502 : 422)

  const fila = {
    payment_id: pagoId,
    payment_number: pago.number,
    treatment_id: pago.treatment_id,
    patient_id: pago.patient_id,
    ...filaDesdeApi(r.data),
    total: r.data?.totales?.total ?? total,
    emitido_por: usuario.id,
    emitido_por_nombre: usuario.nombre,
  }

  // Índice único parcial (payment_id no nulo): se inserta; si otra pestaña ganó, se devuelve esa.
  const { data: guardado, error: errGuardar } = await db.from('comprobantes_electronicos').insert(fila).select('*').single()
  if (errGuardar) {
    const { data: otro } = await db.from('comprobantes_electronicos').select('*').eq('payment_id', pagoId).maybeSingle()
    if (otro) return json({ ok: true, comprobante: otro, ya_existia: true })
    console.error('No se guardó en comprobantes_electronicos:', errGuardar.message)
    return json({ ok: true, comprobante: fila, aviso: 'Emitido, pero no se guardó en la base de la clínica.' })
  }
  return json({ ok: true, comprobante: guardado })
}

async function consultar(pagoId: string, apiUrl: string, apiKey: string) {
  const { data: fila } = await db.from('comprobantes_electronicos').select('*').eq('payment_id', pagoId).maybeSingle()
  if (!fila) return json({ ok: true, comprobante: null })
  const r = await llamarApi(`${apiUrl}/comprobantes/${fila.api_id}`, apiKey, { method: 'GET' })
  if (!r.ok) return json({ ok: true, comprobante: fila, aviso: r.mensaje })
  return json({ ok: true, comprobante: (await actualizar(fila.id, r.data)) ?? fila })
}

async function anular(pagoId: string, body: Record<string, any>, usuario: Usuario, apiUrl: string, apiKey: string) {
  if (usuario.rol !== 'admin') return falla('Solo un administrador puede anular comprobantes.', 403)
  const { data: fila } = await db.from('comprobantes_electronicos').select('*').eq('payment_id', pagoId).maybeSingle()
  if (!fila) return json({ ok: true, comprobante: null })
  if (fila.estado === 'anulado') return json({ ok: true, comprobante: fila })

  const motivo = String(body.motivo ?? '').trim().slice(0, 100)
  const r = await llamarApi(`${apiUrl}/comprobantes/${fila.api_id}/anular`, apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ motivo: motivo.length >= 5 ? motivo : 'Anulación del pago' }),
  })
  if (!r.ok) return falla(r.mensaje, r.status >= 500 ? 502 : 422)
  return json({ ok: true, comprobante: (await actualizar(fila.id, r.data)) ?? fila })
}

function filaDesdeApi(c: any) {
  return {
    api_id: c.id,
    tipo_doc: c.tipo_doc,
    numero: c.numero,
    estado: c.estado,
    sunat_codigo: c.sunat?.codigo ?? null,
    sunat_descripcion: c.sunat?.descripcion ?? null,
    cliente_tipo_doc: c.cliente?.tipo_doc ?? null,
    cliente_numero: c.cliente?.numero ?? null,
    cliente_nombre: c.cliente?.razon_social ?? null,
    hash: c.hash ?? null,
    qr: c.qr ?? null,
    enlace_pdf: c.publico?.pdf ?? null,
    enlace_ticket: c.publico?.ticket ?? null,
    anulacion: c.anulacion ?? null,
  }
}

async function actualizar(id: string, c: any) {
  const { data } = await db
    .from('comprobantes_electronicos')
    .update({
      estado: c.estado,
      sunat_codigo: c.sunat?.codigo ?? null,
      sunat_descripcion: c.sunat?.descripcion ?? null,
      hash: c.hash ?? null,
      qr: c.qr ?? null,
      enlace_pdf: c.publico?.pdf ?? null,
      enlace_ticket: c.publico?.ticket ?? null,
      anulacion: c.anulacion ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  return data
}

async function llamarApi(url: string, apiKey: string, init: RequestInit) {
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(25_000),
    })
  } catch {
    return { ok: false as const, status: 503, mensaje: 'No se pudo conectar con el servicio de facturación. Revisa que MAFC Facturación esté encendido.', data: null }
  }
  let data: any = null
  try { data = await res.json() } catch { /* sin JSON */ }
  if (res.ok) return { ok: true as const, status: res.status, mensaje: '', data }
  const errores = data?.errors ? Object.values(data.errors).flat().join(' ') : ''
  const mensaje = errores || data?.mensaje || data?.message ||
    (res.status === 401 ? 'La API key de facturación no es válida.' : `Facturación respondió ${res.status}.`)
  return { ok: false as const, status: res.status, mensaje, data }
}
