import { useMemo, useState } from 'react';
import { CircleCheck, ClipboardList, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../lib/supabase';
import { getTreatmentHistory, toggleItemDone } from '../../services/treatments';
import type { TreatmentHistoryItem } from '../../types';
import { docNumber, fmtDate, fmtTime, toISODate } from '../../utils/format';
import { Button } from '../ui/Button';
import { EmptyState, ErrorBox, LoadingBlock } from '../ui/Feedback';
import { Select } from '../ui/Field';
import { Badge, Card, CardHeader } from '../ui/Primitives';

function ItemInfo({ i }: { i: TreatmentHistoryItem }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-sm font-medium">
        {i.description}
        {i.quantity > 1 && <span className="font-normal text-slate-500"> × {i.quantity}</span>}
      </p>
      <p className="text-xs text-slate-500">
        {docNumber('P', i.plan_number)} {i.plan_title}
        {i.doctor ? ` · ${i.doctor}` : ''}
        {i.done && i.done_at ? ` · ${fmtTime(i.done_at)}` : ''}
        {i.done && i.recorded_by ? ` · registrado por ${i.recorded_by}` : ''}
      </p>
    </div>
  );
}

/** Procedimientos realizados y pendientes del paciente, reunidos de todos sus planes (sin importes). */
export function TreatmentHistory({ patientId }: { patientId: string }) {
  const toast = useToast();
  const { can } = useAuth();
  const canMark = can(['admin', 'doctor', 'recepcionista']);
  const { data, loading, error, reload } = useAsync(() => getTreatmentHistory(patientId), [patientId]);
  const [tooth, setTooth] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const all = useMemo(() => data ?? [], [data]);
  const teeth = useMemo(() => [...new Set(all.map((i) => i.tooth_number).filter((t): t is number => t !== null))].sort((a, b) => a - b), [all]);
  // Si la pieza filtrada deja de existir en la lista, el filtro se ignora
  const activeTooth = teeth.includes(Number(tooth)) ? Number(tooth) : null;
  const rows = activeTooth === null ? all : all.filter((i) => i.tooth_number === activeTooth);
  const pending = rows.filter((i) => !i.done);

  const groups = new Map<string, TreatmentHistoryItem[]>();
  for (const i of rows.filter((x) => x.done)) {
    const key = i.done_at ? toISODate(new Date(i.done_at)) : '';
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }

  const markDone = async (i: TreatmentHistoryItem) => {
    setBusy(i.item_id);
    try {
      await toggleItemDone(i.item_id, true);
      toast.success(`${i.description}: realizado`);
      await reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBox message={error} onRetry={() => void reload()} />;
  if (!all.length)
    return (
      <Card>
        <EmptyState
          icon={<ClipboardList />}
          title="Sin tratamientos registrados"
          description="Aquí aparecen los procedimientos de los presupuestos aprobados y los que se marcan como realizados."
        />
      </Card>
    );

  return (
    <div className="space-y-4">
      {teeth.length > 0 && (
        <Select className="sm:w-56" value={activeTooth ?? ''} onChange={(e) => setTooth(e.target.value)} aria-label="Filtrar por pieza">
          <option value="">Todas las piezas</option>
          {teeth.map((t) => (
            <option key={t} value={t}>
              Pieza {t}
            </option>
          ))}
        </Select>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Realizados" subtitle={`${rows.length - pending.length} procedimiento(s)`} icon={<CircleCheck />} />
          {groups.size === 0 ? (
            <p className="p-4 text-sm text-slate-500">Aún no hay procedimientos realizados.</p>
          ) : (
            [...groups.entries()].map(([day, list]) => (
              <section key={day || 'sin-fecha'}>
                <h4 className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-slate-600">{day ? fmtDate(day) : 'Sin fecha registrada'}</h4>
                <ul className="divide-y divide-slate-100">
                  {list.map((i) => (
                    <li key={i.item_id} className="flex items-center gap-3 px-4 py-3">
                      <ItemInfo i={i} />
                      {i.tooth_number !== null && <Badge tone="sky">Pieza {i.tooth_number}</Badge>}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </Card>
        <Card>
          <CardHeader title="Pendientes" subtitle={`${pending.length} procedimiento(s) de planes aprobados`} icon={<Clock />} />
          {pending.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No quedan procedimientos pendientes.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pending.map((i) => (
                <li key={i.item_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <ItemInfo i={i} />
                  {i.tooth_number !== null && <Badge tone="sky">Pieza {i.tooth_number}</Badge>}
                  {canMark && (
                    <Button size="xs" variant="subtle" loading={busy === i.item_id} disabled={busy !== null} onClick={() => void markDone(i)}>
                      Marcar realizado
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
