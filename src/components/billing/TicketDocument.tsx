import { PAYMENT_METHODS, TREATMENT_STATUS } from '../../utils/constants';
import { docNumber, fmtDate, fmtDateTime, fullName, money } from '../../utils/format';
import { Ticket, TicketRow } from '../ui/Ticket';
import { printTotals, type PrintDocumentProps } from './PrintDocument';

/** Presupuesto o recibo para tiquetera de 80 mm. */
export function TicketDocument({ kind, config, treatment, payment }: PrintDocumentProps) {
  const cur = config?.currency ?? 'PEN';
  const { paidUntil, balanceAfter, title, number, showQr } = printTotals({ kind, config, treatment, payment });
  const doc = treatment.patient?.document_number;

  return (
    <Ticket config={config} title={title} number={number} date={kind === 'budget' ? fmtDate(treatment.created_at) : fmtDateTime(payment?.paid_at)}>
      <section>
        <p>
          Paciente: <b>{fullName(treatment.patient)}</b>
        </p>
        {doc && <p>Documento: {doc}</p>}
        {treatment.patient?.phone && <p>Teléfono: {treatment.patient.phone}</p>}
        {treatment.doctor?.full_name && <p>Doctor(a): {treatment.doctor.full_name}</p>}
        <p>
          Plan: {treatment.title}
          {kind === 'receipt' && ` (${docNumber('P', treatment.number)})`}
        </p>
        {kind === 'budget' && <p>Estado: {TREATMENT_STATUS[treatment.status].label}</p>}
      </section>

      {kind === 'budget' ? (
        <>
          <section>
            {(treatment.items ?? []).map((it, i) => (
              <div key={it.id ?? i} className="ticket-item">
                <p>
                  <b>{it.description}</b>
                  {it.tooth_number ? ` - Pieza ${it.tooth_number}` : ''}
                </p>
                <TicketRow label={`${it.quantity} x ${money(it.unit_price, cur)}`} value={money(it.quantity * Number(it.unit_price), cur)} />
              </div>
            ))}
          </section>
          <section>
            {Number(treatment.discount) > 0 && (
              <>
                <TicketRow label="Subtotal" value={money(treatment.subtotal, cur)} />
                <TicketRow label="Descuento" value={`- ${money(treatment.discount, cur)}`} />
              </>
            )}
            <TicketRow strong label="TOTAL" value={money(treatment.total, cur)} />
            <TicketRow label="Pagado" value={money(treatment.paid, cur)} />
            <TicketRow strong label="SALDO" value={money(treatment.balance, cur)} />
          </section>
          {(treatment.valid_until || treatment.notes) && (
            <section>
              {treatment.valid_until && <p>Válido hasta el {fmtDate(treatment.valid_until)}.</p>}
              {treatment.notes && <p className="ticket-pre">{treatment.notes}</p>}
            </section>
          )}
        </>
      ) : (
        payment && (
          <>
            <section className="ticket-center">
              <p>MONTO RECIBIDO</p>
              <p className="ticket-xl">{money(payment.amount, cur)}</p>
              <p>{PAYMENT_METHODS[payment.method]}</p>
              {payment.reference && <p>Op. {payment.reference}</p>}
            </section>
            <section>
              <TicketRow label="Total del plan" value={money(treatment.total, cur)} />
              <TicketRow label="Pagado a la fecha" value={money(paidUntil, cur)} />
              <TicketRow strong label="SALDO" value={money(balanceAfter, cur)} />
            </section>
            {(payment.notes || payment.receiver?.full_name) && (
              <section>
                {payment.notes && <p className="ticket-pre">Nota: {payment.notes}</p>}
                {payment.receiver?.full_name && <p>Recibido por: {payment.receiver.full_name}</p>}
              </section>
            )}
          </>
        )
      )}

      {(showQr || config?.bank_details) && (
        <section className="ticket-center">
          <p>
            <b>{config?.payment_qr_label || (showQr ? 'Paga escaneando el código QR' : 'Datos de pago')}</b>
          </p>
          {showQr && <img src={config?.payment_qr_url ?? ''} alt="QR de pago" className="ticket-qr" />}
          {config?.bank_details && <p className="ticket-pre">{config.bank_details}</p>}
          <p>Envíe su constancia indicando el <span className="whitespace-nowrap">N° {number}</span>.</p>
        </section>
      )}

      <footer className="ticket-center">
        <p>{config?.receipt_footer || 'Gracias por su preferencia.'}</p>
        <p>Documento interno, no válido como comprobante electrónico SUNAT.</p>
      </footer>
    </Ticket>
  );
}
