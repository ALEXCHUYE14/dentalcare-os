// Convierte un pago (abono) de DentalCare OS en las líneas del comprobante.
// Sin dependencias de Deno: se puede probar en Node.
//
//  · Pago único que cubre TODO el presupuesto → un ítem por procedimiento
//    (con la pieza dental), repartiendo el descuento del presupuesto.
//  · Abono parcial → una sola línea por el monto del abono, que identifica el
//    tratamiento, el recibo y el presupuesto.
// En ambos casos la suma de las líneas es EXACTAMENTE el monto del pago.

export interface ItemTratamiento {
  description: string
  tooth_number?: number | null
  quantity: number | string
  unit_price: number | string
}

export interface LineaComprobante {
  descripcion: string
  unidad: string
  cantidad: number
  precio_unitario: number
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export const docNumber = (prefijo: string, n: number) => `${prefijo}-${String(n).padStart(6, '0')}`

export function armarLineas(args: {
  monto: number | string
  pagoNumero: number
  pagosDelPresupuesto: number
  presupuesto: { number: number; title: string; total: number | string; discount: number | string }
  items: ItemTratamiento[]
}): LineaComprobante[] {
  const monto = Math.round(num(args.monto) * 100)
  if (monto <= 0) throw new Error('El pago no tiene monto para facturar.')
  const { presupuesto: p } = args
  const pagoUnicoTotal = args.pagosDelPresupuesto === 1 && monto === Math.round(num(p.total) * 100)

  if (pagoUnicoTotal) {
    const lineas = args.items
      .map((i) => {
        const cantidad = Math.max(1, Math.round(num(i.quantity)))
        const centimos = Math.round(cantidad * num(i.unit_price) * 100)
        const pieza = i.tooth_number ? ` - pieza ${i.tooth_number}` : ''
        return { descripcion: `${String(i.description).trim()}${pieza}`.slice(0, 250), cantidad, centimos }
      })
      .filter((l) => l.centimos > 0)

    const bruto = lineas.reduce((s, l) => s + l.centimos, 0)
    if (lineas.length && bruto >= monto) {
      // Descuento del presupuesto repartido en proporción; los céntimos sobrantes a la línea mayor.
      let asignado = 0
      for (const l of lineas) {
        l.centimos = Math.floor((l.centimos * monto) / bruto)
        asignado += l.centimos
      }
      const mayor = lineas.reduce((a, b) => (b.centimos > a.centimos ? b : a))
      mayor.centimos += monto - asignado

      const resultado: LineaComprobante[] = []
      for (const l of lineas) {
        if (l.centimos <= 0) continue
        const pu = Math.round((l.centimos / 100 / l.cantidad) * 10000) / 10000
        if (Math.round(l.cantidad * pu * 100) === l.centimos) {
          resultado.push({ descripcion: l.descripcion, unidad: 'ZZ', cantidad: l.cantidad, precio_unitario: pu })
        } else {
          resultado.push({ descripcion: `${l.cantidad} x ${l.descripcion}`.slice(0, 250), unidad: 'ZZ', cantidad: 1, precio_unitario: l.centimos / 100 })
        }
      }
      if (resultado.length) return resultado
    }
  }

  // Abono parcial (o presupuesto sin ítems con precio): una línea por el monto exacto
  const titulo = String(p.title || 'Tratamiento odontológico').trim()
  const descripcion = `Servicio odontológico: ${titulo} - abono ${docNumber('R', args.pagoNumero)} (presupuesto ${docNumber('P', p.number)})`
  return [{ descripcion: descripcion.slice(0, 250), unidad: 'ZZ', cantidad: 1, precio_unitario: monto / 100 }]
}

const TIPOS: Record<string, string> = { DNI: '1', RUC: '6', CE: '4', PASAPORTE: '7' }

/** Datos del cliente (paciente o quien paga) según el tipo de comprobante. */
export function validarCliente(
  tipo: 'boleta' | 'factura',
  cliente: { tipo?: string; numero?: string; razon_social?: string; email?: string } | null | undefined,
  total: number,
): { tipo_doc: string; numero: string; razon_social: string; email?: string } | null {
  const tipoDoc = String(cliente?.tipo ?? '').toUpperCase()
  const bruto = String(cliente?.numero ?? '').trim().toUpperCase()
  const numero = tipoDoc === 'CE' || tipoDoc === 'PASAPORTE' ? bruto.replace(/[^A-Z0-9]/g, '') : bruto.replace(/\D/g, '')
  const nombre = String(cliente?.razon_social ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
  const email = String(cliente?.email ?? '').trim() || undefined
  const esRuc = /^(10|15|16|17|20)\d{9}$/.test(numero)

  if (tipo === 'factura') {
    if (!esRuc) throw new Error('La factura necesita un RUC válido de 11 dígitos.')
    if (nombre.length < 3) throw new Error('Escribe la razón social.')
    return { tipo_doc: '6', numero, razon_social: nombre, email }
  }

  if (!numero) {
    if (total >= 700) throw new Error('Desde S/ 700 la boleta debe llevar el documento y nombre del paciente.')
    return null // "CLIENTES VARIOS"
  }
  if (nombre.length < 3) throw new Error('Escribe el nombre del paciente.')
  if (tipoDoc === 'CE' || tipoDoc === 'PASAPORTE') {
    if (numero.length < 6 || numero.length > 12) throw new Error('El documento de extranjería debe tener entre 6 y 12 caracteres.')
    return { tipo_doc: TIPOS[tipoDoc], numero, razon_social: nombre, email }
  }
  if (/^\d{8}$/.test(numero)) return { tipo_doc: '1', numero, razon_social: nombre, email }
  if (esRuc) return { tipo_doc: '6', numero, razon_social: nombre, email }
  throw new Error('El documento debe ser DNI (8 dígitos), RUC (11), CE o pasaporte.')
}
