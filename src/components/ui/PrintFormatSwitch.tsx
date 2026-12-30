import type { PrintFormat } from '../../hooks/usePrintFormat';
import { cn } from '../../utils/format';

const OPTIONS: Array<{ value: PrintFormat; label: string }> = [
  { value: 'ticket', label: 'Ticket 80 mm' },
  { value: 'a4', label: 'Hoja A4 / PDF' },
];

export function PrintFormatSwitch({ value, onChange }: { value: PrintFormat; onChange: (f: PrintFormat) => void }) {
  return (
    <div role="group" aria-label="Formato de impresión" className="mx-auto mb-3 flex w-full max-w-xs rounded-lg bg-slate-200 p-1">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-9 flex-1 rounded-md px-3 text-sm font-medium',
            value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
