import { useState } from 'react';

export type PrintFormat = 'ticket' | 'a4';

/** Formato de impresión elegido; se recuerda en este equipo (cada uno tiene su propia impresora). */
export function usePrintFormat(scope: 'billing' | 'clinical', fallback: PrintFormat) {
  const key = `dc-print-${scope}`;
  const [format, setFormat] = useState<PrintFormat>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'ticket' || saved === 'a4' ? saved : fallback;
    } catch {
      return fallback;
    }
  });
  const change = (next: PrintFormat) => {
    setFormat(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      /* sin almacenamiento: vale solo para esta sesión */
    }
  };
  return [format, change] as const;
}
