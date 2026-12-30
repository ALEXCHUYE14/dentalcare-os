import type { OdontogramRecord, Surface, ToothCondition, ToothStatus } from '../types';
import { CONDITIONS, TOOTH_STATUS, blankTooth, isEmptyRecord } from './teeth';

export interface Finding {
  id: number;
  tooth: number;
  condition: ToothCondition;
  surfaces: Surface[];
  status: ToothStatus;
  source: string;
}

export interface DictationPlan {
  upserts: OdontogramRecord[];
  /** Piezas que vuelven a sano: se elimina su registro */
  resets: number[];
  errors: Map<number, string>;
  warnings: Map<number, string[]>;
}

/** Aplica los hallazgos en orden sobre el odontograma actual, sin guardar, y avisa de todo lo que se reemplaza. */
export function planDictation(records: OdontogramRecord[], findings: Finding[], patientId: string): DictationPlan {
  const current = new Map(records.map((r) => [r.tooth_number, r]));
  const next = new Map<number, OdontogramRecord>();
  const errors = new Map<number, string>();
  const warnings = new Map<number, string[]>();

  for (const f of findings) {
    const cur = next.get(f.tooth) ?? current.get(f.tooth) ?? blankTooth(patientId, f.tooth);
    const label = CONDITIONS[f.condition].label;
    const warn: string[] = [];

    if (f.condition === 'sano') {
      if (!isEmptyRecord(cur)) warn.push('Se borrarán los hallazgos y notas de esta pieza.');
      next.set(f.tooth, blankTooth(patientId, f.tooth));
    } else if (CONDITIONS[f.condition].scope === 'surface') {
      if (!f.surfaces.length) {
        errors.set(f.id, `Indica en qué superficie está: ${label.toLowerCase()}.`);
        continue;
      }
      if (cur.condition === 'ausente') {
        errors.set(f.id, 'La pieza está marcada como ausente.');
        continue;
      }
      const surfaces = { ...cur.surfaces };
      for (const s of f.surfaces) {
        const old = surfaces[s];
        if (old && old !== f.condition) warn.push(`Reemplaza ${CONDITIONS[old].label.toLowerCase()} en ${s}.`);
        surfaces[s] = f.condition;
      }
      next.set(f.tooth, { ...cur, surfaces, status: f.status });
    } else {
      if (cur.condition !== 'sano' && cur.condition !== f.condition) {
        warn.push(`Reemplaza ${CONDITIONS[cur.condition].label.toLowerCase()}: cada pieza guarda una sola condición general.`);
      }
      const clears = f.condition === 'ausente' && Object.keys(cur.surfaces).length > 0;
      if (clears) warn.push('Se quitarán las superficies marcadas.');
      next.set(f.tooth, {
        ...cur,
        condition: f.condition,
        surfaces: f.condition === 'ausente' ? {} : cur.surfaces,
        status: f.status,
      });
    }

    if (f.condition !== 'sano' && cur.status !== 'sano' && cur.status !== f.status) {
      warn.push(`El estado de toda la pieza pasa a "${TOOTH_STATUS[f.status].label}".`);
    }
    if (warn.length) warnings.set(f.id, warn);
  }

  const all = [...next.values()];
  return {
    upserts: all.filter((r) => !isEmptyRecord(r)),
    resets: all.filter(isEmptyRecord).map((r) => r.tooth_number),
    errors,
    warnings,
  };
}
