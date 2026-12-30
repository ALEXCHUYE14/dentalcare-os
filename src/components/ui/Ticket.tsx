import type { ReactNode } from 'react';
import type { TenantConfig } from '../../types';

/**
 * Papel de tiquetera térmica (80 mm). La impresora solo tiene negro o nada: un gris sale como puntos
 * sueltos, así que todo va en negro puro, sin fondos y con letra grande. Estilos en index.css (.ticket).
 */
export function Ticket({ config, title, number, date, children }: { config: TenantConfig | null; title: string; number: string; date: string; children: ReactNode }) {
  const phones = [config?.phone, config?.phone_alt].filter(Boolean).join(' / ');
  return (
    <div className="ticket">
      <header className="ticket-center">
        {config?.logo_url && <img src={config.logo_url} alt="" className="ticket-logo" />}
        <p className="ticket-lg">{config?.business_name ?? 'Consultorio odontológico'}</p>
        {config?.tax_id && <p>RUC: {config.tax_id}</p>}
        {config?.address && <p>{config.address}</p>}
        {phones && <p>Tel.: {phones}</p>}
        {config?.email && <p>{config.email}</p>}
      </header>
      <section className="ticket-center">
        <p className="ticket-lg">{title}</p>
        <p className="ticket-lg">{number}</p>
        <p>{date}</p>
      </section>
      {children}
    </div>
  );
}

/** Etiqueta a la izquierda e importe a la derecha; el importe nunca se parte ni se corta. */
export function TicketRow({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? 'ticket-row ticket-lg' : 'ticket-row'}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Sin tamaño de hoja: usa el papel de la impresora a escala real (forzar A4 lo encogía y lo volvía ilegible). */
export function TicketPageStyle() {
  return <style>{'@page { size: auto; margin: 2mm 0; }'}</style>;
}
