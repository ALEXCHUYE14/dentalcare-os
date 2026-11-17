/* Boleta / Factura electrónica SUNAT de un pago (abono). Ver services/facturacion.ts */
import { useEffect, useState } from 'react';
import { Building2, CircleAlert, FileText, Printer, RotateCw, Send, ShieldX } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import {
  ESTADOS,
  NOMBRE_TIPO,
  anulacionEnCurso,
  anularComprobante,
  comprobanteVigente,
  consultarComprobante,
  documentoPaciente,
  emitirComprobante,
  enlaceWhatsapp,
  type ComprobanteElectronico,
  type TipoComprobante,
  type TipoDocCliente,
} from '../../services/facturacion';
import type { Payment } from '../../types';
import { cn, docNumber, money } from '../../utils/format';
import { Button } from '../ui/Button';
import { Field, Input, Select } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Badge } from '../ui/Primitives';

const RUC = /^(10|15|16|17|20)\d{9}$/;

export function ComprobanteModal({
  payment,
  comprobante,
  phone,
  canAnular,
  onClose,
  onChanged,
  onSinComprobante,
}: {
  payment: Payment | null;
  comprobante: ComprobanteElectronico | null;
  phone?: string | null;
  canAnular: boolean;
  onClose: () => void;
  onChanged: (c: ComprobanteElectronico) => void;
  /** "Solo recibo interno": abre el recibo de siempre. */
  onSinComprobante?: () => void;
}) {
  const toast = useToast();
  const [tipo, setTipo] = useState<TipoComprobante>('boleta');
  const [tipoDoc, setTipoDoc] = useState<TipoDocCliente>('DNI');
  const [numero, setNumero] = useState('');
  const [nombre, setNombre] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [error, setError] = useState('');

  const c = comprobante;
  const total = Number(payment?.amount ?? 0);

  // Prellenar con el documento del paciente
  useEffect(() => {
    if (!payment || c) return;
    setTipo('boleta');
    setError('');
    setNumero('');
    setNombre('');
    setTipoDoc('DNI');
    let vivo = true;
    void documentoPaciente(payment.patient_id).then((p) => {
      if (!vivo || !p) return;
      const t = String(p.document_type ?? 'DNI').toUpperCase();
      setTipoDoc(t.includes('RUC') ? 'RUC' : t.includes('CE') || t.includes('EXTRANJ') ? 'CE' : t.includes('PAS') ? 'PASAPORTE' : 'DNI');
      setNumero(p.document_number ?? '');
      setNombre(`${p.first_name} ${p.last_name}`.trim());
    });
    return () => {
      vivo = false;
    };
  }, [payment, c]);

  // Mientras SUNAT no responde, se consulta unas veces
  const esperando = c?.estado === 'pendiente' || anulacionEnCurso(c);
  useEffect(() => {
    if (!esperando || !payment) return;
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      try {
        const nuevo = await consultarComprobante(payment.id);
        if (nuevo) onChanged(nuevo);
      } catch {
        /* reintenta */
      }
      if (n >= 6) clearInterval(t);
    }, 4000);
    return () => clearInterval(t);
  }, [esperando, payment, onChanged]);

  // Validación local (la función vuelve a validar todo en el servidor)
  const tipoEfectivo: TipoDocCliente = tipo === 'factura' ? 'RUC' : tipoDoc;
  const doc = tipoEfectivo === 'CE' || tipoEfectivo === 'PASAPORTE' ? numero.trim().toUpperCase() : numero.replace(/\D/g, '');
  const montoAlto = tipo === 'boleta' && total >= 700;
  const docValido =
    tipoEfectivo === 'RUC'
      ? RUC.test(doc)
      : doc === ''
        ? !montoAlto
        : tipoEfectivo === 'DNI'
          ? /^\d{8}$/.test(doc)
          : /^[A-Z0-9]{6,12}$/.test(doc);
  const listo = docValido && (doc === '' || nombre.trim().length >= 3);

  const emitir = async () => {
    if (!payment || !listo) return;
    setEnviando(true);
    setError('');
    try {
      const nuevo = await emitirComprobante(payment.id, tipo, doc ? { tipo: tipoEfectivo, numero: doc, razon_social: nombre.trim() } : null);
      if (nuevo) onChanged(nuevo);
      toast.success(`${tipo === 'factura' ? 'Factura' : 'Boleta'} ${nuevo?.numero ?? ''} emitida`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo emitir');
    } finally {
      setEnviando(false);
    }
  };

  const actualizar = async () => {
    if (!payment) return;
    setConsultando(true);
    try {
      const nuevo = await consultarComprobante(payment.id);
      if (nuevo) onChanged(nuevo);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo consultar');
    } finally {
      setConsultando(false);
    }
  };

  const anular = async () => {
    if (!payment || !c) return;
    if (!window.confirm(`¿Anular ${NOMBRE_TIPO[c.tipo_doc]?.toLowerCase() ?? 'el comprobante'} ${c.numero} ante SUNAT? El pago se mantiene.`)) return;
    setAnulando(true);
    try {
      const nuevo = await anularComprobante(payment.id);
      if (nuevo) onChanged(nuevo);
      toast.success('Baja enviada a SUNAT');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo anular');
    } finally {
      setAnulando(false);
    }
  };

  const abrir = (url: string | null) => {
    if (url) window.open(url, '_blank', 'noopener');
  };

  const estado = c ? (ESTADOS[c.estado] ?? { label: c.estado, tone: 'slate' as const }) : null;

  return (
    <Modal
      open={!!payment}
      onClose={onClose}
      size="sm"
      title="Comprobante electrónico"
      subtitle={payment ? `${docNumber('R', payment.number)} · ${money(total)}` : undefined}
      footer={
        c ? (
          <Button variant="secondary" onClick={onClose}>
            Listo
          </Button>
        ) : (
          <>
            {onSinComprobante && (
              <Button variant="ghost" onClick={onSinComprobante}>
                Solo recibo interno
              </Button>
            )}
            <Button variant="success" icon={<Send />} loading={enviando} disabled={!listo} onClick={() => void emitir()}>
              Emitir {tipo}
            </Button>
          </>
        )
      }
    >
      {c && estado ? (
        <div className="space-y-4">
          <div className="text-center">
            <p className="text-xs text-slate-500">{NOMBRE_TIPO[c.tipo_doc]} electrónica</p>
            <p className="text-2xl font-semibold tracking-wide text-slate-900">{c.numero}</p>
            <p className="text-sm text-slate-500">
              {c.cliente_nombre}
              {c.cliente_numero && c.cliente_numero !== '-' ? ` · ${c.cliente_numero}` : ''}
            </p>
            <div className="mt-2">
              <Badge tone={estado.tone}>{estado.label}</Badge>
            </div>
          </div>

          {['rechazado', 'error'].includes(c.estado) && c.sunat_descripcion && (
            <p className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
              <CircleAlert className="h-4 w-4 shrink-0" /> {c.sunat_descripcion}
            </p>
          )}
          {anulacionEnCurso(c) && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-700">Baja en proceso ante SUNAT…</p>}

          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" icon={<Printer />} disabled={!c.enlace_ticket} onClick={() => abrir(c.enlace_ticket)}>
              Ticket
            </Button>
            <Button variant="secondary" icon={<FileText />} disabled={!c.enlace_pdf} onClick={() => abrir(c.enlace_pdf)}>
              PDF A4
            </Button>
            <Button variant="secondary" disabled={!c.enlace_pdf} onClick={() => abrir(enlaceWhatsapp(c, phone))}>
              WhatsApp
            </Button>
            <Button variant="secondary" icon={<RotateCw />} loading={consultando} onClick={() => void actualizar()}>
              Estado SUNAT
            </Button>
          </div>

          {canAnular && comprobanteVigente(c) && (
            <Button variant="ghost" className="w-full text-rose-600" icon={<ShieldX />} loading={anulando} onClick={() => void anular()}>
              Anular ante SUNAT
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['boleta', 'factura'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTipo(t);
                  setError('');
                  // Si el documento prellenado del paciente no es RUC, la factura empieza en blanco
                  if (t === 'factura' && !RUC.test(numero.replace(/\D/g, ''))) {
                    setNumero('');
                    setNombre('');
                  }
                }}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 text-sm font-semibold transition',
                  tipo === t ? 'border-sky-600 bg-sky-50 text-sky-700' : 'border-slate-200 text-slate-600 hover:border-slate-300',
                )}
              >
                {t === 'boleta' ? <FileText className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                {t === 'boleta' ? 'Boleta' : 'Factura'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {tipo === 'boleta' && (
              <Field label="Documento">
                <Select value={tipoDoc} onChange={(e) => setTipoDoc(e.target.value as TipoDocCliente)}>
                  <option value="DNI">DNI</option>
                  <option value="RUC">RUC</option>
                  <option value="CE">C. extranjería</option>
                  <option value="PASAPORTE">Pasaporte</option>
                </Select>
              </Field>
            )}
            <div className={tipo === 'boleta' ? 'col-span-2' : 'col-span-3'}>
              <Field
                label={tipo === 'factura' ? 'RUC de la empresa' : 'Número'}
                hint={tipo === 'boleta' ? (montoAlto ? 'Obligatorio desde S/ 700' : 'Vacío = clientes varios') : undefined}
              >
                <Input value={numero} maxLength={12} onChange={(e) => setNumero(e.target.value)} placeholder={tipo === 'factura' ? '20123456789' : ''} />
              </Field>
            </div>
          </div>

          {(doc !== '' || tipo === 'factura') && (
            <Field label={tipo === 'factura' ? 'Razón social' : 'Nombre del paciente o de quien paga'}>
              <Input value={nombre} maxLength={200} onChange={(e) => setNombre(e.target.value)} />
            </Field>
          )}

          {error && (
            <p className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
              <CircleAlert className="h-4 w-4 shrink-0" /> {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
