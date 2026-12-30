import { supabase, toAppError, unwrap } from '../lib/supabase';
import type { OdontogramRecord } from '../types';

export async function getOdontogram(patientId: string): Promise<OdontogramRecord[]> {
  return unwrap<OdontogramRecord[]>(
    await supabase.from('odontogram_records').select('*').eq('patient_id', patientId).order('tooth_number'),
  );
}

const toPayload = (rec: OdontogramRecord) => ({
  patient_id: rec.patient_id,
  tooth_number: rec.tooth_number,
  condition: rec.condition,
  status: rec.status,
  surfaces: rec.surfaces,
  notes: rec.notes?.trim() ? rec.notes.trim() : null,
});

export async function saveTooth(rec: OdontogramRecord): Promise<OdontogramRecord> {
  return unwrap<OdontogramRecord>(
    await supabase
      .from('odontogram_records')
      .upsert(toPayload(rec), { onConflict: 'patient_id,tooth_number' })
      .select()
      .single(),
  );
}

export async function clearTooth(patientId: string, toothNumber: number): Promise<void> {
  const { error } = await supabase
    .from('odontogram_records')
    .delete()
    .eq('patient_id', patientId)
    .eq('tooth_number', toothNumber);
  if (error) throw toAppError(error);
}

/** Guarda varias piezas en una sola petición y elimina el registro de las que vuelven a sano. */
export async function saveTeeth(patientId: string, recs: OdontogramRecord[], resets: number[]): Promise<OdontogramRecord[]> {
  const saved = recs.length
    ? unwrap<OdontogramRecord[]>(
        await supabase
          .from('odontogram_records')
          .upsert(recs.map(toPayload), { onConflict: 'patient_id,tooth_number' })
          .select(),
      )
    : [];
  if (resets.length) {
    const { error } = await supabase
      .from('odontogram_records')
      .delete()
      .eq('patient_id', patientId)
      .in('tooth_number', resets);
    if (error) throw toAppError(error);
  }
  return saved;
}
