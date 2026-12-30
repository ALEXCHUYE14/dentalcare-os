import { MessageCircle, Printer } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { usePrintFormat } from '../../hooks/usePrintFormat';
import type { Payment, Treatment } from '../../types';
import { PAYMENT_METHODS } from '../../utils/constants';
import { cn, docNumber, money, waLink } from '../../utils/format';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { PrintFormatSwitch } from '../ui/PrintFormatSwitch';
import { PrintHost } from '../ui/PrintHost';
import { TicketPageStyle } from '../ui/Ticket';
import { PrintDocument, type PrintKind } from './PrintDocument';
import { TicketDocument } from './TicketDocument';

export function PrintPreviewModal({
  open,
  onClose,
  kind,
  treatment,
  payment,
}: {
  open: boolean;
  onClose: () => void;
  kind: PrintKind;
  treatment: Treatment | null;
  payment?: Payment | null;
}) {
  const { config } = useSettings();
  const [format, setFormat] = usePrintFormat('billing', 'ticket');
  if (!open || !treatment) return null;
  const ticket = format === 'ticket';
  const Doc = ticket ? TicketDocument : PrintDocument;
  const cur = config?.currency ?? 'PEN';
  const business = config?.business_name ?? 'el consultorio';

  const message =
    kind === 'budget'
      ? `Hola ${treatment.patient?.first_name ?? ''}, le compartimos su presupuesto ${docNumber('P', treatment.number)} de ${business}: ${treatment.title}. Total ${money(
          treatment.total,
          cur,
        )}, saldo ${money(treatment.balance, cur)}.`
      : `Hola ${treatment.patient?.first_name ?? ''}, confirmamos su pago de ${money(payment?.amount, cur)} (${
          payment ? PAYMENT_METHODS[payment.method] : ''
        }) en ${business}. Recibo ${docNumber('R', payment?.number ?? 0)}.`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={kind === 'budget' ? 'Vista previa del presupuesto' : 'Vista previa del recibo'}
      subtitle={ticket ? 'Elige tu tiquetera, con escala al 100 %' : 'Usa “Imprimir / PDF” y elige “Guardar como PDF” para exportar'}
      bodyClassName="bg-slate-100 p-3 sm:p-6"
      footer={
        <>
          {treatment.patient?.phone && (
            <a href={waLink(treatment.patient.phone, message)} target="_blank" rel="noreferrer" className="mr-auto">
              <Button variant="secondary" icon={<MessageCircle />}>
                WhatsApp
              </Button>
            </a>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
          <Button icon={<Printer />} onClick={() => window.print()}>
            {ticket ? 'Imprimir ticket' : 'Imprimir / PDF'}
          </Button>
        </>
      }
    >
      <PrintFormatSwitch value={format} onChange={setFormat} />
      <div className={cn('overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-slate-200', ticket && 'mx-auto max-w-[80mm] py-4')}>
        <Doc kind={kind} config={config} treatment={treatment} payment={payment} />
      </div>
      <PrintHost>
        {ticket && <TicketPageStyle />}
        <Doc kind={kind} config={config} treatment={treatment} payment={payment} />
      </PrintHost>
    </Modal>
  );
}
